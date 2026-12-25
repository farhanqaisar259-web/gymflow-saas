const test = require("node:test");
const assert = require("node:assert/strict");
const { randomUUID } = require("node:crypto");
const validation = require("../src/modules/ai/ai.validation");
const repository = require("../src/modules/ai/ai.repository");
const { createAiProvider } = require("../src/modules/ai/ai.provider");
const { createAiService, generatedTitle, storedActionApprovals } = require("../src/modules/ai/ai.service");
const { buildAiInstructions, AI_PROFILE_VERSION } = require("../src/modules/ai/ai.profile");
const { buildPersonalContext } = require("../src/modules/ai/ai.context");
const migration = require("../migrations/008_personal_ai");
const actionMigration = require("../migrations/010_ai_action_approvals");

function request(body = {}, conversationId = randomUUID()) {
  return { body, params: { conversationId }, query: {} };
}

test("AI validation accepts bounded chat requests and rejects unsupported input", () => {
  const id = randomUUID();
  const requestId = randomUUID();
  assert.deepEqual(validation.validateCreate(request({})).body, {
    title: "New conversation", mode: "chat",
  });
  assert.deepEqual(validation.validateMessage(request({ requestId, content: "  Hello  " }, id)), {
    params: { conversationId: id }, body: { requestId, content: "Hello", agentMode: false, images: [] },
  });
  assert.equal(validation.validateMessage(request({ requestId, content: "Read attendance", agentMode: true }, id)).body.agentMode, true);
  for (const req of [
    request({ mode: "research" }),
    request({ unknown: true }),
    request({ requestId: "bad", content: "Hello" }, id),
    request({ requestId, content: "x".repeat(validation.MAX_MESSAGE_LENGTH + 1) }, id),
    request({ requestId, content: "Hello", organizationId: randomUUID() }, id),
    request({ requestId, content: "Hello", agentMode: "true" }, id),
    request(null, id),
  ]) assert.throws(() => {
    if (req.body?.requestId !== undefined || req.body === null) validation.validateMessage(req);
    else validation.validateCreate(req);
  }, { code: "VALIDATION_ERROR" });
  assert.throws(() => validation.validateConversation(request({}, "bad")), {
    code: "VALIDATION_ERROR",
  });
  assert.throws(() => validation.validateRename(request({ title: "x".repeat(161) }, id)), {
    code: "VALIDATION_ERROR",
  });
});

test("AI approval validation accepts only UUID and opaque token", () => {
  const approvalId = randomUUID();
  const token = "a".repeat(43);
  const req = { params: { approvalId }, body: { token } };
  assert.deepEqual(validation.validateActionApproval(req), {
    params: { approvalId }, body: { token },
  });
  for (const invalid of [
    { params: { approvalId: "bad" }, body: { token } },
    { params: { approvalId }, body: { token: "short" } },
    { params: { approvalId }, body: { token, action: "create_member" } },
  ]) assert.throws(() => validation.validateActionApproval(invalid), { code: "VALIDATION_ERROR" });
});

test("AI provider uses Responses API web search automatically without provider persistence", async () => {
  let clientOptions;
  let payload;
  const provider = createAiProvider({
    apiKey: "test-only-key",
    model: "test-model",
    maxOutputTokens: 321,
    createClient(options) {
      clientOptions = options;
      return { responses: { create: async (input) => {
        payload = input;
        return {
          id: "resp_test", model: "test-model", output_text: "  Useful answer.  ",
          usage: { input_tokens: 10, output_tokens: 3, total_tokens: 13 },
        };
      } } };
    },
  });
  const result = await provider.generateReply({
    messages: [{ role: "user", content: "Help" }],
    instructions: "Be useful",
    profileVersion: AI_PROFILE_VERSION,
  });
  assert.equal(clientOptions.apiKey, "test-only-key");
  assert.equal(clientOptions.maxRetries, 1);
  assert.equal(payload.model, "test-model");
  assert.equal(payload.store, false);
  assert.deepEqual(payload.tools, [{ type: "web_search" }]);
  assert.equal(payload.tool_choice, "auto");
  assert.equal(payload.max_output_tokens, 321);
  assert.deepEqual(payload.input, [{ role: "user", content: "Help" }]);
  assert.deepEqual(result, {
    content: "Useful answer.", providerResponseId: "resp_test", model: "test-model",
    usage: { inputTokens: 10, outputTokens: 3, totalTokens: 13 },
    citations: [], webSearchUsed: false,
  });
});

test("AI provider supports Responses API function calls with server-only tool schemas", async () => {
  let payload;
  const provider = createAiProvider({
    apiKey: "test-only-key",
    model: "test-model",
    createClient: () => ({ responses: { create: async (input) => {
      payload = input;
      return {
        id: "resp_tool", model: "test-model", output_text: "",
        output: [{ type: "function_call", call_id: "call_1", name: "create_member",
          arguments: JSON.stringify({ firstName: "A", lastName: "B" }) }],
      };
    } } }),
  });
  const tools = [{ type: "function", name: "create_member", strict: true,
    parameters: { type: "object", properties: {}, required: [], additionalProperties: false } }];
  const result = await provider.createAgentResponse({ input: [{ role: "user", content: "Add A B" }],
    instructions: "Only propose actions.", profileVersion: AI_PROFILE_VERSION, tools });

  assert.equal(payload.store, false);
  assert.equal(payload.tool_choice, "auto");
  assert.deepEqual(payload.tools, [{ type: "web_search" }, ...tools]);
  assert.deepEqual(result.calls, [{ callId: "call_1", name: "create_member",
    arguments: "{\"firstName\":\"A\",\"lastName\":\"B\"}" }]);
});

test("AI provider returns one safe application error for missing keys and provider failures", async () => {
  const missing = createAiProvider({ apiKey: "", createClient: () => assert.fail() });
  await assert.rejects(() => missing.generateReply({ messages: [] }), {
    status: 503, code: "AI_UNAVAILABLE",
    message: "GymFlow AI is temporarily unavailable. Your message was saved; please try again.",
  });
  const failed = createAiProvider({
    apiKey: "test-only-key",
    createClient: () => ({ responses: { create: async () => {
      throw new Error("raw vendor secret");
    } } }),
  });
  await assert.rejects(() => failed.generateReply({ messages: [] }), (error) => {
    assert.equal(error.code, "AI_UNAVAILABLE");
    assert.doesNotMatch(error.message, /vendor|secret/i);
    return true;
  });
});

test("versioned GymFlow AI instructions declare honest scope and use minimum context", () => {
  const context = buildPersonalContext({
    user: { displayName: "  Kaleem   User  ", email: "private@example.com", token: "secret" },
  });
  assert.equal(context, 'Authenticated display name: "Kaleem User".');
  assert.doesNotMatch(context, /private|secret/);
  const instructions = buildAiInstructions(context, new Date("2026-10-08T12:00:00Z"));
  assert.match(instructions, /GymFlow AI/);
  assert.match(instructions, /primary specialization is fitness/);
  assert.match(instructions, /Current server date: 2026-10-08/);
  assert.match(instructions, /Web search is available/);
  assert.match(instructions, /Do not search unnecessarily/);
  assert.match(instructions, /official government sources/);
  assert.match(instructions, /Do not fabricate sources or citations/);
  assert.match(instructions, new RegExp(AI_PROFILE_VERSION));
});

function serviceFixture({ providerError = null, toolExec = async () => ({}) } = {}) {
  const organizationId = randomUUID();
  const user = { id: randomUUID(), displayName: "Test User" };
  const conversation = {
    id: randomUUID(), title: "New conversation", mode: "chat",
    messageCount: 0, preview: "", createdAt: "2026-01-01", updatedAt: "2026-01-01",
  };
  const state = { conversation, messages: [], providerCalls: 0, agentCalls: 0, deleted: false };
  const data = {
    listConversations: async ({ organizationId: org, userId }) => {
      assert.equal(org, organizationId); assert.equal(userId, user.id);
      return { items: state.deleted ? [] : [state.conversation], total: state.deleted ? 0 : 1 };
    },
    countConversations: async () => 0,
    createConversation: async (input) => ({ ...conversation, title: input.title }),
    findConversation: async (org, userId, id) =>
      org === organizationId && userId === user.id && id === conversation.id && !state.deleted
        ? state.conversation : null,
    listMessages: async () => state.messages,
    renameConversation: async ({ organizationId: org, userId, conversationId, title }) => {
      if (org !== organizationId || userId !== user.id || conversationId !== conversation.id) return null;
      state.conversation = { ...state.conversation, title };
      return state.conversation;
    },
    deleteConversation: async (org, userId, id) => {
      if (org !== organizationId || userId !== user.id || id !== conversation.id) return false;
      state.deleted = true; return true;
    },
    findUserMessageByRequest: async (_org, _userId, requestId) =>
      state.messages.find((message) => message.clientRequestId === requestId) || null,
    findAssistantForMessage: async (_org, messageId) =>
      state.messages.find((message) => message.replyToMessageId === messageId) || null,
    createUserMessage: async ({ conversationId, requestId, content }) => {
      const message = { id: randomUUID(), conversationId, role: "user", content,
        clientRequestId: requestId, createdAt: "2026-01-01T00:00:01Z" };
      state.messages.push(message); return message;
    },
    generateTitle: async ({ title }) => { state.conversation = { ...state.conversation, title }; },
    touchConversation: async () => {},
    listRecentMessages: async () => state.messages,
    createAssistantMessage: async ({ conversationId, userMessageId, content, metadata }) => {
      const message = { id: randomUUID(), conversationId, role: "assistant", content,
        replyToMessageId: userMessageId, metadata, createdAt: "2026-01-01T00:00:02Z" };
      state.messages.push(message); return message;
    },
  };
  const aiProvider = {
    generateReply: async ({ messages, instructions }) => {
      state.providerCalls += 1;
      assert.equal(messages.at(-1).role, "user");
      assert.match(instructions, /Test User/);
      if (providerError) throw providerError;
      return { content: "Assistant answer", providerResponseId: "resp_1",
        model: "test", usage: { totalTokens: 12 } };
    },
    createAgentResponse: async ({ instructions, continuation = [] }) => {
      state.agentCalls += 1;
      assert.match(instructions, /Test User/);
      if (continuation.length) return { calls: [], output: [], content: "Agent answer",
        providerResponseId: "resp_agent_final", model: "test-agent", usage: null };
      return { calls: [{ callId: "call_agent_1", name: "get_member_summary", arguments: "{}" }],
        output: [{ type: "function_call", call_id: "call_agent_1", name: "get_member_summary",
          arguments: "{}" }], content: "", providerResponseId: "resp_agent_tool",
        model: "test-agent", usage: null };
    },
  };
  const actionService = {
    executeTool: async ({ organizationId: org, permissions, toolName, args }) => {
      if (!permissions.includes("members.read")) {
        throw Object.assign(new Error("You do not have permission to access this GymFlow data."), {
          status: 403, code: "AI_TOOL_PERMISSION_REQUIRED",
        });
      }
      return { modelOutput: await toolExec({ organizationId: org, toolName, args }),
        usedGymFlowData: true };
    },
    listForMessages: async () => [],
  };
  return { service: createAiService({ repository: data, provider: aiProvider,
    executeGymFlowTool: toolExec, actionService }), state,
    organizationId, user, conversation };
}

test("AI service supports owned CRUD while hiding missing or unowned conversations", async () => {
  const fixture = serviceFixture();
  const scope = { organizationId: fixture.organizationId, userId: fixture.user.id };
  assert.equal((await fixture.service.listConversations({ ...scope,
    query: { page: 1, pageSize: 50 } })).total, 1);
  assert.equal((await fixture.service.getConversation({ ...scope,
    conversationId: fixture.conversation.id })).conversation.id, fixture.conversation.id);
  assert.equal((await fixture.service.renameConversation({ ...scope,
    conversationId: fixture.conversation.id, title: "Renamed" })).title, "Renamed");
  await assert.rejects(() => fixture.service.getConversation({
    organizationId: randomUUID(), userId: fixture.user.id,
    conversationId: fixture.conversation.id,
  }), { status: 404 });
  await fixture.service.deleteConversation({ ...scope, conversationId: fixture.conversation.id });
  await assert.rejects(() => fixture.service.getConversation({ ...scope,
    conversationId: fixture.conversation.id }), { status: 404 });
});

test("AI service stores one exchange and makes a repeated request idempotent", async () => {
  const fixture = serviceFixture();
  const requestId = randomUUID();
  const input = { requestId, content: "Build me a simple plan" };
  const args = { organizationId: fixture.organizationId, user: fixture.user,
    conversationId: fixture.conversation.id, input };
  const first = await fixture.service.sendMessage(args);
  const duplicate = await fixture.service.sendMessage(args);
  assert.equal(first.assistantMessage.content, "Assistant answer");
  assert.equal(duplicate.duplicate, true);
  assert.equal(fixture.state.providerCalls, 1);
  assert.equal(fixture.state.messages.filter(({ role }) => role === "user").length, 1);
  assert.equal(fixture.state.messages.filter(({ role }) => role === "assistant").length, 1);
  assert.equal(fixture.state.conversation.title, "Build me a simple plan");
  assert.equal(generatedTitle("x".repeat(80)).length, 60);
});

test("assistant history stores proposal details but never the raw approval secret", () => {
  const stored = storedActionApprovals([{
    id: "approval-1", actionKey: "create_member", status: "pending",
    expiresAt: "2026-10-09T12:10:00.000Z", token: "raw-one-time-secret",
    summary: { memberName: "Ada Lovelace" },
  }]);
  assert.deepEqual(stored, [{
    id: "approval-1", actionKey: "create_member", status: "pending",
    expiresAt: "2026-10-09T12:10:00.000Z",
    summary: { memberName: "Ada Lovelace" },
  }]);
  assert.doesNotMatch(JSON.stringify(stored), /raw-one-time-secret/);
});

test("AI service executes explicit agent mode with server permissions and persists honest status", async () => {
  const fixture = serviceFixture({
    toolExec: async ({ organizationId, toolName }) => {
      assert.equal(organizationId, fixture.organizationId);
      assert.equal(toolName, "get_member_summary");
      return { totalMembers: 4, activeMembers: 3, inactiveMembers: 1, joinedPast30Days: 1 };
    },
  });
  const result = await fixture.service.sendMessage({
    organizationId: fixture.organizationId,
    user: fixture.user,
    permissions: ["members.read"],
    conversationId: fixture.conversation.id,
    input: { requestId: randomUUID(), content: "Give me a member summary", agentMode: true },
  });

  assert.equal(result.assistantMessage.metadata.agentMode, true);
  assert.equal(result.assistantMessage.metadata.gymFlowDataStatus, "completed");
  assert.equal(result.assistantMessage.metadata.usedGymFlowData, true);
});

test("AI service persists permission denial without executing the GymFlow tool", async () => {
  let executions = 0;
  const fixture = serviceFixture({ toolExec: async () => { executions += 1; return {}; } });
  const result = await fixture.service.sendMessage({
    organizationId: fixture.organizationId,
    user: fixture.user,
    permissions: [],
    conversationId: fixture.conversation.id,
    input: { requestId: randomUUID(), content: "Give me a member summary", agentMode: true },
  });

  assert.equal(executions, 0);
  assert.equal(fixture.state.providerCalls, 0);
  assert.match(result.assistantMessage.content, /cannot access.*permissions/i);
  assert.equal(result.assistantMessage.metadata.agentMode, true);
  assert.equal(result.assistantMessage.metadata.gymFlowDataStatus, "permission_denied");
  assert.equal(result.assistantMessage.metadata.usedGymFlowData, false);
});

test("AI service returns a fixed unavailable response when an agent tool fails", async () => {
  const fixture = serviceFixture({
    toolExec: async () => { throw new Error("database connection string leaked"); },
  });
  const result = await fixture.service.sendMessage({
    organizationId: fixture.organizationId,
    user: fixture.user,
    permissions: ["members.read"],
    conversationId: fixture.conversation.id,
    input: { requestId: randomUUID(), content: "Give me a member summary", agentMode: true },
  });

  assert.equal(fixture.state.providerCalls, 0);
  assert.match(result.assistantMessage.content, /could not be retrieved/i);
  assert.doesNotMatch(result.assistantMessage.content, /connection string|database/i);
  assert.equal(result.assistantMessage.metadata.gymFlowDataStatus, "failed");
});

test("AI service keeps the user message and masks provider failures", async () => {
  const fixture = serviceFixture({ providerError: new Error("sensitive vendor failure") });
  await assert.rejects(() => fixture.service.sendMessage({
    organizationId: fixture.organizationId,
    user: fixture.user,
    conversationId: fixture.conversation.id,
    input: { requestId: randomUUID(), content: "Hello" },
  }), (error) => {
    assert.equal(error.code, "AI_UNAVAILABLE");
    assert.doesNotMatch(error.message, /sensitive|vendor/);
    return true;
  });
  assert.equal(fixture.state.messages.length, 1);
  assert.equal(fixture.state.messages[0].role, "user");
});

test("AI repository queries are scoped by organization and user", async () => {
  const calls = [];
  const db = { query: async (sql, parameters) => {
    calls.push({ sql, parameters });
    return sql.includes("COUNT(*) AS total") ? { rows: [{ total: 0 }] } : { rows: [] };
  } };
  const organizationId = randomUUID();
  const userId = randomUUID();
  await repository.listConversations({ organizationId, userId, page: 1, pageSize: 25 }, db);
  await repository.listMessages(organizationId, userId, randomUUID(), db);
  assert.ok(calls.every(({ sql }) => /organization_id/.test(sql)));
  assert.ok(calls.every(({ parameters }) => parameters.includes(organizationId)));
  assert.ok(calls.every(({ sql, parameters }) =>
    !/ai_conversations/.test(sql) || /user_id/.test(sql) && parameters.includes(userId)));
});

test("personal-AI migration creates tenant constraints, idempotency, indexes, and rollback", async () => {
  const statements = [];
  const client = { query: async (sql) => statements.push(sql) };
  await migration.up(client);
  await migration.down(client);
  assert.match(statements[0], /CREATE TABLE IF NOT EXISTS ai_conversations/);
  assert.match(statements[0], /FOREIGN KEY \(organization_id\)/);
  assert.match(statements[0], /organization_id, user_id, deleted_at, updated_at/);
  assert.match(statements[1], /CREATE TABLE IF NOT EXISTS ai_messages/);
  assert.match(statements[1], /UNIQUE \(organization_id, user_id, client_request_id\)/);
  assert.match(statements[1], /UNIQUE \(reply_to_message_id\)/);
  assert.match(statements[1], /CHECK \(role IN \('user','assistant'\)\)/);
  assert.deepEqual(statements.slice(-2), [
    "DROP TABLE IF EXISTS ai_messages", "DROP TABLE IF EXISTS ai_conversations",
  ]);
});

test("agent approval migration stores exact expiring one-time actions with tenant ownership", async () => {
  const statements = [];
  const client = { query: async (sql) => statements.push(sql) };
  await actionMigration.up(client);
  await actionMigration.down(client);

  assert.match(statements[0], /CREATE TABLE IF NOT EXISTS ai_action_approvals/);
  assert.match(statements[0], /arguments_hash/);
  assert.match(statements[0], /approval_token_hash/);
  assert.match(statements[0], /expires_at/);
  assert.match(statements[0], /CONSTRAINT ai_action_approvals_org_id_uq UNIQUE \(organization_id, id\)/);
  assert.match(statements[0], /FOREIGN KEY \(organization_id, conversation_id\)/);
  assert.match(statements[0], /FOREIGN KEY \(organization_id, user_message_id\)/);
  assert.deepEqual(statements.at(-1), "DROP TABLE IF EXISTS ai_action_approvals");
});

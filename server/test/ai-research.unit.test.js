const test = require("node:test");
const assert = require("node:assert/strict");
const { randomUUID } = require("node:crypto");
const {
  MAX_CITATIONS,
  normalizeCitation,
  normalizeCitations,
  responseCitations,
  responseUsedWebSearch,
} = require("../src/modules/ai/ai.citations");
const { createAiProvider } = require("../src/modules/ai/ai.provider");
const { createAiService } = require("../src/modules/ai/ai.service");

function responseWithCitation(annotation) {
  return {
    id: "resp_web",
    model: "test-model",
    output_text: "A current answer [1].",
    output: [
      { type: "web_search_call", id: "hidden-tool-id" },
      { type: "message", content: [{
        type: "output_text", text: "A current answer [1].", annotations: [annotation],
      }] },
    ],
    usage: { input_tokens: 8, output_tokens: 5, total_tokens: 13 },
  };
}

function urlCitation(url = "https://example.gov/current", title = "Official source") {
  return { type: "url_citation", url, title, start_index: 17, end_index: 20 };
}

async function collect(iterable) {
  const items = [];
  for await (const item of iterable) items.push(item);
  return items;
}

test("citation normalization accepts bounded HTTPS sources and rejects dangerous URLs", () => {
  assert.deepEqual(normalizeCitation(urlCitation()), {
    url: "https://example.gov/current", title: "Official source", startIndex: 17, endIndex: 20,
  });
  assert.equal(normalizeCitation(urlCitation("javascript:alert(1)")), null);
  assert.equal(normalizeCitation(urlCitation("http://example.com")), null);
  assert.equal(normalizeCitation(urlCitation("https://user:pass@example.com")), null);
  assert.equal(normalizeCitation({ type: "file_citation", url: "https://example.com" }), null);
  assert.equal(normalizeCitation({ type: "url_citation", url: "not a URL" }), null);
  assert.equal(normalizeCitation(null), null);
});

test("citation normalization sanitizes titles, validates offsets, deduplicates, and caps metadata", () => {
  const unsafeTitle = urlCitation("https://example.com/a", " Official\n<script> ");
  const normalized = normalizeCitation({ ...unsafeTitle, start_index: 9, end_index: 2 });
  assert.equal(normalized.title, "Official <script>");
  assert.equal("startIndex" in normalized, false);
  const values = Array.from({ length: MAX_CITATIONS + 5 }, (_, index) =>
    urlCitation(`https://example.com/${index}`, `Source ${index}`));
  values.push(values[0]);
  assert.equal(normalizeCitations(values).length, MAX_CITATIONS);
});

test("provider enables current web_search with auto choice and extracts response citations", async () => {
  let body;
  const provider = createAiProvider({
    apiKey: "test-key",
    model: "test-model",
    createClient: () => ({ responses: { create: async (input) => {
      body = input;
      return responseWithCitation(urlCitation());
    } } }),
  });
  const result = await provider.generateReply({
    messages: [{ role: "user", content: "What changed today?" }],
    instructions: "Use current sources", profileVersion: "gymflow-ai-v2",
  });
  assert.deepEqual(body.tools, [{ type: "web_search" }]);
  assert.equal(body.tool_choice, "auto");
  assert.equal(body.store, false);
  assert.equal(result.webSearchUsed, true);
  assert.deepEqual(result.citations, [{
    url: "https://example.gov/current", title: "Official source", startIndex: 17, endIndex: 20,
  }]);
  assert.equal(JSON.stringify(result).includes("hidden-tool-id"), false);
});

test("response helpers ignore malformed metadata and detect actual web search output", () => {
  const response = responseWithCitation(urlCitation("javascript:alert(1)"));
  assert.deepEqual(responseCitations(response), []);
  assert.equal(responseUsedWebSearch(response), true);
  assert.equal(responseUsedWebSearch({ output: [{ type: "message" }] }), false);
  assert.deepEqual(responseCitations({ output: "malformed" }), []);
});

test("provider streams safe research status, text, citations, and completion only", async () => {
  const provider = createAiProvider({
    apiKey: "test-key",
    model: "test-model",
    createClient: () => ({ responses: { create: async () => (async function* stream() {
      yield { type: "response.web_search_call.in_progress", item_id: "do-not-forward" };
      yield { type: "response.web_search_call.searching", item_id: "do-not-forward" };
      yield { type: "response.reasoning_summary_text.delta", delta: "hidden reasoning" };
      yield { type: "response.output_text.delta", delta: "Current answer" };
      yield { type: "response.output_text.annotation.added", annotation: urlCitation() };
      yield { type: "response.web_search_call.completed", item_id: "do-not-forward" };
      yield { type: "response.completed", response: responseWithCitation(urlCitation()) };
    })() } }),
  });
  const events = await collect(provider.streamReply({ messages: [], signal: new AbortController().signal }));
  assert.deepEqual(events.map(({ type }) => type), [
    "research", "delta", "citation", "research", "completed",
  ]);
  assert.deepEqual(events.filter(({ type }) => type === "research").map(({ status }) => status),
    ["searching", "using_sources"]);
  assert.equal(events.at(-1).webSearchUsed, true);
  assert.equal(events.at(-1).citations.length, 1);
  assert.doesNotMatch(JSON.stringify(events), /hidden reasoning|do-not-forward/);
});

function serviceFixture(provider) {
  const organizationId = randomUUID();
  const user = { id: randomUUID(), displayName: "Research User" };
  const conversation = { id: randomUUID(), title: "New conversation", mode: "chat" };
  const messages = [];
  const repository = {
    findConversation: async (org, userId, id) =>
      org === organizationId && userId === user.id && id === conversation.id ? conversation : null,
    findUserMessageByRequest: async (_org, _user, requestId) =>
      messages.find((message) => message.clientRequestId === requestId) || null,
    findAssistantForMessage: async (_org, id) =>
      messages.find((message) => message.replyToMessageId === id) || null,
    createUserMessage: async ({ requestId, content }) => {
      const message = { id: randomUUID(), conversationId: conversation.id, role: "user",
        content, clientRequestId: requestId, createdAt: "2026-01-01T00:00:00Z" };
      messages.push(message); return message;
    },
    generateTitle: async () => {}, touchConversation: async () => {},
    listRecentMessages: async () => messages,
    createAssistantMessage: async ({ userMessageId, content, metadata }) => {
      const message = { id: randomUUID(), conversationId: conversation.id, role: "assistant",
        content, metadata, replyToMessageId: userMessageId, createdAt: "2026-01-01T00:00:01Z" };
      messages.push(message); return message;
    },
  };
  return { service: createAiService({ repository, provider }), organizationId, user,
    conversation, messages };
}

function serviceArgs(fixture) {
  return { organizationId: fixture.organizationId, user: fixture.user,
    conversationId: fixture.conversation.id,
    input: { requestId: randomUUID(), content: "What is current?" } };
}

test("normal researched responses persist normalized citations in existing message metadata", async () => {
  const fixture = serviceFixture({ generateReply: async () => ({
    content: "Current answer", providerResponseId: "resp_web", model: "test", usage: null,
    webSearchUsed: true, citations: [urlCitation(), urlCitation("javascript:alert(1)")],
  }) });
  const result = await fixture.service.sendMessage(serviceArgs(fixture));
  assert.equal(result.assistantMessage.metadata.webSearchUsed, true);
  assert.deepEqual(result.assistantMessage.metadata.citations, [{
    url: "https://example.gov/current", title: "Official source", startIndex: 17, endIndex: 20,
  }]);
  assert.deepEqual(fixture.messages.map(({ role }) => role), ["user", "assistant"]);
});

test("streamed research emits safe status and citations then persists them once", async () => {
  const fixture = serviceFixture({ streamReply: async function* stream() {
    yield { type: "research", status: "searching" };
    yield { type: "delta", delta: "Current answer" };
    yield { type: "citation", citation: normalizeCitation(urlCitation()) };
    yield { type: "research", status: "using_sources" };
    yield { type: "completed", providerResponseId: "resp_web", model: "test", usage: null,
      webSearchUsed: true, citations: [urlCitation()] };
  } });
  const emitted = [];
  const result = await fixture.service.streamMessage({ ...serviceArgs(fixture),
    signal: new AbortController().signal,
    events: {
      started: (data) => emitted.push(["started", data]),
      research: (data) => emitted.push(["research", data]),
      delta: (data) => emitted.push(["delta", data]),
      citation: (data) => emitted.push(["citation", data]),
      completed: (data) => emitted.push(["completed", data]),
    },
  });
  assert.deepEqual(emitted.map(([type]) => type), [
    "started", "research", "delta", "citation", "research", "completed",
  ]);
  assert.equal(result.assistantMessage.metadata.webSearchUsed, true);
  assert.equal(result.assistantMessage.metadata.citations.length, 1);
  assert.equal(fixture.messages.filter(({ role }) => role === "assistant").length, 1);
});

test("failed researched streams never persist partial text or stale citation metadata", async () => {
  const fixture = serviceFixture({ streamReply: async function* stream() {
    yield { type: "research", status: "searching" };
    yield { type: "citation", citation: normalizeCitation(urlCitation()) };
    yield { type: "delta", delta: "Incomplete" };
    throw new Error("private provider failure");
  } });
  await assert.rejects(() => fixture.service.streamMessage({ ...serviceArgs(fixture),
    signal: new AbortController().signal,
    events: { started() {}, research() {}, citation() {}, delta() {}, completed() {} },
  }), { code: "AI_UNAVAILABLE" });
  assert.deepEqual(fixture.messages.map(({ role }) => role), ["user"]);
});

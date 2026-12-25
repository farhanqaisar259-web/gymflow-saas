const test = require("node:test");
const assert = require("node:assert/strict");
const { randomUUID } = require("node:crypto");
const { readFileSync } = require("node:fs");
const { join } = require("node:path");
const validation = require("../src/modules/ai/ai.validation");
const {
  buildRealtimeSession, createVoiceProvider, REALTIME_CALLS_URL,
} = require("../src/modules/ai/ai.voice.provider");
const { createVoiceSessionStore } = require("../src/modules/ai/ai.voice.sessions");
const { createVoiceService } = require("../src/modules/ai/ai.voice.service");

function validSdp() {
  return "v=0\r\no=- 123 2 IN IP4 127.0.0.1\r\ns=-\r\nt=0 0\r\n";
}

test("voice validation accepts bounded SDP and completed transcript pairs only", () => {
  const conversationId = randomUUID();
  const sessionId = randomUUID();
  const turnId = randomUUID();
  assert.deepEqual(validation.validateVoiceSession({ body: {
    conversationId, sdp: validSdp(),
  } }).body, { conversationId, sdp: validSdp().trim() });
  assert.deepEqual(validation.validateVoiceTurn({ params: { conversationId }, body: {
    sessionId, turnId, userTranscript: " Hello ", assistantTranscript: " Hi ",
  } }).body, { sessionId, turnId, userTranscript: "Hello", assistantTranscript: "Hi" });
  for (const body of [
    { conversationId, sdp: "not-sdp" },
    { conversationId, sdp: "v=0\n".padEnd(65538, "x") },
    { conversationId, sdp: validSdp(), apiKey: "forbidden" },
  ]) assert.throws(() => validation.validateVoiceSession({ body }), {
    code: "VALIDATION_ERROR",
  });
  assert.throws(() => validation.validateVoiceTurn({ params: { conversationId }, body: {
    sessionId, turnId, userTranscript: "", assistantTranscript: "partial",
  } }), { code: "VALIDATION_ERROR" });
});

test("voice provider sends server-owned Realtime WebRTC configuration and returns SDP only", async () => {
  let request;
  const provider = createVoiceProvider({
    apiKey: "server-only-key", model: "realtime-test", transcriptionModel: "transcribe-test",
    voice: "marin", fetchImpl: async (url, options) => {
      request = { url, options };
      return { ok: true, text: async () => "v=0\r\ns=provider-answer\r\n" };
    },
  });
  const result = await provider.createSession({
    sdp: validSdp(), instructions: "Private instructions", organizationId: "org-1",
    userId: "user-1", expiresAtSeconds: 123456,
  });
  assert.equal(request.url, REALTIME_CALLS_URL);
  assert.equal(request.options.headers.Authorization, "Bearer server-only-key");
  assert.match(request.options.headers["OpenAI-Safety-Identifier"], /^[a-f0-9]{64}$/);
  assert.doesNotMatch(request.options.headers["OpenAI-Safety-Identifier"], /org-1|user-1/);
  assert.equal(request.options.body.get("sdp"), validSdp());
  assert.deepEqual(JSON.parse(request.options.body.get("session")), buildRealtimeSession({
    model: "realtime-test", transcriptionModel: "transcribe-test", voice: "marin",
    instructions: "Private instructions", expiresAtSeconds: 123456,
  }));
  assert.equal(result.sdp, "v=0\r\ns=provider-answer\r\n");
  assert.doesNotMatch(JSON.stringify(result), /server-only-key|Private instructions/);
});

test("voice provider masks missing-key, network, HTTP, and malformed-answer failures", async () => {
  const cases = [
    createVoiceProvider({ apiKey: "", fetchImpl: async () => assert.fail() }),
    createVoiceProvider({ apiKey: "key", fetchImpl: async () => { throw new Error("secret"); } }),
    createVoiceProvider({ apiKey: "key", fetchImpl: async () => ({
      ok: false, text: async () => "raw vendor credential",
    }) }),
    createVoiceProvider({ apiKey: "key", fetchImpl: async () => ({
      ok: true, text: async () => "not sdp",
    }) }),
  ];
  for (const provider of cases) {
    await assert.rejects(() => provider.createSession({
      sdp: validSdp(), instructions: "x", organizationId: "o", userId: "u",
    }), (error) => {
      assert.equal(error.code, "AI_VOICE_UNAVAILABLE");
      assert.doesNotMatch(error.message, /secret|credential|vendor/i);
      return true;
    });
  }
});

test("voice session leases enforce one active call, ownership, and expiry", () => {
  let time = 1000;
  const store = createVoiceSessionStore({ now: () => time });
  const scope = { organizationId: "org", userId: "user", conversationId: "conversation" };
  const first = store.acquire({ ...scope, durationSeconds: 10 });
  assert.ok(store.findOwned({ ...scope, sessionId: first.id }));
  assert.equal(store.findOwned({ ...scope, sessionId: first.id, userId: "other" }), null);
  assert.throws(() => store.acquire({ ...scope, durationSeconds: 10 }), { status: 409 });
  time = 11001;
  assert.equal(store.findOwned({ ...scope, sessionId: first.id }), null);
  const second = store.acquire({ ...scope, durationSeconds: 10 });
  assert.equal(store.release({ ...scope, sessionId: second.id }), true);
  assert.equal(store.release({ ...scope, sessionId: second.id }), false);
});

function serviceFixture() {
  const organizationId = randomUUID();
  const user = { id: randomUUID(), displayName: "Voice User" };
  const conversation = { id: randomUUID(), title: "New conversation" };
  const messages = [];
  const data = {
    findConversation: async (org, userId, id) =>
      org === organizationId && userId === user.id && id === conversation.id
        ? conversation : null,
    listRecentMessages: async () => [{ role: "user", content: "Prior context" }],
    findUserMessageByRequest: async (_org, _user, requestId) =>
      messages.find(({ clientRequestId }) => clientRequestId === requestId) || null,
    findAssistantForMessage: async (_org, messageId) =>
      messages.find(({ replyToMessageId }) => replyToMessageId === messageId) || null,
    createUserMessage: async (input) => {
      const message = { id: randomUUID(), conversationId: input.conversationId, role: "user",
        content: input.content, clientRequestId: input.requestId, metadata: input.metadata };
      messages.push(message); return message;
    },
    createAssistantMessage: async (input) => {
      const message = { id: randomUUID(), conversationId: input.conversationId,
        role: "assistant", content: input.content, replyToMessageId: input.userMessageId,
        metadata: input.metadata };
      messages.push(message); return message;
    },
    generateTitle: async () => {},
    touchConversation: async () => {},
  };
  const providerCalls = [];
  const provider = { createSession: async (input) => {
    providerCalls.push(input);
    if (provider.failNext) {
      provider.failNext = false;
      throw new Error("raw provider failure");
    }
    return { sdp: "v=0\r\ns=answer\r\n", model: "test", voice: "marin" };
  } };
  const sessions = createVoiceSessionStore();
  const service = createVoiceService({ repository: data, provider, sessions, durationSeconds: 600 });
  return { organizationId, user, conversation, messages, provider, providerCalls, service };
}

test("voice service scopes session creation and stores one idempotent completed pair", async () => {
  const fixture = serviceFixture();
  const created = await fixture.service.createSession({
    organizationId: fixture.organizationId, user: fixture.user,
    input: { conversationId: fixture.conversation.id, sdp: validSdp() },
  });
  assert.match(fixture.providerCalls[0].instructions, /Live voice rules/);
  assert.match(fixture.providerCalls[0].instructions, /Prior context/);
  assert.equal(created.maxDurationSeconds, 600);
  assert.doesNotMatch(JSON.stringify(created), /instructions|apiKey/);
  const input = { sessionId: created.sessionId, turnId: randomUUID(),
    userTranscript: "How is my training?", assistantTranscript: "Let us review it." };
  const first = await fixture.service.persistTurn({
    organizationId: fixture.organizationId, user: fixture.user,
    conversationId: fixture.conversation.id, input,
  });
  const duplicate = await fixture.service.persistTurn({
    organizationId: fixture.organizationId, user: fixture.user,
    conversationId: fixture.conversation.id, input,
  });
  assert.equal(first.duplicate, false);
  assert.equal(duplicate.duplicate, true);
  assert.deepEqual(fixture.messages.map(({ role }) => role), ["user", "assistant"]);
  assert.equal(fixture.messages[0].metadata.inputMode, "voice");
  assert.equal(fixture.messages[1].metadata.outputMode, "voice");
  assert.doesNotMatch(JSON.stringify(fixture.messages), /audio|base64|rawEvent/i);
  fixture.service.endSession({ organizationId: fixture.organizationId,
    userId: fixture.user.id, sessionId: created.sessionId });
  await assert.rejects(() => fixture.service.persistTurn({
    organizationId: fixture.organizationId, user: fixture.user,
    conversationId: fixture.conversation.id, input: { ...input, turnId: randomUUID() },
  }), { status: 404 });
});

test("voice service rejects cross-tenant conversations and releases failed setup leases", async () => {
  const fixture = serviceFixture();
  await assert.rejects(() => fixture.service.createSession({
    organizationId: randomUUID(), user: fixture.user,
    input: { conversationId: fixture.conversation.id, sdp: validSdp() },
  }), { status: 404 });
  assert.equal(fixture.providerCalls.length, 0);
  fixture.provider.failNext = true;
  await assert.rejects(() => fixture.service.createSession({
    organizationId: fixture.organizationId, user: fixture.user,
    input: { conversationId: fixture.conversation.id, sdp: validSdp() },
  }), (error) => {
    assert.equal(error.code, "AI_VOICE_UNAVAILABLE");
    assert.doesNotMatch(error.message, /raw provider/i);
    return true;
  });
  const retry = await fixture.service.createSession({
    organizationId: fixture.organizationId, user: fixture.user,
    input: { conversationId: fixture.conversation.id, sdp: validSdp() },
  });
  assert.ok(retry.sessionId);
});

test("voice routes require existing auth/org middleware plus CSRF, validation, and limits", () => {
  const source = readFileSync(join(__dirname, "../src/modules/ai/ai.routes.js"), "utf8");
  assert.match(source, /router\.use\(authenticate, requireOrganization\)/);
  assert.match(source, /post\("\/voice\/session", csrf, voiceSessionRateLimit/);
  assert.match(source, /delete\("\/voice\/session\/:sessionId", csrf/);
  assert.match(source, /post\("\/conversations\/:conversationId\/voice\/turns", csrf, messageRateLimit/);
  assert.match(source, /validate\(validation\.validateVoiceSession\)/);
  assert.match(source, /validate\(validation\.validateVoiceTurn\)/);
});

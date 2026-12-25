const test = require("node:test");
const assert = require("node:assert/strict");
const { randomUUID } = require("node:crypto");
const { createGeminiVoiceProvider, TOKEN_URL } = require("../src/modules/ai/ai.gemini.voice.provider");
const { createVoiceService } = require("../src/modules/ai/ai.voice.service");
const { createVoiceSessionStore } = require("../src/modules/ai/ai.voice.sessions");
const validation = require("../src/modules/ai/ai.validation");

test("Gemini Live issues a single-use, expiring, fully locked token without exposing permanent credentials", async () => {
  let request;
  const provider = createGeminiVoiceProvider({ apiKey: "permanent-private-key", model: "gemini-3.8-live", voice: "Aoede", now: () => 1000,
    fetchImpl: async (url, options) => { request = { url, options }; return new Response(JSON.stringify({ name: "auth_tokens/ephemeral" })); } });
  const result = await provider.createSession({ instructions: "Private context", expiresAtSeconds: 121 });
  assert.equal(request.url, TOKEN_URL);
  const body = JSON.parse(request.options.body);
  assert.equal(body.uses, 1);
  assert.equal(Date.parse(body.expireTime), 121000);
  assert.equal(Date.parse(body.newSessionExpireTime), 61000);
  assert.equal(body.fieldMask, undefined, "all setup fields locked");
  assert.deepEqual(body.bidiGenerateContentSetup.tools, []);
  assert.deepEqual(body.bidiGenerateContentSetup.inputAudioTranscription, {});
  assert.deepEqual(body.bidiGenerateContentSetup.outputAudioTranscription, {});
  assert.deepEqual(body.bidiGenerateContentSetup.generationConfig.responseModalities, ["AUDIO"]);
  assert.doesNotMatch(JSON.stringify(result), /permanent-private-key|Private context/);
});
test("Gemini voice validation requires explicit provider, no SDP, and no arbitrary configuration", () => {
  const conversationId = randomUUID();
  assert.deepEqual(validation.validateVoiceSession({ body: { conversationId, provider: "gemini" } }).body, { conversationId, provider: "gemini" });
  for (const body of [{ conversationId }, { conversationId, provider: "gemini", sdp: "v=0\n" },
    { conversationId, provider: "gemini", model: "arbitrary" }, { conversationId, provider: "other" }]) {
    assert.throws(() => validation.validateVoiceSession({ body }), { code: "VALIDATION_ERROR" });
  }
});
test("Gemini Live HTTP errors are sanitized, quota is not retried", async () => {
  for (const [status, code] of [[429, "AI_RATE_LIMITED"], [403, "AI_PROVIDER_AUTH"], [400, "AI_PROVIDER_REQUEST_INVALID"], [503, "AI_VOICE_UNAVAILABLE"]]) {
    let calls = 0;
    const provider = createGeminiVoiceProvider({ apiKey: "private", fetchImpl: async () => { calls++; return new Response("secret vendor detail", { status }); } });
    await assert.rejects(() => provider.createSession({ instructions: "private", expiresAtSeconds: Date.now() / 1000 + 60 }), (error) => {
      assert.equal(error.code, code); assert.doesNotMatch(error.message, /secret|vendor detail|private/); return true;
    });
    assert.equal(calls, 1);
  }
});
test("Gemini voice uses owned leases, releases failed sessions, and persists correct model metadata", async () => {
  const conversationId = randomUUID(), user = { id: randomUUID() }, organizationId = randomUUID();
  let metadata, fail = true;
  const sessions = createVoiceSessionStore();
  const repository = {
    findConversation: async (org, uid, id) => org === organizationId && uid === user.id && id === conversationId ? { id } : null,
    listRecentMessages: async () => [], findUserMessageByRequest: async () => null,
    createUserMessage: async (input) => ({ ...input, id: randomUUID() }), generateTitle: async () => {},
    createAssistantMessage: async (input) => { metadata = input.metadata; return { ...input, id: randomUUID() }; }, touchConversation: async () => {},
  };
  const service = createVoiceService({ repository, sessions,
    provider: { createSession: () => assert.fail("OpenAI not used") },
    geminiProvider: { createSession: async () => { if (fail) throw new Error("private"); return { token: "auth_tokens/test", model: "gemini-live-test", voice: "Aoede" }; } },
  });
  const scope = { organizationId, user, input: { conversationId, provider: "gemini" } };
  await assert.rejects(() => service.createSession({ ...scope, organizationId: "other" }), { code: "NOT_FOUND" });
  await assert.rejects(() => service.createSession(scope), { code: "AI_VOICE_UNAVAILABLE" });
  fail = false;
  const session = await service.createSession(scope);
  assert.equal(session.provider, "gemini");
  await assert.rejects(() => service.createSession(scope), { code: "CONFLICT" });
  const input = { sessionId: session.sessionId, turnId: randomUUID(), userTranscript: "Hello", assistantTranscript: "Hi" };
  await assert.rejects(() => service.persistTurn({ organizationId: "other", user, conversationId, input }), { code: "NOT_FOUND" });
  await service.persistTurn({ organizationId, user, conversationId, input });
  assert.equal(metadata.model, "gemini-live-test"); assert.equal(metadata.provider, "gemini");
  service.endSession({ organizationId, userId: user.id, sessionId: session.sessionId });
  await assert.rejects(() => service.persistTurn({ organizationId, user, conversationId, input }), { code: "NOT_FOUND" });
});

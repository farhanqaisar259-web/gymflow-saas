const test = require("node:test");
const assert = require("node:assert/strict");
const { randomUUID } = require("node:crypto");
const { createAiProvider } = require("../src/modules/ai/ai.provider");
const { createAiService } = require("../src/modules/ai/ai.service");
const { openEventStream, writeEvent, publicStreamError } = require("../src/modules/ai/ai.stream");
const rateLimit = require("../src/middleware/rate-limit");

async function collect(iterable) {
  const values = [];
  for await (const value of iterable) values.push(value);
  return values;
}

test("provider streams Responses API text deltas and completion metadata", async () => {
  let payload;
  let requestOptions;
  const signal = new AbortController().signal;
  const provider = createAiProvider({
    apiKey: "test-key",
    model: "test-model",
    createClient: () => ({ responses: { create: async (body, options) => {
      payload = body;
      requestOptions = options;
      return (async function* events() {
        yield { type: "response.created", response: { id: "resp_1" } };
        yield { type: "response.output_text.delta", delta: "Hello" };
        yield { type: "response.output_text.delta", delta: " world" };
        yield { type: "response.completed", response: {
          id: "resp_1", model: "test-model",
          usage: { input_tokens: 4, output_tokens: 2, total_tokens: 6 },
        } };
      })();
    } } }),
  });
  const events = await collect(provider.streamReply({
    messages: [{ role: "user", content: "Hi" }],
    instructions: "Be useful",
    profileVersion: "gymflow-ai-v1",
    signal,
  }));
  assert.equal(payload.stream, true);
  assert.equal(payload.store, false);
  assert.deepEqual(payload.tools, [{ type: "web_search" }]);
  assert.equal(payload.tool_choice, "auto");
  assert.equal(requestOptions.signal, signal);
  assert.deepEqual(events, [
    { type: "delta", delta: "Hello" },
    { type: "delta", delta: " world" },
    { type: "completed", providerResponseId: "resp_1", model: "test-model",
      usage: { inputTokens: 4, outputTokens: 2, totalTokens: 6 },
      citations: [], webSearchUsed: false },
  ]);
});

test("provider sanitizes malformed, failed, incomplete, and aborted streams", async () => {
  for (const source of [
    [{ type: "response.output_text.delta" }],
    [{ type: "error", message: "raw provider details" }],
    [{ type: "response.output_text.delta", delta: "unfinished" }],
  ]) {
    const provider = createAiProvider({
      apiKey: "test-key",
      createClient: () => ({ responses: { create: async () => (async function* events() {
        for (const event of source) yield event;
      })() } }),
    });
    await assert.rejects(() => collect(provider.streamReply({ messages: [] })), (error) => {
      assert.equal(error.code, "AI_UNAVAILABLE");
      assert.doesNotMatch(error.message, /raw provider/i);
      return true;
    });
  }
  const controller = new AbortController();
  controller.abort();
  const abortedProvider = createAiProvider({
    apiKey: "test-key",
    createClient: () => ({ responses: { create: async () => (async function* events() {
      yield { type: "response.output_text.delta", delta: "not delivered" };
    })() } }),
  });
  await assert.rejects(() => collect(abortedProvider.streamReply({
    messages: [], signal: controller.signal,
  })), { code: "AI_ABORTED", status: 499 });
});

function streamingFixture(streamFactory) {
  const organizationId = randomUUID();
  const user = { id: randomUUID(), displayName: "Streaming User" };
  let conversation = { id: randomUUID(), title: "New conversation", mode: "chat",
    messageCount: 0, preview: "", createdAt: "2026-01-01", updatedAt: "2026-01-01" };
  const messages = [];
  let assistantWrites = 0;
  let providerCalls = 0;
  const data = {
    findConversation: async (org, userId, id) =>
      org === organizationId && userId === user.id && id === conversation.id
        ? conversation : null,
    findUserMessageByRequest: async (_org, _userId, id) =>
      messages.find(({ clientRequestId }) => clientRequestId === id) || null,
    findAssistantForMessage: async (_org, id) =>
      messages.find(({ replyToMessageId }) => replyToMessageId === id) || null,
    createUserMessage: async ({ conversationId, requestId, content }) => {
      const message = { id: randomUUID(), conversationId, role: "user", content,
        clientRequestId: requestId, createdAt: "2026-01-01T00:00:01Z" };
      messages.push(message);
      return message;
    },
    generateTitle: async ({ title }) => { conversation = { ...conversation, title }; },
    touchConversation: async () => {},
    listRecentMessages: async () => messages,
    createAssistantMessage: async ({ conversationId, userMessageId, content, metadata }) => {
      assistantWrites += 1;
      const message = { id: randomUUID(), conversationId, role: "assistant", content,
        replyToMessageId: userMessageId, metadata, createdAt: "2026-01-01T00:00:02Z" };
      messages.push(message);
      return message;
    },
  };
  const aiProvider = { streamReply(args) {
    providerCalls += 1;
    return streamFactory(args);
  } };
  return {
    service: createAiService({ repository: data, provider: aiProvider }),
    organizationId, user, conversation, messages,
    get assistantWrites() { return assistantWrites; },
    get providerCalls() { return providerCalls; },
  };
}

function streamArguments(fixture, requestId = randomUUID(), signal = new AbortController().signal) {
  const emitted = [];
  return {
    emitted,
    args: {
      organizationId: fixture.organizationId,
      user: fixture.user,
      conversationId: fixture.conversation.id,
      input: { requestId, content: "Stream this response" },
      signal,
      events: {
        started: async (data) => emitted.push(["started", data]),
        delta: async (data) => emitted.push(["delta", data]),
        completed: async (data) => emitted.push(["completed", data]),
      },
    },
  };
}

test("stream service combines deltas and persists exactly one exchange", async () => {
  const fixture = streamingFixture(async function* stream() {
    yield { type: "delta", delta: "A polished" };
    yield { type: "delta", delta: " answer." };
    yield { type: "completed", providerResponseId: "resp_stream", model: "mock", usage: null };
  });
  const { args, emitted } = streamArguments(fixture);
  const result = await fixture.service.streamMessage(args);
  assert.equal(result.assistantMessage.content, "A polished answer.");
  assert.equal(fixture.messages.filter(({ role }) => role === "user").length, 1);
  assert.equal(fixture.messages.filter(({ role }) => role === "assistant").length, 1);
  assert.equal(fixture.assistantWrites, 1);
  assert.deepEqual(emitted.map(([event]) => event), ["started", "delta", "delta", "completed"]);
});

test("stream retry returns the persisted exchange without duplicate writes", async () => {
  const fixture = streamingFixture(async function* stream() {
    yield { type: "delta", delta: "Once" };
    yield { type: "completed", providerResponseId: "resp_once", model: "mock", usage: null };
  });
  const requestId = randomUUID();
  await fixture.service.streamMessage(streamArguments(fixture, requestId).args);
  const retry = streamArguments(fixture, requestId);
  const result = await fixture.service.streamMessage(retry.args);
  assert.equal(result.duplicate, true);
  assert.equal(fixture.providerCalls, 1);
  assert.equal(fixture.assistantWrites, 1);
  assert.deepEqual(retry.emitted.map(([event]) => event), ["started", "completed"]);
});

test("failed and cancelled streams keep one user message and no partial assistant", async () => {
  const failed = streamingFixture(async function* stream() {
    yield { type: "delta", delta: "Partial" };
    throw new Error("raw upstream failure");
  });
  await assert.rejects(() => failed.service.streamMessage(streamArguments(failed).args),
    { code: "AI_UNAVAILABLE" });
  assert.deepEqual(failed.messages.map(({ role }) => role), ["user"]);
  assert.equal(failed.assistantWrites, 0);

  const controller = new AbortController();
  const cancelled = streamingFixture(async function* stream() {
    yield { type: "delta", delta: "Partial" };
    controller.abort();
    yield { type: "delta", delta: " ignored" };
  });
  await assert.rejects(() => cancelled.service.streamMessage(
    streamArguments(cancelled, randomUUID(), controller.signal).args
  ), { code: "AI_ABORTED" });
  assert.deepEqual(cancelled.messages.map(({ role }) => role), ["user"]);
  assert.equal(cancelled.assistantWrites, 0);
});

test("a second generation in the same conversation is rejected and the lock is released", async () => {
  let release;
  const gate = new Promise((resolve) => { release = resolve; });
  let started;
  const providerStarted = new Promise((resolve) => { started = resolve; });
  const fixture = streamingFixture(async function* stream() {
    started();
    await gate;
    yield { type: "delta", delta: "Done" };
    yield { type: "completed", providerResponseId: "resp_lock", model: "mock", usage: null };
  });
  const first = fixture.service.streamMessage(streamArguments(fixture).args);
  await providerStarted;
  await assert.rejects(() => fixture.service.streamMessage(streamArguments(fixture).args), {
    status: 409, code: "CONFLICT",
  });
  release();
  await first;
  assert.equal(fixture.assistantWrites, 1);
});

test("SSE helper emits deterministic safe events and headers", () => {
  const writes = [];
  const headers = {};
  const response = {
    destroyed: false, writableEnded: false,
    status(value) { this.statusCode = value; return this; },
    set(values) { Object.assign(headers, values); },
    flushHeaders() { this.flushed = true; },
    write(value) { writes.push(value); },
    flush() { this.didFlush = true; },
  };
  openEventStream(response);
  assert.equal(response.statusCode, 200);
  assert.equal(headers["Content-Type"], "text/event-stream; charset=utf-8");
  assert.equal(headers["X-Accel-Buffering"], "no");
  assert.equal(writeEvent(response, "message.delta", { delta: "line\ntext" }), true);
  assert.equal(writes[0], 'event: message.delta\ndata: {"delta":"line\\ntext"}\n\n');
  assert.deepEqual(publicStreamError(new Error("database secret")), {
    code: "AI_STREAM_ERROR",
    message: "The response could not be completed. Your message was saved; please try again.",
    retryable: true,
  });
});

test("message rate limiter rejects excess streaming attempts", () => {
  const middleware = rateLimit({ windowMs: 60000, limit: 2 });
  const req = { ip: "127.0.0.9", socket: {} };
  const res = { set() {} };
  const errors = [];
  middleware(req, res, (error) => errors.push(error || null));
  middleware(req, res, (error) => errors.push(error || null));
  middleware(req, res, (error) => errors.push(error || null));
  middleware.close();
  assert.deepEqual(errors.slice(0, 2), [null, null]);
  assert.equal(errors[2].code, "RATE_LIMITED");
  assert.equal(errors[2].status, 429);
});

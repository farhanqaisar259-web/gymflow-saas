const test = require("node:test");
const assert = require("node:assert/strict");
const { createGeminiProvider } = require("../src/modules/ai/ai.gemini.provider");

const answer = (text, finishReason) => ({ candidates: [{ content: { parts: [{ text }] }, ...(finishReason ? { finishReason } : {}) }] });
const packet = (body) => `data: ${JSON.stringify(body)}\r\n\r\n`;
function stream(packets, split = false) {
  return new Response(new ReadableStream({ start(controller) {
    const bytes = new TextEncoder().encode(packets.join(""));
    if (split) for (const byte of bytes) controller.enqueue(Uint8Array.of(byte));
    else controller.enqueue(bytes);
    controller.close();
  } }), { status: 200 });
}
const options = { apiKey: "test-key", retryDelayMs: 1, onDiagnostic: () => {} };
const input = { messages: [{ role: "user", content: "hello" }] };
async function collect(provider) {
  const events = [];
  for await (const item of provider.streamReply(input)) events.push(item);
  return events;
}

test("Gemini retries one 503 before emitting text and completes normally", async () => {
  let calls = 0;
  const provider = createGeminiProvider({ ...options, fetchImpl: async () => ++calls === 1
    ? new Response("private upstream detail", { status: 503 }) : stream([packet(answer("Hello", "STOP"))]) });
  const events = await collect(provider);
  assert.equal(calls, 2);
  assert.equal(events.at(-1).type, "completed");
  assert.equal(events[0].delta, "Hello");
});
test("Repeated 503 is a safe busy error and stops after two requests", async () => {
  let calls = 0;
  const provider = createGeminiProvider({ ...options, fetchImpl: async () => { calls++; return new Response("secret", { status: 503 }); } });
  await assert.rejects(() => collect(provider), { code: "AI_PROVIDER_BUSY" });
  assert.equal(calls, 2);
});
test("optional Search 400/429 permits one plain-chat fallback without claiming current verification", async () => {
  const bodies = [];
  const provider = createGeminiProvider({ ...options, fetchImpl: async (_url, request) => {
    bodies.push(JSON.parse(request.body));
    return bodies.length === 1 ? new Response("quota", { status: 429 }) : stream([packet(answer("Hi", "STOP"))]);
  } });
  const events = await collect(provider);
  assert.equal(bodies.length, 2);
  assert.equal(bodies[1].tools, undefined);
  assert.match(bodies[1].systemInstruction.parts[0].text, /Web Search is unavailable/);
  assert.equal(events.at(-1).searchUnavailable, true);
  const invalidBodies = [];
  const invalidSearchProvider = createGeminiProvider({ ...options, fetchImpl: async (_url, request) => {
    invalidBodies.push(JSON.parse(request.body));
    return invalidBodies.length === 1 ? new Response("search unsupported", { status: 400 })
      : stream([packet(answer("Plain chat works", "STOP"))]);
  } });
  const invalidSearchEvents = await collect(invalidSearchProvider);
  assert.equal(invalidBodies.length, 2);
  assert.equal(invalidBodies[1].tools, undefined);
  assert.equal(invalidSearchEvents[0].delta, "Plain chat works");
  let calls = 0;
  await assert.rejects(() => collect(createGeminiProvider({ ...options, fetchImpl: async () => {
    calls++; return new Response("quota", { status: 429 });
  } })), { code: "AI_RATE_LIMITED" });
  assert.equal(calls, 2);
});
test("SSE handles byte-split UTF8, comments, trailing event, and citations before final usage", async () => {
  const grounded = answer("你好 ");
  grounded.candidates[0].groundingMetadata = { groundingChunks: [{ web: { uri: "https://example.org", title: "Source" } }] };
  const events = await collect(createGeminiProvider({ ...options, fetchImpl: async () => stream([
    ": heartbeat\r\n\r\n", packet(grounded), packet(answer("world", "STOP")),
    `data: ${JSON.stringify({ usageMetadata: { totalTokenCount: 10 } })}`,
  ], true) }));
  assert.equal(events.filter((event) => event.type === "delta").map((event) => event.delta).join(""), "你好 world");
  assert.equal(events.at(-1).citations.length, 1);
  assert.equal(events.at(-1).webSearchUsed, true);
  assert.equal(events.at(-1).usage.totalTokens, 10);
});
test("Missing STOP, truncated JSON, token exhaustion, and mid-stream upstream errors never become completed replies", async () => {
  const cases = [
    [[packet(answer("partial"))], "AI_RESPONSE_INCOMPLETE"],
    [["data: {broken\n\n"], "AI_RESPONSE_INCOMPLETE"],
    [[packet(answer("partial", "MAX_TOKENS"))], "AI_RESPONSE_INCOMPLETE"],
    [[packet(answer("partial")), packet({ error: { code: 503, message: "private" } })], "AI_PROVIDER_BUSY"],
    [[packet({ promptFeedback: { blockReason: "SAFETY" } })], "AI_RESPONSE_BLOCKED"],
  ];
  for (const [packets, code] of cases) {
    let calls = 0;
    const provider = createGeminiProvider({ ...options, fetchImpl: async () => { calls++; return stream(packets); } });
    await assert.rejects(() => collect(provider), { code });
    assert.equal(calls, 1, "never retry a partial stream");
  }
});
test("Private thought parts are not emitted and timeout/cancellation stay distinct", async () => {
  const result = answer("Visible", "STOP");
  result.candidates[0].content.parts.unshift({ thought: true, text: "Hidden reasoning" });
  const events = await collect(createGeminiProvider({ ...options, fetchImpl: async () => stream([packet(result)]) }));
  assert.equal(events[0].delta, "Visible");
  const provider = createGeminiProvider({ ...options, fetchImpl: async () => { throw new DOMException("private", "TimeoutError"); } });
  await assert.rejects(() => collect(provider), { code: "AI_TIMEOUT" });
  const abort = new AbortController(); abort.abort();
  await assert.rejects(async () => { for await (const event of provider.streamReply({ ...input, signal: abort.signal })) assert.fail(event); }, { code: "AI_ABORTED" });
});

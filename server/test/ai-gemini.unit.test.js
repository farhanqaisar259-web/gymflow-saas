const test = require("node:test");
const assert = require("node:assert/strict");
const { createGeminiProvider, GEMINI_MODELS, geminiContents, geminiTools } =
  require("../src/modules/ai/ai.gemini.provider");
const { createAiProvider } = require("../src/modules/ai/ai.provider");
const validation = require("../src/modules/ai/ai.validation");
const config = require("../src/config/env");
const { createAiService } = require("../src/modules/ai/ai.service");

for (const method of ["sendMessage", "streamMessage"]) {
  test(`${method} routes supported provider names through the real selector before checking ownership`, async () => {
    let ownershipChecks = 0;
    const service = createAiService({ repository: {
      findConversation: async () => { ownershipChecks += 1; return null; },
    } });
    for (const name of ["openai", "gemini"]) {
      const configured = name !== "gemini" || Boolean(config.ai.geminiApiKey);
      await assert.rejects(() => service[method]({
        organizationId: "test-org", user: { id: "test-user" }, conversationId: "test-conversation",
        input: { requestId: "test-request", content: "Hello", provider: name,
          model: name === "gemini" ? config.ai.geminiModel : config.ai.model },
      }), { code: configured ? "NOT_FOUND" : "AI_UNAVAILABLE" });
    }
    assert.equal(ownershipChecks, config.ai.geminiApiKey ? 2 : 1);
  });
}

function response(body, status = 200) {
  return { ok: status >= 200 && status < 300, status,
    json: async () => body, body: body?.body };
}

test("Gemini provider calls the official REST endpoint with server key and long-context model", async () => {
  let request;
  const provider = createGeminiProvider({ apiKey: "test-key", model: GEMINI_MODELS[0],
    fetchImpl: async (url, options) => {
      request = { url, options };
      return response({ candidates: [{ content: { parts: [{ text: "Gemini answer" }] } }],
        usageMetadata: { promptTokenCount: 30, candidatesTokenCount: 4, totalTokenCount: 34 } });
    } });
  const result = await provider.generateReply({ messages: [
    { role: "user", content: "Hello" }, { role: "assistant", content: "Hi" },
  ], instructions: "GymFlow profile" });
  assert.match(request.url, /models\/gemini-3\.8-flash:generateContent$/);
  assert.equal(request.options.headers["x-goog-api-key"], "test-key");
  const body = JSON.parse(request.options.body);
  assert.deepEqual(body.contents.map(({ role }) => role), ["user", "model"]);
  assert.deepEqual(body.systemInstruction.parts, [{ text: "GymFlow profile" }]);
  assert.deepEqual(body.tools, [{ googleSearch: {} }]);
  assert.equal(body.generationConfig.maxOutputTokens, 4096);
  assert.equal(result.content, "Gemini answer");
  assert.deepEqual(result.usage, { inputTokens: 30, outputTokens: 4, totalTokens: 34 });
});

test("Gemini streams SSE deltas, grounded citations, and completion without losing CRLF events", async () => {
  const packets = [
    `data: ${JSON.stringify({ candidates: [{ content: { parts: [{ text: "Hello " }] } }] })}\r\n\r\n`,
    `data: ${JSON.stringify({ candidates: [{ finishReason: "STOP", content: { parts: [{ text: "world" }] }, groundingMetadata: {
      groundingChunks: [{ web: { uri: "https://example.org/source", title: "Source" } }],
    } }], usageMetadata: { promptTokenCount: 3, candidatesTokenCount: 2, totalTokenCount: 5 } })}\r\n\r\n`,
  ];
  const body = new ReadableStream({ start(controller) {
    for (const packet of packets) controller.enqueue(new TextEncoder().encode(packet));
    controller.close();
  } });
  const provider = createGeminiProvider({ apiKey: "test-key", fetchImpl: async () => ({ ok: true, body }) });
  const values = [];
  for await (const item of provider.streamReply({ messages: [{ role: "user", content: "latest?" }] })) {
    values.push(item);
  }
  assert.deepEqual(values.filter(({ type }) => type === "delta").map(({ delta }) => delta), ["Hello ", "world"]);
  assert.ok(values.some(({ type }) => type === "research"));
  assert.equal(values.filter(({ type }) => type === "citation").length, 1);
  assert.equal(values.at(-1).type, "completed");
  assert.equal(values.at(-1).webSearchUsed, true);
});

test("Gemini retries ordinary chat without optional Search grounding after a grounding quota response", async () => {
  const bodies = [];
  let requestCount = 0;
  const provider = createGeminiProvider({ apiKey: "test-key", fetchImpl: async (_url, options) => {
    requestCount += 1;
    bodies.push(JSON.parse(options.body));
    if (requestCount === 1) return response({ error: { status: "RESOURCE_EXHAUSTED" } }, 429);
    return response({ candidates: [{ content: { parts: [{ text: "Basic chat is available." }] } }] });
  } });
  const result = await provider.generateReply({ messages: [{ role: "user", content: "Hello" }] });
  assert.equal(requestCount, 2);
  assert.deepEqual(bodies[0].tools, [{ googleSearch: {} }]);
  assert.equal("tools" in bodies[1], false);
  assert.equal(result.content, "Basic chat is available.");
  assert.equal(result.webSearchUsed, false);
});

test("Gemini stream also falls back from Search grounding while preserving SSE text", async () => {
  const bodies = [];
  const provider = createGeminiProvider({ apiKey: "test-key", fetchImpl: async (_url, options) => {
    bodies.push(JSON.parse(options.body));
    if (bodies.length === 1) return response({ error: { status: "RESOURCE_EXHAUSTED" } }, 429);
    const packet = `data: ${JSON.stringify({ candidates: [{ finishReason: "STOP", content: { parts: [{ text: "Stream works." }] } }] })}\n\n`;
    return { ok: true, body: new ReadableStream({ start(controller) {
      controller.enqueue(new TextEncoder().encode(packet));
      controller.close();
    } }) };
  } });
  const events = [];
  for await (const event of provider.streamReply({ messages: [{ role: "user", content: "Hello" }] })) {
    events.push(event);
  }
  assert.equal("tools" in bodies[1], false);
  assert.equal(events.find((event) => event.type === "delta")?.delta, "Stream works.");
  assert.equal(events.at(-1).type, "completed");
  assert.equal(events.at(-1).webSearchUsed, false);
});

test("Gemini reports quota exhaustion as a safe actionable error", async () => {
  const provider = createGeminiProvider({ apiKey: "test-key", fetchImpl: async () =>
    response({ error: { status: "RESOURCE_EXHAUSTED", message: "private provider detail" } }, 429) });
  await assert.rejects(() => provider.generateReply({ messages: [{ role: "user", content: "Hello" }] }),
    { status: 429, code: "AI_RATE_LIMITED",
      message: "Gemini has reached a rate or quota limit. Check Google AI Studio project limits, or try again later." });
});

test("Gemini agent function calls round-trip through bounded function responses", async () => {
  let callCount = 0;
  let secondBody;
  const provider = createGeminiProvider({ apiKey: "test-key", fetchImpl: async (_url, options) => {
    callCount += 1;
    const body = JSON.parse(options.body);
    if (callCount === 1) return response({ candidates: [{ content: { role: "model", parts: [
      { functionCall: { name: "get_member_summary", args: {} } },
    ] } }] });
    secondBody = body;
    return response({ candidates: [{ content: { role: "model", parts: [{ text: "There are members." }] } }] });
  } });
  const tools = [{ type: "function", name: "get_member_summary", description: "Read counts",
    parameters: { type: "object", properties: {}, required: [], additionalProperties: false } }];
  const first = await provider.createAgentResponse({ messages: [{ role: "user", content: "Count members" }], tools });
  assert.equal(first.calls[0].name, "get_member_summary");
  const continuation = [...first.output, { type: "function_call_output", call_id: first.calls[0].callId,
    output: JSON.stringify({ totalMembers: 1 }) }];
  const final = await provider.createAgentResponse({ messages: [{ role: "user", content: "Count members" }],
    continuation, tools });
  assert.equal(final.content, "There are members.");
  const toolResult = secondBody.contents.at(-1).parts[0].functionResponse;
  assert.equal(toolResult.name, "get_member_summary");
  assert.equal(toolResult.id, first.calls[0].callId);
  assert.deepEqual(geminiContents([{ role: "assistant", content: "prior" }]).map(({ role }) => role), ["model"]);
  const declaration = geminiTools(tools)[0].functionDeclarations[0];
  assert.equal(declaration.name, "get_member_summary");
  assert.equal("additionalProperties" in declaration.parameters, false);
});

test("Gemini wrapper uses safe fixed errors and rejects unsupported model identifiers", async () => {
  const missing = createGeminiProvider({ apiKey: "", fetchImpl: () => assert.fail() });
  await assert.rejects(() => missing.generateReply({ messages: [] }), { status: 503, code: "AI_UNAVAILABLE" });
  const unsupported = createGeminiProvider({ apiKey: "test-key", fetchImpl: () => assert.fail() });
  await assert.rejects(() => unsupported.generateReply({ messages: [], model: "user-controlled-model" }),
    { status: 503, code: "AI_UNAVAILABLE" });
  const wrapped = createAiProvider({ apiKey: "", geminiProvider: missing });
  await assert.rejects(() => wrapped.generateGeminiReply({ messages: [] }), {
    code: "AI_UNAVAILABLE",
    message: "Gemini AI is temporarily unavailable. Your message was saved; please try again.",
  });
});

test("configuration detects both Gemini key names without exposing values and message validation bounds model choice", () => {
  const env = { NODE_ENV: "test", DB_USER: "test", DB_HOST: "127.0.0.1", DB_NAME: "test",
    google_gemini_api: "placeholder-only", GEMINI_MODEL: "gemini-3.8-flash" };
  const built = config.buildConfig(env);
  assert.equal(built.ai.provider, "gemini");
  assert.equal(built.ai.geminiApiKey, "placeholder-only");
  assert.equal(built.ai.contextMessageLimit, 80);
  const valid = validation.validateMessage({ params: { conversationId: "00000000-0000-4000-8000-000000000001" },
    body: { requestId: "00000000-0000-4000-8000-000000000002", content: "Hello",
      agentMode: false, provider: "gemini", model: "gemini-3.8-flash", images: [], videos: [] } });
  assert.equal(valid.body.provider, "gemini");
  assert.equal(valid.body.model, "gemini-3.8-flash");
  assert.throws(() => validation.validateMessage({ params: { conversationId: "00000000-0000-4000-8000-000000000001" },
    body: { requestId: "00000000-0000-4000-8000-000000000002", content: "Hello", provider: "other" } }),
  { code: "VALIDATION_ERROR" });
});

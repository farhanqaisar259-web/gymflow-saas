const test = require("node:test");
const assert = require("node:assert/strict");
const { randomUUID } = require("node:crypto");
const { readFileSync } = require("node:fs");
const { join } = require("node:path");
const {
  MAX_IMAGES,
  MAX_IMAGE_BYTES,
  MAX_TOTAL_IMAGE_BYTES,
  imageMetadata,
  isSingleFrameGif,
  validateImages,
} = require("../src/modules/ai/ai.images");
const validation = require("../src/modules/ai/ai.validation");
const { createAiProvider } = require("../src/modules/ai/ai.provider");
const { createAiService, providerMessages } = require("../src/modules/ai/ai.service");

const PNG = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Y9ZlZsAAAAASUVORK5CYII=";
const GIF = "R0lGODlhAQABAIAAAAAAAP///ywAAAAAAQABAAACAUwAOw==";

function dataUrl(mediaType, bytes) {
  const encoded = Buffer.isBuffer(bytes) ? bytes.toString("base64") : bytes;
  return `data:${mediaType};base64,${encoded}`;
}

function image(name = "photo.png", mediaType = "image/png", bytes = PNG) {
  return { name, dataUrl: dataUrl(mediaType, bytes) };
}

function req(body) {
  return { params: { conversationId: randomUUID() }, body };
}

test("vision accepts JPEG, PNG, WEBP, and one-frame GIF bytes", () => {
  const values = validateImages([
    image("photo.jpg", "image/jpeg", Buffer.from([0xff, 0xd8, 0xff, 0xd9])),
    image(),
    image("photo.webp", "image/webp", Buffer.from("RIFF1234WEBPVP8 ", "ascii")),
    image("photo.gif", "image/gif", GIF),
  ]);
  assert.equal(values.length, MAX_IMAGES);
  assert.deepEqual(values.map(({ mediaType }) => mediaType), [
    "image/jpeg", "image/png", "image/webp", "image/gif",
  ]);
  assert.equal(isSingleFrameGif(Buffer.from(GIF, "base64")), true);
});

test("vision rejects spoofed, malformed, animated, remote, and path-traversal input", () => {
  const gif = Buffer.from(GIF, "base64");
  const imageStart = gif.indexOf(0x2c);
  const animated = Buffer.concat([gif.subarray(0, -1), gif.subarray(imageStart)]);
  for (const value of [
    image("fake.png", "image/png", Buffer.from("not a png")),
    { name: "bad.png", dataUrl: "data:image/png;base64,%%%" },
    image("animated.gif", "image/gif", animated),
    { name: "remote.png", dataUrl: "https://example.com/image.png" },
    { name: "local.png", dataUrl: "http://127.0.0.1/image.png" },
    { name: "private.png", dataUrl: "http://10.0.0.1/image.png" },
    { name: "metadata.png", dataUrl: "http://169.254.169.254/latest/meta-data" },
    image("../secret.png"),
  ]) assert.throws(() => validateImages([value]), { code: "VALIDATION_ERROR" });
});

test("vision enforces per-image, aggregate, count, and exact object limits", () => {
  assert.equal(MAX_IMAGE_BYTES, 2 * 1024 * 1024);
  assert.equal(MAX_TOTAL_IMAGE_BYTES, 6 * 1024 * 1024);
  assert.throws(() => validateImages(Array.from({ length: MAX_IMAGES + 1 }, () => image())), {
    code: "VALIDATION_ERROR",
  });
  const oversized = Buffer.alloc(MAX_IMAGE_BYTES + 1);
  oversized.set([0xff, 0xd8, 0xff]);
  assert.throws(() => validateImages([image("large.jpg", "image/jpeg", oversized)]), {
    code: "VALIDATION_ERROR",
  });
  const large = Buffer.alloc(Math.floor(MAX_TOTAL_IMAGE_BYTES / 4) + 1);
  large.set([0xff, 0xd8, 0xff]);
  assert.throws(() => validateImages(Array.from({ length: 4 }, (_, index) =>
    image(`${index}.jpg`, "image/jpeg", large))), { code: "VALIDATION_ERROR" });
  assert.throws(() => validateImages([{ ...image(), extra: "not allowed" }]), {
    code: "VALIDATION_ERROR",
  });
});

test("message validation remains text-compatible and permits image-only input", () => {
  const requestId = randomUUID();
  assert.deepEqual(validation.validateMessage(req({ requestId, content: "Text only" })).body, {
    requestId, content: "Text only", agentMode: false, images: [],
  });
  const validated = validation.validateMessage(req({ requestId, images: [image()] })).body;
  assert.equal(validated.content, "");
  assert.equal(validated.images.length, 1);
  assert.throws(() => validation.validateMessage(req({ requestId, content: "" })), {
    code: "VALIDATION_ERROR",
  });
});

test("Responses API receives mixed input_text/input_image content with server-controlled detail", async () => {
  let payload;
  const provider = createAiProvider({
    apiKey: "test-key",
    model: "test-model",
    createClient: () => ({ responses: { create: async (value) => {
      payload = value;
      return { id: "response-1", model: "test-model", output_text: "Visible text" };
    } } }),
  });
  const attached = validateImages([image()]);
  await provider.generateReply({
    messages: [{ role: "user", content: "Read this", images: attached }],
    instructions: "Safe instructions",
    profileVersion: "vision-test",
  });
  assert.deepEqual(payload.input[0].content, [
    { type: "input_text", text: "Read this" },
    { type: "input_image", image_url: image().dataUrl, detail: "auto" },
  ]);
  assert.deepEqual(payload.tools, [{ type: "web_search" }]);
  assert.equal(payload.tool_choice, "auto");
  assert.equal(payload.store, false);
});

test("image-only provider input receives a safe prompt and prior images become descriptors", () => {
  const attached = validateImages([image()]);
  const previous = { id: "old", role: "user", content: "", metadata: imageMetadata(attached) };
  const current = { id: "new", role: "user", content: "", metadata: imageMetadata(attached) };
  assert.deepEqual(providerMessages([previous, current], "new", attached), [
    { role: "user", content: "[1 image attachment from an earlier message]" },
    { role: "user", content: "", images: attached },
  ]);
});

function serviceFixture(streamReply) {
  const organizationId = randomUUID();
  const user = { id: randomUUID(), displayName: "Vision User" };
  const conversation = { id: randomUUID(), title: "New conversation" };
  const messages = [];
  const repository = {
    findConversation: async (org, userId, id) =>
      org === organizationId && userId === user.id && id === conversation.id ? conversation : null,
    findUserMessageByRequest: async (_org, _user, requestId) =>
      messages.find((item) => item.clientRequestId === requestId) || null,
    findAssistantForMessage: async (_org, id) =>
      messages.find((item) => item.replyToMessageId === id) || null,
    createUserMessage: async ({ conversationId, requestId, content, metadata }) => {
      const item = { id: randomUUID(), conversationId, role: "user", content,
        clientRequestId: requestId, metadata, createdAt: "2026-01-01T00:00:00Z" };
      messages.push(item);
      return item;
    },
    generateTitle: async () => {},
    touchConversation: async () => {},
    listRecentMessages: async () => messages,
    createAssistantMessage: async ({ conversationId, userMessageId, content, metadata }) => {
      const item = { id: randomUUID(), conversationId, role: "assistant", content,
        replyToMessageId: userMessageId, metadata, createdAt: "2026-01-01T00:00:01Z" };
      messages.push(item);
      return item;
    },
  };
  return {
    organizationId, user, conversation, messages,
    service: createAiService({ repository, provider: { streamReply } }),
  };
}

test("streamed vision persists descriptors and citations but never image bytes", async () => {
  const citation = { type: "url_citation", url: "https://example.gov/form", title: "Form guide" };
  let received;
  const fixture = serviceFixture(async function* stream(input) {
    received = input;
    yield { type: "research", status: "searching" };
    yield { type: "delta", delta: "Your stance is visible." };
    yield { type: "citation", citation };
    yield { type: "completed", model: "test", citations: [citation], webSearchUsed: true };
  });
  const attached = validateImages([image("stance.png")]);
  const input = { requestId: randomUUID(), content: "Check my stance", images: attached };
  const events = [];
  const result = await fixture.service.streamMessage({
    organizationId: fixture.organizationId,
    user: fixture.user,
    conversationId: fixture.conversation.id,
    input,
    signal: new AbortController().signal,
    events: {
      started: async () => events.push("started"),
      research: async () => events.push("research"),
      delta: async () => events.push("delta"),
      citation: async () => events.push("citation"),
      completed: async () => events.push("completed"),
    },
  });
  assert.equal(received.messages.at(-1).images[0].dataUrl, image().dataUrl);
  assert.deepEqual(events, ["started", "research", "delta", "citation", "completed"]);
  assert.equal(result.assistantMessage.metadata.visionUsed, true);
  assert.equal(result.assistantMessage.metadata.webSearchUsed, true);
  assert.equal(result.assistantMessage.metadata.citations.length, 1);
  assert.equal(fixture.messages.filter(({ role }) => role === "user").length, 1);
  assert.equal(fixture.messages.filter(({ role }) => role === "assistant").length, 1);
  const persisted = JSON.stringify(fixture.messages);
  assert.doesNotMatch(persisted, /data:image|iVBOR/);
  assert.match(persisted, /stance\.png/);
});

test("cancelled vision keeps one retryable user message and persists no partial assistant", async () => {
  let calls = 0;
  const fixture = serviceFixture(async function* stream({ signal }) {
    calls += 1;
    if (calls === 1) {
      yield { type: "delta", delta: "Partial" };
      throw Object.assign(new Error("stopped"), { code: "AI_ABORTED" });
    }
    yield { type: "delta", delta: "Complete" };
    yield { type: "completed", model: "test", citations: [] };
  });
  const controller = new AbortController();
  const attached = validateImages([image()]);
  const args = {
    organizationId: fixture.organizationId, user: fixture.user,
    conversationId: fixture.conversation.id,
    input: { requestId: randomUUID(), content: "Analyze", images: attached },
    signal: controller.signal,
    events: { started: async () => {}, delta: async () => controller.abort(),
      completed: async () => {} },
  };
  await assert.rejects(() => fixture.service.streamMessage(args), { code: "AI_ABORTED" });
  assert.deepEqual(fixture.messages.map(({ role }) => role), ["user"]);
  const result = await fixture.service.streamMessage({
    ...args, signal: new AbortController().signal,
    events: { started: async () => {}, delta: async () => {}, completed: async () => {} },
  });
  assert.equal(result.assistantMessage.content, "Complete");
  assert.deepEqual(fixture.messages.map(({ role }) => role), ["user", "assistant"]);
});

test("request logging and browser code never expose image bodies or the OpenAI key", () => {
  const logger = readFileSync(join(__dirname, "../src/middleware/request-logger.js"), "utf8");
  const clientApi = readFileSync(join(__dirname,
    "../../client/src/features/ai/ai.api.js"), "utf8");
  assert.doesNotMatch(logger, /req\.body|dataUrl|base64|image bytes/i);
  assert.doesNotMatch(clientApi, /OPENAI_API_KEY|api\.openai\.com|input_image/);
});

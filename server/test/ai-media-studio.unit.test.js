const test = require("node:test");
const assert = require("node:assert/strict");
const { randomUUID } = require("node:crypto");
const validation = require("../src/modules/ai/ai.validation");
const { createAiProvider } = require("../src/modules/ai/ai.provider");
const { createAiService } = require("../src/modules/ai/ai.service");
const { AI_CAPABILITIES } = require("../src/modules/ai/ai.capabilities");

const PNG = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Y9ZlZsAAAAASUVORK5CYII=";

function sampleImage(name = "ref.png") {
  return { name, dataUrl: `data:image/png;base64,${PNG}` };
}

function mediaReq(body) {
  return { body };
}

test("studio capability is enabled in AI capabilities catalog", () => {
  assert.equal(AI_CAPABILITIES.studio.enabled, true);
  assert.equal(AI_CAPABILITIES.studio.key, "studio");
});

test("media validation accepts valid generation and edit requests", () => {
  const reqGen = mediaReq({
    requestId: randomUUID(),
    prompt: "Create an image of a futuristic gym",
    size: "1024x1024",
    style: "vivid",
    quality: "standard",
  });
  const validatedGen = validation.validateMediaGeneration(reqGen);
  assert.equal(validatedGen.body.prompt, "Create an image of a futuristic gym");
  assert.equal(validatedGen.body.operation, "generate");

  const reqEdit = mediaReq({
    requestId: randomUUID(),
    operation: "edit",
    prompt: "Make this photo look cinematic",
    referenceImage: sampleImage(),
  });
  const validatedEdit = validation.validateMediaGeneration(reqEdit);
  assert.equal(validatedEdit.body.operation, "edit");
  assert.equal(validatedEdit.body.referenceImages.length, 1);
});

test("media validation enforces prompt limit of 1000 chars and rejects empty prompt", () => {
  const longPrompt = "a".repeat(1001);
  assert.throws(
    () => validation.validateMediaGeneration(mediaReq({ requestId: randomUUID(), prompt: longPrompt })),
    (err) => err.status === 422 && Boolean(err.fields?.prompt?.[0].includes("1000"))
  );

  assert.throws(
    () => validation.validateMediaGeneration(mediaReq({ requestId: randomUUID(), prompt: "   " })),
    (err) => err.status === 422 && Boolean(err.fields?.prompt)
  );
});

test("media validation rejects invalid UUID, unsupported operation, size, and missing edit reference image", () => {
  assert.throws(
    () => validation.validateMediaGeneration(mediaReq({ requestId: "invalid-uuid", prompt: "Gym" })),
    (err) => err.status === 422 && Boolean(err.fields?.requestId)
  );

  assert.throws(
    () => validation.validateMediaGeneration(mediaReq({ requestId: randomUUID(), prompt: "Gym", operation: "video" })),
    (err) => err.status === 422 && Boolean(err.fields?.operation)
  );

  assert.throws(
    () => validation.validateMediaGeneration(mediaReq({ requestId: randomUUID(), prompt: "Gym", size: "9999x9999" })),
    (err) => err.status === 422 && Boolean(err.fields?.size)
  );

  assert.throws(
    () => validation.validateMediaGeneration(mediaReq({ requestId: randomUUID(), prompt: "Gym", operation: "edit" })),
    (err) => err.status === 422 && Boolean(err.fields?.referenceImage)
  );
});

test("media validation rejects unsupported media format and oversized image (> 4 MiB)", () => {
  const badFormat = { name: "test.bmp", dataUrl: "data:image/bmp;base64,1234" };
  assert.throws(
    () => validation.validateMediaGeneration(mediaReq({
      requestId: randomUUID(), operation: "edit", prompt: "Edit", referenceImage: badFormat,
    })),
    (err) => err.status === 422
  );

  const hugeBuffer = Buffer.alloc(4 * 1024 * 1024 + 100);
  const oversized = { name: "huge.png", dataUrl: `data:image/png;base64,${hugeBuffer.toString("base64")}` };
  assert.throws(
    () => validation.validateMediaGeneration(mediaReq({
      requestId: randomUUID(), operation: "edit", prompt: "Edit", referenceImage: oversized,
    })),
    (err) => err.status === 422
  );
});

test("AI provider generateImage and editImage handle successful responses and hide provider details on error", async () => {
  const provider = createAiProvider({
    apiKey: "test-key",
    model: "dall-e-3",
    createClient: () => ({
      images: {
        async generate({ prompt, size }) {
          return {
            data: [{ b64_json: "mock-b64-image-data", revised_prompt: `Revised: ${prompt}` }],
          };
        },
        async edit({ prompt, size }) {
          return {
            data: [{ b64_json: "mock-edited-b64-image-data", revised_prompt: `Edited: ${prompt}` }],
          };
        },
      },
    }),
  });

  const genResult = await provider.generateImage({ prompt: "Futuristic gym", size: "1024x1024" });
  assert.equal(genResult.b64Json, "mock-b64-image-data");
  assert.equal(genResult.revisedPrompt, "Revised: Futuristic gym");

  const editResult = await provider.editImage({
    imageBuffer: Buffer.from(PNG, "base64"),
    mimeType: "image/png",
    prompt: "Make cinematic",
    size: "1024x1024",
  });
  assert.equal(editResult.b64Json, "mock-edited-b64-image-data");

  const missingKeyProvider = createAiProvider({ apiKey: "" });
  await assert.rejects(
    () => missingKeyProvider.generateImage({ prompt: "Test" }),
    (err) => err.status === 503 && err.code === "AI_UNAVAILABLE"
  );
});

test("AI service generateMedia creates exchange and persists safe metadata without raw base64 data", async () => {
  const conversations = new Map();
  const messages = [];

  const repository = {
    async findConversation(orgId, userId, id) {
      return conversations.get(id) || null;
    },
    async createConversation({ organizationId, userId, title, mode }) {
      const conv = { id: randomUUID(), organizationId, userId, title, mode, updatedAt: new Date().toISOString() };
      conversations.set(conv.id, conv);
      return conv;
    },
    async findUserMessageByRequest(orgId, userId, requestId) {
      return messages.find((m) => m.clientRequestId === requestId && m.role === "user") || null;
    },
    async findAssistantForMessage(orgId, userMsgId) {
      return messages.find((m) => m.replyToMessageId === userMsgId && m.role === "assistant") || null;
    },
    async createUserMessage({ organizationId, userId, conversationId, requestId, content }) {
      const msg = { id: randomUUID(), organizationId, conversationId, userId, role: "user", content, clientRequestId: requestId, createdAt: new Date().toISOString() };
      messages.push(msg);
      return msg;
    },
    async createAssistantMessage({ organizationId, conversationId, userMessageId, content, metadata }) {
      const msg = { id: randomUUID(), organizationId, conversationId, role: "assistant", content, replyToMessageId: userMessageId, metadata, createdAt: new Date().toISOString() };
      messages.push(msg);
      return msg;
    },
    async touchConversation(orgId, userId, convId) {
      const conv = conversations.get(convId);
      if (conv) conv.updatedAt = new Date().toISOString();
      return conv;
    },
    async generateTitle() {},
  };

  const provider = {
    async generateImage({ prompt, size }) {
      return { b64Json: "mock-b64-result", revisedPrompt: `Enhanced: ${prompt}`, model: "dall-e-3", size: size || "1024x1024" };
    },
  };

  const service = createAiService({ repository, provider });
  const user = { id: randomUUID(), displayName: "Gym Owner" };
  const orgId = randomUUID();
  const reqId = randomUUID();

  const result = await service.generateMedia({
    organizationId: orgId,
    user,
    input: {
      requestId: reqId,
      prompt: "Motivational gym poster",
      operation: "generate",
      size: "1024x1024",
    },
  });

  assert.equal(result.b64Json, "mock-b64-result");
  assert.equal(result.metadata.mediaType, "image");
  assert.equal(result.metadata.dimensions, "1024x1024");
  assert.equal(result.metadata.model, "dall-e-3");

  const storedAssistant = messages.find((m) => m.role === "assistant");
  assert.ok(storedAssistant);
  assert.equal(storedAssistant.metadata.b64Json, undefined, "Raw Base64 image must NEVER be saved in database metadata_json");
  assert.equal(storedAssistant.metadata.mediaType, "image");

  const repeatResult = await service.generateMedia({
    organizationId: orgId,
    user,
    input: {
      requestId: reqId,
      prompt: "Motivational gym poster",
      operation: "generate",
      size: "1024x1024",
    },
  });
  assert.equal(repeatResult.duplicate, true);
  assert.equal(messages.filter((m) => m.role === "assistant").length, 1, "Idempotent request must not duplicate stored messages");
});

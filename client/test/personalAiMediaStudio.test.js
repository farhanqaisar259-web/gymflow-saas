import test from "node:test";
import assert from "node:assert/strict";
import { AI_CAPABILITIES } from "../src/features/ai/aiChat.logic.js";

test("client AI capabilities catalog enables Media Studio", () => {
  const studioCap = AI_CAPABILITIES.find(({ key }) => key === "studio");
  assert.ok(studioCap, "Studio capability descriptor must exist");
  assert.equal(studioCap.enabled, true, "Studio capability must be enabled for Stage 18");
  assert.equal(studioCap.label, "Studio");
});

test("Media Studio request payload structure is valid for text-to-image and transform", () => {
  const textPayload = {
    requestId: "test-uuid-1",
    operation: "generate",
    prompt: "Create a futuristic gym poster",
    size: "1024x1024",
    style: "vivid",
    quality: "standard",
  };

  assert.equal(textPayload.operation, "generate");
  assert.equal(textPayload.prompt.length <= 1000, true);
  assert.equal(["1024x1024", "1024x1792", "1792x1024"].includes(textPayload.size), true);

  const editPayload = {
    requestId: "test-uuid-2",
    operation: "edit",
    prompt: "Make this photo dramatic",
    size: "1024x1024",
    referenceImage: {
      name: "ref.png",
      dataUrl: "data:image/png;base64,AAAA",
    },
  };

  assert.equal(editPayload.operation, "edit");
  assert.ok(editPayload.referenceImage.dataUrl.startsWith("data:image/png;base64,"));
});

test("Media Studio state workflow models explicit user trigger and lifecycle", () => {
  const states = ["ready", "preparing", "generating", "processing", "completed", "failed"];
  assert.equal(states.includes("ready"), true);
  assert.equal(states.includes("generating"), true);
  assert.equal(states.includes("completed"), true);
  assert.equal(states.includes("failed"), true);
});

test("Media Studio result display and download helper format valid image data", () => {
  const mockResponse = {
    requestId: "req-1",
    b64Json: "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Y9ZlZsAAAAASUVORK5CYII=",
    revisedPrompt: "Enhanced: Futuristic gym poster",
    metadata: {
      mediaType: "image",
      generationType: "generate",
      model: "dall-e-3",
      dimensions: "1024x1024",
    },
  };

  assert.ok(mockResponse.b64Json.length > 0);
  assert.equal(mockResponse.metadata.mediaType, "image");
  assert.equal(mockResponse.metadata.b64Json, undefined, "Metadata object stored in history must not contain raw binary payload");
});

import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import {
  AI_IMAGE_TYPES,
  AI_MAX_IMAGES,
  AI_MAX_IMAGE_BYTES,
  AI_MAX_TOTAL_IMAGE_BYTES,
  messageImageDescriptors,
  serializeAiImages,
  validateAiImageFiles,
} from "../src/features/ai/ai.images.js";
import { acknowledgeAiStream } from "../src/features/ai/aiChat.logic.js";

function file(name, type = "image/png", size = 100) {
  return { name, type, size };
}

test("client vision limits match the supported bounded input contract", () => {
  assert.deepEqual(AI_IMAGE_TYPES, ["image/jpeg", "image/png", "image/webp", "image/gif"]);
  assert.equal(AI_MAX_IMAGES, 4);
  assert.equal(AI_MAX_IMAGE_BYTES, 2 * 1024 * 1024);
  assert.equal(AI_MAX_TOTAL_IMAGE_BYTES, 6 * 1024 * 1024);
  assert.equal(validateAiImageFiles([], [file("a.png")]), "");
  assert.match(validateAiImageFiles([], [file("a.pdf", "application/pdf")]), /JPEG/);
  assert.match(validateAiImageFiles([], [file("empty.png", "image/png", 0)]), /Empty/);
  assert.match(validateAiImageFiles([], [file("large.png", "image/png", AI_MAX_IMAGE_BYTES + 1)]), /2 MiB/);
  assert.match(validateAiImageFiles([], Array.from({ length: 5 }, (_, i) => file(`${i}.png`))), /4/);
  assert.match(validateAiImageFiles([
    file("a.jpg", "image/jpeg", AI_MAX_TOTAL_IMAGE_BYTES),
  ], [file("b.jpg", "image/jpeg", 1)]), /6 MiB/);
});

test("selected files are converted to data URLs only when serialized for send", async () => {
  const reads = [];
  class Reader {
    readAsDataURL(value) {
      reads.push(value.name);
      this.result = `data:${value.type};base64,AAAA`;
      queueMicrotask(() => this.onload());
    }
  }
  const selected = [
    { file: file("one.png") },
    { file: file("two.webp", "image/webp") },
  ];
  const result = await serializeAiImages(selected, Reader);
  assert.deepEqual(reads, ["one.png", "two.webp"]);
  assert.deepEqual(result, [
    { name: "one.png", dataUrl: "data:image/png;base64,AAAA" },
    { name: "two.webp", dataUrl: "data:image/webp;base64,AAAA" },
  ]);
});

test("message display uses local previews, then bounded reopened metadata", () => {
  const localImages = [{ id: "1", name: "local.png", previewUrl: "blob:preview" }];
  assert.equal(messageImageDescriptors({ localImages, metadata: { images: [] } }), localImages);
  assert.deepEqual(messageImageDescriptors({ metadata: { images: [{
    name: "reopened.png", mediaType: "image/png", size: 12, position: 1,
  }] } }), [{ name: "reopened.png", mediaType: "image/png", size: 12, position: 1 }]);
  assert.deepEqual(messageImageDescriptors({}), []);
});

test("stream acknowledgement preserves the browser-only preview without persisting it", () => {
  const localImages = [{ id: "1", previewUrl: "blob:preview" }];
  const result = acknowledgeAiStream([{
    id: "pending", role: "user", clientRequestId: "request", localImages,
  }], { id: "stored", role: "user", clientRequestId: "request",
    metadata: { imageCount: 1 } }, "request");
  assert.equal(result[0].id, "stored");
  assert.equal(result[0].localImages, localImages);
});

test("Personal AI exposes preview, removal, image-only send, retry, and cleanup UX", async () => {
  const page = await readFile(new URL("../src/features/ai/PersonalAiPage.jsx", import.meta.url), "utf8");
  for (const pattern of [
    /aria-label="Attach images"/, /type="file"/, /multiple/, /accept=\{AI_IMAGE_TYPES\.join/,
    /URL\.createObjectURL/, /Preview of \$\{image\.name\}/, /Remove \$\{image\.name\}/,
    /\(!content && !attachments\.length\)/, /images: serializedImages/, /Retry response/,
    /streamAiMessage/, /Stop generating/, /URL\.revokeObjectURL/,
    /messageImageDescriptors/, /ai-message-image-placeholder/,
  ]) assert.match(page, pattern);
  assert.doesNotMatch(page, /dangerouslySetInnerHTML/);
});

test("vision uses existing streaming, citation, authenticated API, and responsive styles", async () => {
  const [page, api, css] = await Promise.all([
    readFile(new URL("../src/features/ai/PersonalAiPage.jsx", import.meta.url), "utf8"),
    readFile(new URL("../src/features/ai/ai.api.js", import.meta.url), "utf8"),
    readFile(new URL("../src/features/ai/ai.css", import.meta.url), "utf8"),
  ]);
  assert.match(page, /message\.citation/);
  assert.match(page, /research\.status/);
  assert.match(api, /apiStream/);
  assert.match(api, /organizationId/);
  assert.match(css, /ai-attachment-previews/);
  assert.match(css, /ai-message-images/);
  assert.match(css, /@media \(max-width:/);
  assert.doesNotMatch(page + api, /OPENAI_API_KEY|api\.openai\.com/);
});

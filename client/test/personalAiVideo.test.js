import test from "node:test";
import assert from "node:assert/strict";
import { AI_CAPABILITIES } from "../src/features/ai/aiChat.logic.js";
import fs from "node:fs";

const pageSource = fs.readFileSync(new URL("../src/features/ai/PersonalAiPage.jsx", import.meta.url), "utf8");

test("video capability is disabled and the UI makes no unsupported live-video claim", () => {
  const video = AI_CAPABILITIES.find(({ key }) => key === "video");
  assert.ok(video);
  assert.equal(video.enabled, false);
  assert.doesNotMatch(pageSource, /> Video call</);
});

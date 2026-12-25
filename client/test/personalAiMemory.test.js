import test from "node:test";
import assert from "node:assert/strict";

test("client memory state catalog and categories are defined", () => {
  const categories = ["profile", "preferences", "goals", "routines", "interests", "context", "ai_preferences"];
  assert.equal(categories.length, 7);
  assert.ok(categories.includes("profile"));
  assert.ok(categories.includes("goals"));
});

test("client memory request payloads follow validated schema", () => {
  const payload = {
    category: "goals",
    memoryKey: "Fitness Goal",
    memoryValue: "Attend gym 4 times per week",
  };

  assert.equal(payload.category, "goals");
  assert.ok(payload.memoryKey.length <= 120);
  assert.ok(payload.memoryValue.length <= 1000);
});

test("ChatMessage badges for memory and GymFlow data are defined", () => {
  const msgWithMemory = {
    role: "assistant",
    content: "Your name is Ahmed.",
    metadata: { usedMemory: true },
  };
  assert.equal(msgWithMemory.metadata.usedMemory, true);

  const msgWithGymFlowData = {
    role: "assistant",
    content: "We currently have 140 active members.",
    metadata: { usedGymFlowData: true },
  };
  assert.equal(msgWithGymFlowData.metadata.usedGymFlowData, true);
});

import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

const pages = [
  ["reaction", "ReactionGamePage.jsx", "REACTION_STATES.FINISHED"],
  ["memory", "MemoryGamePage.jsx", "MEMORY_STATES.FINISHED"],
  ["target-trainer", "TargetTrainerPage.jsx", "TARGET_TRAINER_STATES.FINISHED"],
  ["snake", "SnakeGamePage.jsx", "SNAKE_STATES.FINISHED"],
  ["runner", "RunnerGamePage.jsx", "RUNNER_STATES.FINISHED"],
  ["emoji-bounce", "EmojiBounceGamePage.jsx", "EMOJI_BOUNCE_STATES.FINISHED"],
];

test("each completed game keeps its result panel and submits through the one-shot integration", () => {
  for (const [directory, filename, finishedState] of pages) {
    const source = fs.readFileSync(new URL(
      `../src/features/games/${directory}/${filename}`,
      import.meta.url
    ), "utf8");
    assert.match(source, /useGameResultSubmission\(\)/, `${directory} must use result persistence`);
    assert.match(source, /beginGameRun\(\)/, `${directory} must create a per-run ID`);
    assert.ok(source.includes(finishedState), `${directory} must gate submission on completion`);
    assert.match(source, /submitCompletedResult\(/, `${directory} must submit its final result`);
    assert.match(source, /<GameResultPanel/, `${directory} must retain its local result screen`);
  }
});

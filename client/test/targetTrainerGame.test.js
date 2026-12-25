import test from "node:test";
import assert from "node:assert/strict";
import {
  TARGET_TRAINER_DIFFICULTIES,
  TARGET_TRAINER_STATES,
  calculateTargetAccuracy,
  calculateTargetHitScore,
  calculateTargetStatistics,
  createInitialTargetState,
  generateTargetPosition,
  getTargetTrainerRating,
  handleTargetHit,
  handleTargetMiss,
  isTargetPositionValid,
  startTargetGame,
  updateTargetTime,
} from "../src/features/games/target-trainer/targetTrainer.logic.js";

test("difficulty configurations vary size, duration, pace, and scoring", () => {
  const { easy, normal, hard } = TARGET_TRAINER_DIFFICULTIES;
  assert.ok(easy.targetSize > normal.targetSize && normal.targetSize > hard.targetSize);
  assert.ok(easy.durationSeconds > normal.durationSeconds && normal.durationSeconds > hard.durationSeconds);
  assert.ok(easy.respawnDelayMs > normal.respawnDelayMs && normal.respawnDelayMs > hard.respawnDelayMs);
  assert.ok(easy.scoreMultiplier > 0);
  assert.ok(normal.scoreMultiplier > easy.scoreMultiplier);
  assert.ok(hard.scoreMultiplier > normal.scoreMultiplier);
});

test("initial state is idle and empty for the requested difficulty", () => {
  assert.deepEqual(createInitialTargetState("hard"), {
    status: TARGET_TRAINER_STATES.IDLE,
    difficulty: "hard",
    score: 0,
    hits: 0,
    misses: 0,
    reactionTimes: [],
    target: null,
    remainingMs: 20000,
  });
});

test("target generation is deterministic and remains within padded bounds", () => {
  const bounds = { width: 500, height: 360 };
  const config = TARGET_TRAINER_DIFFICULTIES.normal;
  const values = [0.25, 0.75];
  const position = generateTargetPosition(
    bounds,
    config.targetSize,
    config.edgePadding,
    () => values.shift()
  );
  assert.deepEqual(position, { x: 117, y: 214 });
  assert.equal(
    isTargetPositionValid(position, bounds, config.targetSize, config.edgePadding),
    true
  );
  assert.ok(position.x + config.targetSize <= bounds.width - config.edgePadding);
  assert.ok(position.y + config.targetSize <= bounds.height - config.edgePadding);
});

test("random boundaries and repeated positions remain valid", () => {
  const bounds = { width: 320, height: 280 };
  const config = TARGET_TRAINER_DIFFICULTIES.easy;
  const minimum = generateTargetPosition(bounds, config.targetSize, config.edgePadding, () => -10);
  const maximum = generateTargetPosition(bounds, config.targetSize, config.edgePadding, () => 10);
  const moved = generateTargetPosition(
    bounds,
    config.targetSize,
    config.edgePadding,
    () => 0,
    minimum
  );
  assert.equal(isTargetPositionValid(minimum, bounds, config.targetSize, config.edgePadding), true);
  assert.equal(isTargetPositionValid(maximum, bounds, config.targetSize, config.edgePadding), true);
  assert.notDeepEqual(moved, minimum);
});

test("invalid dimensions return no target and fail validation", () => {
  assert.equal(generateTargetPosition({ width: 20, height: 20 }, 48, 8, () => 0.5), null);
  assert.equal(generateTargetPosition({ width: Number.NaN, height: 300 }, 48), null);
  assert.equal(isTargetPositionValid({ x: 0, y: 0 }, { width: 20, height: 20 }, 48), false);
});

test("a hit records reaction time, increases score, and accepts a new target", () => {
  const target = { x: 20, y: 30 };
  const started = startTargetGame("normal", { x: 10, y: 10 });
  const hit = handleTargetHit(started, 275, target);
  assert.equal(hit.hits, 1);
  assert.equal(hit.misses, 0);
  assert.deepEqual(hit.reactionTimes, [275]);
  assert.ok(hit.score > 0);
  assert.equal(hit.target, target);
  assert.equal(hit.status, TARGET_TRAINER_STATES.PLAYING);
});

test("multiple hits update fastest, slowest, and average reaction", () => {
  let state = startTargetGame("normal");
  state = handleTargetHit(state, 400);
  state = handleTargetHit(state, 200);
  state = handleTargetHit(state, 300);
  const statistics = calculateTargetStatistics(state);
  assert.equal(statistics.fastestReaction, 200);
  assert.equal(statistics.slowestReaction, 400);
  assert.equal(statistics.averageReaction, 300);
  assert.equal(statistics.hits, 3);
});

test("a miss increments misses, keeps score valid, and leaves play active", () => {
  let state = startTargetGame("normal");
  state = handleTargetHit(state, 250);
  const missed = handleTargetMiss(state);
  assert.equal(missed.misses, 1);
  assert.ok(Number.isFinite(missed.score));
  assert.ok(missed.score >= 0);
  assert.ok(missed.score <= state.score);
  assert.equal(missed.status, TARGET_TRAINER_STATES.PLAYING);
});

test("accuracy safely handles zero, perfect, and mixed attempts", () => {
  assert.equal(calculateTargetAccuracy(0, 0), 0);
  assert.equal(calculateTargetAccuracy(5, 0), 100);
  assert.equal(calculateTargetAccuracy(5, 5), 50);
  assert.equal(calculateTargetAccuracy(-1, -1), 0);
});

test("reaction statistics safely handle zero attempts, one hit, and one miss", () => {
  const empty = calculateTargetStatistics(createInitialTargetState());
  assert.equal(empty.fastestReaction, null);
  assert.equal(empty.slowestReaction, null);
  assert.equal(empty.averageReaction, null);
  assert.equal(empty.accuracy, 0);

  const oneHit = calculateTargetStatistics(handleTargetHit(startTargetGame(), 180));
  assert.equal(oneHit.fastestReaction, 180);
  assert.equal(oneHit.slowestReaction, 180);
  assert.equal(oneHit.averageReaction, 180);
  assert.equal(oneHit.accuracy, 100);

  const oneMiss = calculateTargetStatistics(handleTargetMiss(startTargetGame()));
  assert.equal(oneMiss.averageReaction, null);
  assert.equal(oneMiss.accuracy, 0);
});

test("scoring is finite, non-negative, speed-sensitive, accuracy-sensitive, and difficulty-aware", () => {
  const easy = TARGET_TRAINER_DIFFICULTIES.easy;
  const hard = TARGET_TRAINER_DIFFICULTIES.hard;
  assert.ok(calculateTargetHitScore(200, 100, easy) > calculateTargetHitScore(600, 100, easy));
  assert.ok(calculateTargetHitScore(250, 100, easy) > calculateTargetHitScore(250, 50, easy));
  assert.ok(calculateTargetHitScore(250, 100, hard) > calculateTargetHitScore(250, 100, easy));
  assert.ok(Number.isFinite(calculateTargetHitScore(0, 100, hard)));
  assert.ok(calculateTargetHitScore(99999, 0, easy) >= 0);
  assert.equal(calculateTargetHitScore(Number.NaN, 100, easy), 0);
});

test("duration expiry finishes the game and blocks additional hits", () => {
  const playing = startTargetGame("hard", { x: 10, y: 10 });
  const almostFinished = updateTargetTime(playing, 19999);
  assert.equal(almostFinished.status, TARGET_TRAINER_STATES.PLAYING);
  assert.equal(almostFinished.remainingMs, 1);

  const finished = updateTargetTime(almostFinished, 20000);
  assert.equal(finished.status, TARGET_TRAINER_STATES.FINISHED);
  assert.equal(finished.remainingMs, 0);
  assert.equal(finished.target, null);
  assert.equal(handleTargetHit(finished, 100), finished);
});

test("rating returns representative performance levels", () => {
  assert.equal(getTargetTrainerRating({ hits: 0 }), "Keep Practicing");
  assert.equal(getTargetTrainerRating({ hits: 10, score: 8000, accuracy: 98, averageReaction: 250 }), "Target Master");
  assert.equal(getTargetTrainerRating({ hits: 10, score: 5000, accuracy: 90, averageReaction: 420 }), "Excellent");
  assert.equal(getTargetTrainerRating({ hits: 10, score: 3000, accuracy: 75, averageReaction: 600 }), "Great");
  assert.equal(getTargetTrainerRating({ hits: 5, score: 1000, accuracy: 50, averageReaction: 900 }), "Good");
  assert.equal(getTargetTrainerRating({ hits: 2, score: 200, accuracy: 30, averageReaction: 1200 }), "Keep Practicing");
});

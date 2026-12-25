import test from "node:test";
import assert from "node:assert/strict";
import {
  REACTION_DIFFICULTIES,
  calculateReactionStatistics,
  calculateRoundScore,
  generateRandomDelay,
  getDifficultyConfig,
  getPerformanceRating,
  getRoundProgress,
} from "../src/features/games/reaction/reaction.logic.js";

test("easy, normal, and hard have sensible five-round configurations", () => {
  for (const difficulty of ["easy", "normal", "hard"]) {
    const config = getDifficultyConfig(difficulty);
    assert.equal(config, REACTION_DIFFICULTIES[difficulty]);
    assert.equal(config.rounds, 5);
    assert.ok(config.minDelay > 0);
    assert.ok(config.maxDelay > config.minDelay);
    assert.ok(config.targetSize >= 44);
  }

  assert.ok(REACTION_DIFFICULTIES.easy.minDelay > REACTION_DIFFICULTIES.normal.minDelay);
  assert.ok(REACTION_DIFFICULTIES.easy.targetSize > REACTION_DIFFICULTIES.normal.targetSize);
  assert.ok(REACTION_DIFFICULTIES.normal.targetSize > REACTION_DIFFICULTIES.hard.targetSize);
  assert.ok(
    REACTION_DIFFICULTIES.hard.maxDelay - REACTION_DIFFICULTIES.hard.minDelay >
      REACTION_DIFFICULTIES.normal.maxDelay - REACTION_DIFFICULTIES.normal.minDelay
  );
});

test("random delay stays in range and supports deterministic randomness", () => {
  const config = getDifficultyConfig("normal");
  assert.equal(generateRandomDelay(config, () => 0), config.minDelay);
  assert.equal(generateRandomDelay(config, () => 0.5), 2000);
  assert.equal(generateRandomDelay(config, () => 1), config.maxDelay);

  for (let index = 0; index <= 10; index += 1) {
    const delay = generateRandomDelay(config, () => index / 10);
    assert.ok(delay >= config.minDelay && delay <= config.maxDelay);
  }
});

test("scoring rewards faster reactions and never becomes negative", () => {
  assert.ok(calculateRoundScore(200) > calculateRoundScore(400));
  assert.equal(calculateRoundScore(250, true), 0);
  assert.equal(calculateRoundScore(Number.NaN), 0);
  assert.ok(calculateRoundScore(5000) >= 0);
});

test("statistics handle no successful reactions and all false starts", () => {
  assert.deepEqual(calculateReactionStatistics([]), {
    reactionTimes: [],
    successfulReactions: 0,
    falseStarts: 0,
    fastestReaction: null,
    slowestReaction: null,
    averageReaction: null,
    totalScore: 0,
  });

  const allFalseStarts = calculateReactionStatistics([
    { falseStart: true, reactionTime: null, score: 0 },
    { falseStart: true, reactionTime: null, score: 0 },
  ]);
  assert.equal(allFalseStarts.successfulReactions, 0);
  assert.equal(allFalseStarts.falseStarts, 2);
  assert.equal(allFalseStarts.averageReaction, null);
  assert.equal(allFalseStarts.totalScore, 0);
});

test("statistics handle one successful reaction", () => {
  const score = calculateRoundScore(275);
  const stats = calculateReactionStatistics([
    { falseStart: false, reactionTime: 275, score },
  ]);
  assert.equal(stats.averageReaction, 275);
  assert.equal(stats.fastestReaction, 275);
  assert.equal(stats.slowestReaction, 275);
  assert.equal(stats.successfulReactions, 1);
  assert.equal(stats.falseStarts, 0);
  assert.equal(stats.totalScore, score);
});

test("statistics aggregate successful and false-start rounds", () => {
  const results = [210, 290, 340].map((reactionTime) => ({
    falseStart: false,
    reactionTime,
    score: calculateRoundScore(reactionTime),
  }));
  results.push({ falseStart: true, reactionTime: null, score: 0 });

  const stats = calculateReactionStatistics(results);
  assert.deepEqual(stats.reactionTimes, [210, 290, 340]);
  assert.equal(stats.averageReaction, 280);
  assert.equal(stats.fastestReaction, 210);
  assert.equal(stats.slowestReaction, 340);
  assert.equal(stats.successfulReactions, 3);
  assert.equal(stats.falseStarts, 1);
  assert.equal(
    stats.totalScore,
    results.reduce((total, result) => total + result.score, 0)
  );
});

test("statistics handle an all-successful session", () => {
  const results = [200, 220, 240, 260, 280].map((reactionTime) => ({
    falseStart: false,
    reactionTime,
    score: calculateRoundScore(reactionTime),
  }));
  const stats = calculateReactionStatistics(results);
  assert.equal(stats.successfulReactions, 5);
  assert.equal(stats.falseStarts, 0);
  assert.equal(stats.averageReaction, 240);
});

test("performance ratings include every boundary", () => {
  assert.equal(getPerformanceRating(null), "Keep Training");
  assert.equal(getPerformanceRating(220), "Lightning Fast");
  assert.equal(getPerformanceRating(221), "Very Fast");
  assert.equal(getPerformanceRating(280), "Very Fast");
  assert.equal(getPerformanceRating(281), "Fast");
  assert.equal(getPerformanceRating(350), "Fast");
  assert.equal(getPerformanceRating(351), "Average");
  assert.equal(getPerformanceRating(450), "Average");
  assert.equal(getPerformanceRating(451), "Keep Training");
});

test("round progression advances once and stops at the final round", () => {
  assert.deepEqual(getRoundProgress(1, 5), { round: 2, finished: false });
  assert.deepEqual(getRoundProgress(5, 5), { round: 5, finished: true });
  assert.deepEqual(getRoundProgress(6, 5), { round: 5, finished: true });
});

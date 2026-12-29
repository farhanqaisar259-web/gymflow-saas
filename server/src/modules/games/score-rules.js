const SUPPORTED_GAMES = Object.freeze([
  "reaction", "memory", "target-trainer", "snake", "runner", "emoji-bounce",
  "powerlifter", "boxing", "hoop", "quiz", "sky-strike",
]);
const SUPPORTED_DIFFICULTIES = Object.freeze(["easy", "normal", "hard"]);
const LEADERBOARD_PERIODS = Object.freeze(["overall", "today", "week", "month"]);
const MAX_SCORE = 10000000;
const MAX_DURATION_MS = 86400000;
const MAX_METRICS_BYTES = 4096;

const METRIC_RULES = Object.freeze({
  reaction: Object.freeze({
    successfulReactions: Object.freeze({ type: "integer", min: 0, max: 5 }),
    falseStarts: Object.freeze({ type: "integer", min: 0, max: 5 }),
    fastestMs: Object.freeze({ type: "integer", min: 0, max: 60000, nullable: true }),
    slowestMs: Object.freeze({ type: "integer", min: 0, max: 60000, nullable: true }),
    averageMs: Object.freeze({ type: "integer", min: 0, max: 60000, nullable: true }),
  }),
  memory: Object.freeze({
    moves: Object.freeze({ type: "integer", min: 1, max: 100000 }),
    pairs: Object.freeze({ type: "integer", allowed: Object.freeze([4, 6, 8]) }),
    matchedPairs: Object.freeze({ type: "integer", min: 0, max: 8 }),
  }),
  "target-trainer": Object.freeze({
    hits: Object.freeze({ type: "integer", min: 0, max: 100000 }),
    misses: Object.freeze({ type: "integer", min: 0, max: 100000 }),
    accuracy: Object.freeze({ type: "number", min: 0, max: 100 }),
    fastestMs: Object.freeze({ type: "integer", min: 0, max: 60000, nullable: true }),
    slowestMs: Object.freeze({ type: "integer", min: 0, max: 60000, nullable: true }),
    averageMs: Object.freeze({ type: "integer", min: 0, max: 60000, nullable: true }),
  }),
  snake: Object.freeze({
    length: Object.freeze({ type: "integer", min: 3, max: 400 }),
    itemsCollected: Object.freeze({ type: "integer", min: 0, max: 397 }),
    gameOverReason: Object.freeze({
      type: "string",
      allowed: Object.freeze(["Wall collision", "Self collision", "Board cleared"]),
    }),
  }),
  runner: Object.freeze({
    distance: Object.freeze({ type: "integer", min: 0, max: 10000000 }),
    obstaclesPassed: Object.freeze({ type: "integer", min: 0, max: 100000 }),
    maxSpeed: Object.freeze({ type: "integer", min: 0, max: 2000 }),
  }),
  "emoji-bounce": Object.freeze({
    height: Object.freeze({ type: "integer", min: 0, max: 1000000 }),
    platformsLanded: Object.freeze({ type: "integer", min: 0, max: 100000 }),
    boostLandings: Object.freeze({ type: "integer", min: 0, max: 100000 }),
  }),
  powerlifter: Object.freeze({
    maxWeightKg: Object.freeze({ type: "integer", min: 0, max: 500 }),
    liftsCompleted: Object.freeze({ type: "integer", min: 0, max: 100 }),
    perfectLifts: Object.freeze({ type: "integer", min: 0, max: 100 }),
  }),
  boxing: Object.freeze({
    punchesLanded: Object.freeze({ type: "integer", min: 0, max: 5000 }),
    maxCombo: Object.freeze({ type: "integer", min: 0, max: 500 }),
    accuracy: Object.freeze({ type: "number", min: 0, max: 100 }),
  }),
  hoop: Object.freeze({
    basketsMade: Object.freeze({ type: "integer", min: 0, max: 1000 }),
    swishes: Object.freeze({ type: "integer", min: 0, max: 1000 }),
    bestStreak: Object.freeze({ type: "integer", min: 0, max: 1000 }),
  }),
  quiz: Object.freeze({
    correctAnswers: Object.freeze({ type: "integer", min: 0, max: 50 }),
    totalQuestions: Object.freeze({ type: "integer", min: 1, max: 50 }),
    bestStreak: Object.freeze({ type: "integer", min: 0, max: 50 }),
  }),
  "sky-strike": Object.freeze({
    missionsCleared: Object.freeze({ type: "integer", min: 0, max: 10 }),
    basesDestroyed: Object.freeze({ type: "integer", min: 0, max: 100 }),
    subsSunk: Object.freeze({ type: "integer", min: 0, max: 100 }),
  }),
});

module.exports = {
  SUPPORTED_GAMES,
  SUPPORTED_DIFFICULTIES,
  LEADERBOARD_PERIODS,
  MAX_SCORE,
  MAX_DURATION_MS,
  MAX_METRICS_BYTES,
  METRIC_RULES,
};

const { ValidationError } = require("../../shared/errors");
const { positiveInteger, validUuid } = require("../../shared/validation");
const {
  LEADERBOARD_PERIODS,
  MAX_DURATION_MS,
  MAX_METRICS_BYTES,
  MAX_SCORE,
  METRIC_RULES,
  SUPPORTED_DIFFICULTIES,
  SUPPORTED_GAMES,
} = require("./score-rules");

const games = new Set(SUPPORTED_GAMES);
const difficulties = new Set(SUPPORTED_DIFFICULTIES);
const periods = new Set(LEADERBOARD_PERIODS);

function boundedInteger(value, minimum, maximum) {
  return Number.isSafeInteger(value) && value >= minimum && value <= maximum;
}

function validateMetricValue(key, value, rule, fields) {
  if (value === null && rule.nullable) return;
  if (rule.type === "integer" && !Number.isSafeInteger(value)) {
    fields.metrics = [`Metric ${key} must be an integer.`];
    return;
  }
  if (rule.type === "number" && !Number.isFinite(value)) {
    fields.metrics = [`Metric ${key} must be a finite number.`];
    return;
  }
  if (rule.type === "string" && typeof value !== "string") {
    fields.metrics = [`Metric ${key} must be a string.`];
    return;
  }
  if (rule.allowed && !rule.allowed.includes(value)) {
    fields.metrics = [`Metric ${key} has an unsupported value.`];
    return;
  }
  if (typeof value === "number" && (value < rule.min || value > rule.max)) {
    fields.metrics = [`Metric ${key} is outside its allowed range.`];
  }
}

function validateMetrics(game, metrics, fields) {
  if (!metrics || typeof metrics !== "object" || Array.isArray(metrics)) {
    fields.metrics = ["Metrics must be an object."];
    return {};
  }
  let serialized;
  try {
    serialized = JSON.stringify(metrics);
  } catch {
    fields.metrics = ["Metrics must be valid JSON."];
    return {};
  }
  if (Buffer.byteLength(serialized, "utf8") > MAX_METRICS_BYTES) {
    fields.metrics = [`Metrics must be ${MAX_METRICS_BYTES.toLocaleString()} bytes or fewer.`];
    return {};
  }

  const rules = METRIC_RULES[game];
  const keys = Object.keys(metrics);
  const expectedKeys = Object.keys(rules);
  if (keys.some((key) => !Object.hasOwn(rules, key))) {
    fields.metrics = ["Metrics contain unsupported fields."];
    return {};
  }
  for (const key of expectedKeys) {
    if (!Object.hasOwn(metrics, key)) {
      fields.metrics = [`Metric ${key} is required.`];
      break;
    }
    validateMetricValue(key, metrics[key], rules[key], fields);
    if (fields.metrics) break;
  }

  if (!fields.metrics && game === "reaction" &&
    metrics.successfulReactions + metrics.falseStarts !== 5) {
    fields.metrics = ["Reaction results must account for all five rounds."];
  }
  if (!fields.metrics && game === "memory" && metrics.matchedPairs !== metrics.pairs) {
    fields.metrics = ["A completed memory result must match every pair."];
  }
  if (!fields.metrics && game === "snake" && metrics.length !== metrics.itemsCollected + 3) {
    fields.metrics = ["Snake length must match the number of collected items."];
  }
  if (!fields.metrics && game === "emoji-bounce" &&
    metrics.boostLandings > metrics.platformsLanded) {
    fields.metrics = ["Boost landings cannot exceed total platform landings."];
  }

  return metrics;
}

function validateCreate(req) {
  const body = req.body;
  const fields = {};
  const allowedKeys = new Set(["runId", "game", "difficulty", "score", "durationMs", "metrics"]);
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    throw new ValidationError({ body: ["A JSON result object is required."] });
  }
  if (Object.keys(body).some((key) => !allowedKeys.has(key))) {
    fields.body = ["The result contains unsupported fields."];
  }
  if (!validUuid(body.runId)) fields.runId = ["Run ID must be a valid UUID."];
  if (!games.has(body.game)) fields.game = ["Select a supported game."];
  if (!difficulties.has(body.difficulty)) {
    fields.difficulty = ["Select a supported difficulty."];
  }
  if (!boundedInteger(body.score, 0, MAX_SCORE)) {
    fields.score = [`Score must be an integer between 0 and ${MAX_SCORE.toLocaleString()}.`];
  }
  if (!boundedInteger(body.durationMs, 0, MAX_DURATION_MS)) {
    fields.durationMs = [
      `Duration must be an integer between 0 and ${MAX_DURATION_MS.toLocaleString()} milliseconds.`,
    ];
  }
  const metrics = games.has(body.game) ? validateMetrics(body.game, body.metrics, fields) : {};
  if (Object.keys(fields).length) throw new ValidationError(fields);
  return {
    body: {
      runId: body.runId,
      game: body.game,
      difficulty: body.difficulty,
      score: body.score,
      durationMs: body.durationMs,
      metrics,
    },
  };
}

function validateLeaderboard(req) {
  const fields = {};
  const game = typeof req.query.game === "string" ? req.query.game : "";
  const difficulty = typeof req.query.difficulty === "string" ? req.query.difficulty : "";
  const period = typeof req.query.period === "string" ? req.query.period : "overall";
  const page = positiveInteger(req.query.page ?? 1, 1000000);
  const pageSize = positiveInteger(req.query.pageSize ?? 10, 50);

  if (game && !games.has(game)) fields.game = ["Select a supported game."];
  if (difficulty && !difficulties.has(difficulty)) {
    fields.difficulty = ["Select a supported difficulty."];
  }
  if (!periods.has(period)) fields.period = ["Select a supported period."];
  if (!page) fields.page = ["Page must be between 1 and 1,000,000."];
  if (!pageSize) fields.pageSize = ["Page size must be between 1 and 50."];
  if (Object.keys(fields).length) throw new ValidationError(fields);
  return { query: { game, difficulty, period, page, pageSize } };
}

module.exports = { validateCreate, validateLeaderboard, validateMetrics };

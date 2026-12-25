const test = require("node:test");
const assert = require("node:assert/strict");
const { randomUUID } = require("node:crypto");
const validation = require("../src/modules/games/game-results.validation");
const repository = require("../src/modules/games/game-results.repository");
const migration = require("../migrations/005_game_results");
const runnerMigration = require("../migrations/006_gym_runner");
const emojiBounceMigration = require("../migrations/007_emoji_bounce");

function validResult(game = "reaction") {
  const metrics = {
    reaction: {
      successfulReactions: 4,
      falseStarts: 1,
      fastestMs: 210,
      slowestMs: 410,
      averageMs: 295,
    },
    memory: { moves: 12, pairs: 6, matchedPairs: 6 },
    "target-trainer": {
      hits: 20,
      misses: 3,
      accuracy: 86.96,
      fastestMs: 190,
      slowestMs: 800,
      averageMs: 360,
    },
    snake: { length: 8, itemsCollected: 5, gameOverReason: "Wall collision" },
    runner: { distance: 420, obstaclesPassed: 9, maxSpeed: 455 },
    "emoji-bounce": { height: 64, platformsLanded: 11, boostLandings: 2 },
  }[game];
  return {
    runId: randomUUID(),
    game,
    difficulty: "normal",
    score: 3200,
    durationMs: 30000,
    metrics,
  };
}

test("result validation accepts controlled metrics for every supported game", () => {
  for (const game of [
    "reaction", "memory", "target-trainer", "snake", "runner", "emoji-bounce",
  ]) {
    const body = validResult(game);
    assert.deepEqual(validation.validateCreate({ body }).body, body);
  }
});

test("result validation rejects unsupported games and difficulties", () => {
  assert.throws(() => validation.validateCreate({ body: {
    ...validResult(), game: "unknown",
  } }), { code: "VALIDATION_ERROR" });
  assert.throws(() => validation.validateCreate({ body: {
    ...validResult(), difficulty: "impossible",
  } }), { code: "VALIDATION_ERROR" });
});

test("result validation rejects unsafe score and duration values", () => {
  for (const score of [-1, Number.NaN, Number.POSITIVE_INFINITY, 10000001, 1.5]) {
    assert.throws(() => validation.validateCreate({ body: {
      ...validResult(), score,
    } }), { code: "VALIDATION_ERROR" });
  }
  for (const durationMs of [-1, Number.NaN, Number.POSITIVE_INFINITY, 86400001, 1.5]) {
    assert.throws(() => validation.validateCreate({ body: {
      ...validResult(), durationMs,
    } }), { code: "VALIDATION_ERROR" });
  }
});

test("result validation rejects malformed, unknown, inconsistent, and oversized metrics", () => {
  for (const metrics of [null, [], "bad", { unknown: 1 }]) {
    assert.throws(() => validation.validateCreate({ body: {
      ...validResult(), metrics,
    } }), { code: "VALIDATION_ERROR" });
  }
  assert.throws(() => validation.validateCreate({ body: {
    ...validResult(), metrics: { ...validResult().metrics, extra: "x".repeat(5000) },
  } }), { code: "VALIDATION_ERROR" });
  assert.throws(() => validation.validateCreate({ body: {
    ...validResult("memory"), metrics: { moves: 10, pairs: 6, matchedPairs: 5 },
  } }), { code: "VALIDATION_ERROR" });
  assert.throws(() => validation.validateCreate({ body: {
    ...validResult("snake"), metrics: {
      length: 9, itemsCollected: 5, gameOverReason: "Wall collision",
    },
  } }), { code: "VALIDATION_ERROR" });
  assert.throws(() => validation.validateCreate({ body: {
    ...validResult("emoji-bounce"), metrics: {
      height: 30, platformsLanded: 2, boostLandings: 3,
    },
  } }), { code: "VALIDATION_ERROR" });
});

test("leaderboard validation supports filters and bounded pagination", () => {
  assert.deepEqual(validation.validateLeaderboard({ query: {
    game: "memory", difficulty: "hard", period: "week", page: "2", pageSize: "25",
  } }).query, {
    game: "memory", difficulty: "hard", period: "week", page: 2, pageSize: 25,
  });
  for (const query of [
    { game: "bad" },
    { difficulty: "bad" },
    { period: "year" },
    { page: "0" },
    { pageSize: "51" },
  ]) assert.throws(() => validation.validateLeaderboard({ query }), { code: "VALIDATION_ERROR" });
});

test("leaderboard repository scopes every query and uses deterministic rank ordering", async () => {
  const calls = [];
  const db = { query: async (sql, parameters) => {
    calls.push({ sql, parameters });
    if (sql.includes("WITH filtered_results")) return { rows: [] };
    return { rows: [{ total: 0 }] };
  } };
  const organizationId = randomUUID();
  const result = await repository.leaderboard({
    organizationId,
    query: { game: "snake", difficulty: "hard", period: "month", page: 2, pageSize: 10 },
  }, db);
  assert.deepEqual(result, { items: [], total: 0 });
  assert.equal(calls.length, 2);
  assert.ok(calls.every((call) => call.parameters[0] === organizationId));
  assert.match(calls[0].sql, /PARTITION BY game_results\.user_id/);
  assert.match(calls[0].sql, /score DESC, game_results\.duration_ms ASC/);
  assert.match(calls[0].sql, /completed_at ASC/);
  assert.match(calls[0].sql, /LIMIT \? OFFSET \?/);
  assert.deepEqual(calls[0].parameters.slice(-2), [10, 10]);
});

test("game-results migration creates bounded JSON-backed tenant data and rolls back", async () => {
  const statements = [];
  const client = { query: async (sql) => statements.push(sql) };
  await migration.up(client);
  await migration.down(client);
  assert.match(statements[0], /CREATE TABLE IF NOT EXISTS game_results/);
  assert.match(statements[0], /metrics_json JSON NOT NULL/);
  assert.match(statements[0], /FOREIGN KEY \(organization_id\)/);
  assert.match(statements[0], /FOREIGN KEY \(user_id\)/);
  assert.match(statements[0], /UNIQUE \(organization_id, user_id, client_run_id\)/);
  assert.equal(statements[1], "DROP TABLE IF EXISTS game_results");
});

test("runner migration extends the game constraint without rewriting prior migrations", async () => {
  const statements = [];
  const client = { query: async (sql, parameters = []) => {
    statements.push({ sql, parameters });
    if (sql.includes("SELECT VERSION")) return { rows: [{ version: "8.0.40" }] };
    if (sql.includes("COUNT(*)")) return { rows: [{ total: 0 }] };
    return { rows: [] };
  } };
  await runnerMigration.up(client);
  await runnerMigration.down(client);
  assert.match(statements[1].sql, /DROP CHECK game_results_game_chk/);
  assert.match(statements[1].sql, /'runner'/);
  assert.match(statements.at(-1).sql, /'snake'\)/);
  assert.doesNotMatch(statements.at(-1).sql, /'runner'/);
});

test("Emoji Bounce migration extends the game constraint and protects stored results", async () => {
  const statements = [];
  let storedResults = 0;
  const client = { query: async (sql, parameters = []) => {
    statements.push({ sql, parameters });
    if (sql.includes("SELECT VERSION")) return { rows: [{ version: "10.4.32-MariaDB" }] };
    if (sql.includes("COUNT(*)")) return { rows: [{ total: storedResults }] };
    return { rows: [] };
  } };
  await emojiBounceMigration.up(client);
  assert.match(statements[1].sql, /DROP CONSTRAINT game_results_game_chk/);
  assert.match(statements[1].sql, /'emoji-bounce'/);
  storedResults = 1;
  await assert.rejects(() => emojiBounceMigration.down(client), /while emoji-bounce results exist/);
  storedResults = 0;
  await emojiBounceMigration.down(client);
  assert.match(statements.at(-1).sql, /'runner'\)/);
  assert.doesNotMatch(statements.at(-1).sql, /'emoji-bounce'/);
});

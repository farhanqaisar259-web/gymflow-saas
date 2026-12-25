const pool = require("../../db/pool");

function metrics(value) {
  if (value && typeof value === "object") return value;
  try {
    return JSON.parse(value || "{}");
  } catch {
    return {};
  }
}

function resultRow(row) {
  if (!row) return null;
  return {
    id: row.id,
    game: row.game,
    difficulty: row.difficulty,
    score: Number(row.score),
    durationMs: Number(row.durationMs),
    metrics: metrics(row.metrics),
    completedAt: row.completedAt,
  };
}

async function findById(organizationId, id, db = pool) {
  const result = await db.query(`SELECT id, game_key AS game, difficulty, score,
      duration_ms AS durationMs, metrics_json AS metrics, completed_at AS completedAt
    FROM game_results WHERE organization_id = ? AND id = ?`, [organizationId, id]);
  return resultRow(result.rows[0]);
}

async function findByRun(organizationId, userId, runId, db = pool) {
  const result = await db.query(`SELECT id, game_key AS game, difficulty, score,
      duration_ms AS durationMs, metrics_json AS metrics, completed_at AS completedAt
    FROM game_results
    WHERE organization_id = ? AND user_id = ? AND client_run_id = ?`,
  [organizationId, userId, runId]);
  return resultRow(result.rows[0]);
}

async function create({ organizationId, userId, result }, db = pool) {
  const insertRes = await db.query(`INSERT INTO game_results
      (organization_id, user_id, client_run_id, game_key, difficulty, score,
       duration_ms, metrics_json)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)`, [
    organizationId,
    userId,
    result.runId,
    result.game,
    result.difficulty,
    result.score,
    result.durationMs,
    JSON.stringify(result.metrics),
  ]);
  return findById(organizationId, insertRes.insertId, db);
}

function leaderboardFilters(query) {
  const clauses = ["game_results.organization_id = ?"];
  const values = [];
  if (query.game) {
    clauses.push("game_results.game_key = ?");
    values.push(query.game);
  }
  if (query.difficulty) {
    clauses.push("game_results.difficulty = ?");
    values.push(query.difficulty);
  }
  if (query.period === "today") clauses.push("game_results.completed_at >= UTC_DATE()");
  if (query.period === "week") {
    clauses.push(`game_results.completed_at >=
      DATE_SUB(UTC_DATE(), INTERVAL WEEKDAY(UTC_DATE()) DAY)`);
  }
  if (query.period === "month") {
    clauses.push("game_results.completed_at >= DATE_FORMAT(UTC_DATE(), '%Y-%m-01')");
  }
  return { where: clauses.join(" AND "), values };
}

async function leaderboard({ organizationId, query }, db = pool) {
  const filters = leaderboardFilters(query);
  const values = [organizationId, ...filters.values];
  const offset = (query.page - 1) * query.pageSize;
  const ranked = await db.query(`WITH filtered_results AS (
      SELECT game_results.id, game_results.organization_id, game_results.user_id,
        game_results.game_key, game_results.difficulty, game_results.score,
        game_results.duration_ms, game_results.completed_at,
        COALESCE(organization_memberships.display_name_override, users.display_name) AS player_name,
        ROW_NUMBER() OVER (
          PARTITION BY game_results.user_id
          ORDER BY game_results.score DESC, game_results.duration_ms ASC,
            game_results.completed_at ASC, game_results.id ASC
        ) AS user_result_number
      FROM game_results
      JOIN users ON users.id = game_results.user_id
      JOIN organization_memberships
        ON organization_memberships.organization_id = game_results.organization_id
       AND organization_memberships.user_id = game_results.user_id
      WHERE ${filters.where}
    ), ranked_results AS (
      SELECT id, user_id, player_name, game_key, difficulty, score, duration_ms, completed_at,
        ROW_NUMBER() OVER (
          ORDER BY score DESC, duration_ms ASC, completed_at ASC, id ASC
        ) AS rank_position
      FROM filtered_results WHERE user_result_number = 1
    )
    SELECT rank_position AS rankPosition, player_name AS player, score,
      game_key AS game, difficulty, duration_ms AS durationMs, completed_at AS completedAt
    FROM ranked_results ORDER BY rank_position ASC LIMIT ? OFFSET ?`,
  [...values, query.pageSize, offset]);
  const count = await db.query(`SELECT COUNT(DISTINCT game_results.user_id) AS total
    FROM game_results WHERE ${filters.where}`, values);

  return {
    items: ranked.rows.map((row) => ({
      rank: Number(row.rankPosition),
      player: row.player,
      score: Number(row.score),
      game: row.game,
      difficulty: row.difficulty,
      durationMs: Number(row.durationMs),
      completedAt: row.completedAt,
    })),
    total: Number(count.rows[0]?.total || 0),
  };
}

module.exports = { create, findById, findByRun, leaderboard, leaderboardFilters };

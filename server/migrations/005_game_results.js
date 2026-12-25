const statement = `CREATE TABLE IF NOT EXISTS game_results (
  id CHAR(36) CHARACTER SET ascii PRIMARY KEY,
  organization_id CHAR(36) CHARACTER SET ascii NOT NULL,
  user_id CHAR(36) CHARACTER SET ascii NOT NULL,
  client_run_id CHAR(36) CHARACTER SET ascii NOT NULL,
  game_key VARCHAR(32) CHARACTER SET ascii NOT NULL,
  difficulty VARCHAR(16) CHARACTER SET ascii NOT NULL,
  score INT UNSIGNED NOT NULL,
  duration_ms INT UNSIGNED NOT NULL,
  metrics_json JSON NOT NULL,
  completed_at TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  created_at TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  CONSTRAINT game_results_org_user_run_uq UNIQUE (organization_id, user_id, client_run_id),
  CONSTRAINT game_results_org_fk FOREIGN KEY (organization_id) REFERENCES organizations(id) ON DELETE RESTRICT,
  CONSTRAINT game_results_user_fk FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE RESTRICT,
  CONSTRAINT game_results_game_chk CHECK (game_key IN ('reaction','memory','target-trainer','snake')),
  CONSTRAINT game_results_difficulty_chk CHECK (difficulty IN ('easy','normal','hard')),
  CONSTRAINT game_results_score_chk CHECK (score <= 10000000),
  CONSTRAINT game_results_duration_chk CHECK (duration_ms <= 86400000),
  INDEX game_results_leaderboard_idx (organization_id, game_key, difficulty, score DESC, duration_ms, completed_at),
  INDEX game_results_org_completed_idx (organization_id, completed_at),
  INDEX game_results_org_user_game_idx (organization_id, user_id, game_key, difficulty)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`;

async function up(client) {
  await client.query(statement);
}

async function down(client) {
  await client.query("DROP TABLE IF EXISTS game_results");
}

module.exports = { up, down, statement };

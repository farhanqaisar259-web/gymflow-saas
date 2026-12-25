const memoriesStatement = `CREATE TABLE IF NOT EXISTS ai_memories (
  id CHAR(36) CHARACTER SET ascii PRIMARY KEY,
  organization_id CHAR(36) CHARACTER SET ascii NOT NULL,
  user_id CHAR(36) CHARACTER SET ascii NOT NULL,
  category VARCHAR(32) CHARACTER SET ascii NOT NULL,
  memory_key VARCHAR(120) NOT NULL,
  memory_value TEXT NOT NULL,
  source VARCHAR(32) CHARACTER SET ascii NOT NULL DEFAULT 'user_explicit',
  importance TINYINT UNSIGNED NOT NULL DEFAULT 1,
  created_at TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  updated_at TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  deleted_at TIMESTAMP(3) NULL,
  CONSTRAINT ai_memories_org_id_uq UNIQUE (organization_id, id),
  CONSTRAINT ai_memories_org_fk FOREIGN KEY (organization_id) REFERENCES organizations(id) ON DELETE RESTRICT,
  CONSTRAINT ai_memories_user_fk FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE RESTRICT,
  CONSTRAINT ai_memories_cat_chk CHECK (category IN ('profile','preferences','goals','routines','interests','context','ai_preferences')),
  CONSTRAINT ai_memories_source_chk CHECK (source IN ('user_explicit','auto_extracted')),
  INDEX ai_memories_org_user_cat_idx (organization_id, user_id, category, deleted_at),
  INDEX ai_memories_org_user_updated_idx (organization_id, user_id, deleted_at, updated_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`;

async function up(client) {
  await client.query(memoriesStatement);
}

async function down(client) {
  await client.query("DROP TABLE IF EXISTS ai_memories");
}

module.exports = { up, down, memoriesStatement };

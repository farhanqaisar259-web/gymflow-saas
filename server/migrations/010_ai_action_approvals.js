const statement = `CREATE TABLE IF NOT EXISTS ai_action_approvals (
  id CHAR(36) CHARACTER SET ascii PRIMARY KEY,
  organization_id CHAR(36) CHARACTER SET ascii NOT NULL,
  user_id CHAR(36) CHARACTER SET ascii NOT NULL,
  conversation_id CHAR(36) CHARACTER SET ascii NOT NULL,
  user_message_id CHAR(36) CHARACTER SET ascii NOT NULL,
  action_key VARCHAR(40) CHARACTER SET ascii NOT NULL,
  arguments_json JSON NOT NULL,
  arguments_hash CHAR(64) CHARACTER SET ascii NOT NULL,
  approval_token_hash CHAR(64) CHARACTER SET ascii NOT NULL,
  status VARCHAR(16) CHARACTER SET ascii NOT NULL DEFAULT 'pending',
  expires_at TIMESTAMP(3) NOT NULL,
  confirmed_at TIMESTAMP(3) NULL,
  completed_at TIMESTAMP(3) NULL,
  result_json JSON NULL,
  error_code VARCHAR(64) CHARACTER SET ascii NULL,
  created_at TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  CONSTRAINT ai_action_approvals_org_id_uq UNIQUE (organization_id, id),
  CONSTRAINT ai_action_approvals_proposal_uq UNIQUE (organization_id, user_message_id, action_key, arguments_hash),
  CONSTRAINT ai_action_approvals_org_fk FOREIGN KEY (organization_id) REFERENCES organizations(id) ON DELETE RESTRICT,
  CONSTRAINT ai_action_approvals_user_fk FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE RESTRICT,
  CONSTRAINT ai_action_approvals_conversation_fk FOREIGN KEY (organization_id, conversation_id) REFERENCES ai_conversations(organization_id, id) ON DELETE CASCADE,
  CONSTRAINT ai_action_approvals_message_fk FOREIGN KEY (organization_id, user_message_id) REFERENCES ai_messages(organization_id, id) ON DELETE CASCADE,
  CONSTRAINT ai_action_approvals_action_chk CHECK (action_key IN ('create_member','update_member','check_in','assign_subscription','renew_subscription')),
  CONSTRAINT ai_action_approvals_status_chk CHECK (status IN ('pending','executing','completed','expired','rejected','failed')),
  INDEX ai_action_approvals_owner_status_idx (organization_id, user_id, status, expires_at),
  INDEX ai_action_approvals_conversation_idx (organization_id, conversation_id, user_message_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`;

async function up(client) {
  await client.query(statement);
}

async function down(client) {
  await client.query("DROP TABLE IF EXISTS ai_action_approvals");
}

module.exports = { up, down, statement };
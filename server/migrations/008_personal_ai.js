const conversationsStatement = `CREATE TABLE IF NOT EXISTS ai_conversations (
  id CHAR(36) CHARACTER SET ascii PRIMARY KEY,
  organization_id CHAR(36) CHARACTER SET ascii NOT NULL,
  user_id CHAR(36) CHARACTER SET ascii NOT NULL,
  title VARCHAR(160) NOT NULL,
  mode VARCHAR(24) CHARACTER SET ascii NOT NULL DEFAULT 'chat',
  created_at TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  updated_at TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  deleted_at TIMESTAMP(3) NULL,
  CONSTRAINT ai_conversations_org_id_uq UNIQUE (organization_id, id),
  CONSTRAINT ai_conversations_org_fk FOREIGN KEY (organization_id) REFERENCES organizations(id) ON DELETE RESTRICT,
  CONSTRAINT ai_conversations_user_fk FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE RESTRICT,
  CONSTRAINT ai_conversations_mode_chk CHECK (mode IN ('chat')),
  INDEX ai_conversations_org_user_updated_idx (organization_id, user_id, deleted_at, updated_at),
  INDEX ai_conversations_org_user_created_idx (organization_id, user_id, created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`;

const messagesStatement = `CREATE TABLE IF NOT EXISTS ai_messages (
  id CHAR(36) CHARACTER SET ascii PRIMARY KEY,
  organization_id CHAR(36) CHARACTER SET ascii NOT NULL,
  conversation_id CHAR(36) CHARACTER SET ascii NOT NULL,
  user_id CHAR(36) CHARACTER SET ascii NULL,
  role VARCHAR(16) CHARACTER SET ascii NOT NULL,
  content TEXT NOT NULL,
  client_request_id CHAR(36) CHARACTER SET ascii NULL,
  reply_to_message_id CHAR(36) CHARACTER SET ascii NULL,
  provider_response_id VARCHAR(128) CHARACTER SET ascii NULL,
  metadata_json JSON NULL,
  created_at TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  CONSTRAINT ai_messages_org_id_uq UNIQUE (organization_id, id),
  CONSTRAINT ai_messages_org_user_request_uq UNIQUE (organization_id, user_id, client_request_id),
  CONSTRAINT ai_messages_reply_uq UNIQUE (reply_to_message_id),
  CONSTRAINT ai_messages_conversation_fk FOREIGN KEY (organization_id, conversation_id) REFERENCES ai_conversations(organization_id, id) ON DELETE CASCADE,
  CONSTRAINT ai_messages_user_fk FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE RESTRICT,
  CONSTRAINT ai_messages_reply_fk FOREIGN KEY (organization_id, reply_to_message_id) REFERENCES ai_messages(organization_id, id) ON DELETE CASCADE,
  CONSTRAINT ai_messages_role_chk CHECK (role IN ('user','assistant')),
  CONSTRAINT ai_messages_shape_chk CHECK ((role = 'user' AND user_id IS NOT NULL AND client_request_id IS NOT NULL AND reply_to_message_id IS NULL) OR (role = 'assistant' AND user_id IS NULL AND client_request_id IS NULL AND reply_to_message_id IS NOT NULL)),
  INDEX ai_messages_org_user_created_idx (organization_id, user_id, created_at),
  INDEX ai_messages_org_conversation_created_idx (organization_id, conversation_id, created_at),
  INDEX ai_messages_conversation_created_idx (conversation_id, created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`;

async function up(client) {
  await client.query(conversationsStatement);
  await client.query(messagesStatement);
}

async function down(client) {
  try {
    await client.query("ALTER TABLE ai_messages DROP FOREIGN KEY ai_messages_reply_fk");
  } catch {}
  await client.query("DROP TABLE IF EXISTS ai_messages");
  await client.query("DROP TABLE IF EXISTS ai_conversations");
}

module.exports = { up, down, conversationsStatement, messagesStatement };

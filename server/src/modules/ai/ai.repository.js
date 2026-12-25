const pool = require("../../db/pool");

function jsonValue(value) {
  if (!value) return null;
  if (typeof value === "object") return value;
  try {
    return JSON.parse(value);
  } catch {
    return null;
  }
}

function conversationRow(row) {
  if (!row) return null;
  return {
    id: row.id,
    title: row.title,
    mode: row.mode,
    messageCount: Number(row.messageCount || 0),
    preview: row.preview || "",
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

function messageRow(row) {
  if (!row) return null;
  return {
    id: row.id,
    conversationId: row.conversationId,
    role: row.role,
    content: row.content,
    clientRequestId: row.clientRequestId || null,
    replyToMessageId: row.replyToMessageId || null,
    metadata: jsonValue(row.metadata),
    createdAt: row.createdAt,
  };
}

async function listConversations({ organizationId, userId, page, pageSize }, db = pool) {
  const offset = (page - 1) * pageSize;
  const result = await db.query(`SELECT ai_conversations.id, ai_conversations.title,
      ai_conversations.mode, ai_conversations.created_at AS createdAt,
      ai_conversations.updated_at AS updatedAt,
      (SELECT COUNT(*) FROM ai_messages
        WHERE ai_messages.organization_id = ai_conversations.organization_id
          AND ai_messages.conversation_id = ai_conversations.id) AS messageCount,
      COALESCE((SELECT LEFT(ai_messages.content, 140) FROM ai_messages
        WHERE ai_messages.organization_id = ai_conversations.organization_id
          AND ai_messages.conversation_id = ai_conversations.id
        ORDER BY ai_messages.created_at DESC, ai_messages.id DESC LIMIT 1), '') AS preview
    FROM ai_conversations
    WHERE ai_conversations.organization_id = ? AND ai_conversations.user_id = ?
      AND ai_conversations.deleted_at IS NULL
    ORDER BY ai_conversations.updated_at DESC, ai_conversations.id DESC
    LIMIT ? OFFSET ?`, [organizationId, userId, pageSize, offset]);
  const count = await db.query(`SELECT COUNT(*) AS total FROM ai_conversations
    WHERE organization_id = ? AND user_id = ? AND deleted_at IS NULL`,
  [organizationId, userId]);
  return {
    items: result.rows.map(conversationRow),
    total: Number(count.rows[0]?.total || 0),
  };
}

async function countConversations(organizationId, userId, db = pool) {
  const result = await db.query(`SELECT COUNT(*) AS total FROM ai_conversations
    WHERE organization_id = ? AND user_id = ? AND deleted_at IS NULL`,
  [organizationId, userId]);
  return Number(result.rows[0]?.total || 0);
}

async function findConversation(organizationId, userId, conversationId, db = pool) {
  const result = await db.query(`SELECT id, title, mode, created_at AS createdAt,
      updated_at AS updatedAt,
      (SELECT COUNT(*) FROM ai_messages WHERE organization_id = ?
        AND conversation_id = ai_conversations.id) AS messageCount,
      '' AS preview
    FROM ai_conversations
    WHERE organization_id = ? AND user_id = ? AND id = ? AND deleted_at IS NULL`,
  [organizationId, organizationId, userId, conversationId]);
  return conversationRow(result.rows[0]);
}

async function createConversation({ organizationId, userId, title, mode }, db = pool) {
  const result = await db.query(`INSERT INTO ai_conversations (organization_id, user_id, title, mode)
    VALUES (?, ?, ?, ?)`, [organizationId, userId, title, mode]);
  return findConversation(organizationId, userId, result.insertId, db);
}

async function renameConversation({ organizationId, userId, conversationId, title }, db = pool) {
  const result = await db.query(`UPDATE ai_conversations SET title = ?, updated_at = CURRENT_TIMESTAMP(3)
    WHERE organization_id = ? AND user_id = ? AND id = ? AND deleted_at IS NULL`,
  [title, organizationId, userId, conversationId]);
  if (!result.affectedRows) return null;
  return findConversation(organizationId, userId, conversationId, db);
}

async function generateTitle({ organizationId, userId, conversationId, title }, db = pool) {
  await db.query(`UPDATE ai_conversations SET title = ?, updated_at = CURRENT_TIMESTAMP(3)
    WHERE organization_id = ? AND user_id = ? AND id = ? AND deleted_at IS NULL
      AND title = 'New conversation'`, [title, organizationId, userId, conversationId]);
}

async function touchConversation(organizationId, userId, conversationId, db = pool) {
  await db.query(`UPDATE ai_conversations SET updated_at = CURRENT_TIMESTAMP(3)
    WHERE organization_id = ? AND user_id = ? AND id = ? AND deleted_at IS NULL`,
  [organizationId, userId, conversationId]);
}

async function deleteConversation(organizationId, userId, conversationId, db = pool) {
  const result = await db.query(`UPDATE ai_conversations
    SET deleted_at = CURRENT_TIMESTAMP(3), updated_at = CURRENT_TIMESTAMP(3)
    WHERE organization_id = ? AND user_id = ? AND id = ? AND deleted_at IS NULL`,
  [organizationId, userId, conversationId]);
  return result.affectedRows > 0;
}

async function listMessages(organizationId, userId, conversationId, db = pool) {
  const result = await db.query(`SELECT ai_messages.id,
      ai_messages.conversation_id AS conversationId, ai_messages.role,
      ai_messages.content, ai_messages.client_request_id AS clientRequestId,
      ai_messages.reply_to_message_id AS replyToMessageId,
      ai_messages.metadata_json AS metadata, ai_messages.created_at AS createdAt
    FROM ai_messages
    JOIN ai_conversations
      ON ai_conversations.organization_id = ai_messages.organization_id
     AND ai_conversations.id = ai_messages.conversation_id
    WHERE ai_messages.organization_id = ? AND ai_conversations.user_id = ?
      AND ai_messages.conversation_id = ? AND ai_conversations.deleted_at IS NULL
    ORDER BY ai_messages.created_at ASC, ai_messages.id ASC`,
  [organizationId, userId, conversationId]);
  return result.rows.map(messageRow);
}

async function listRecentMessages(organizationId, userId, conversationId, limit, db = pool) {
  const result = await db.query(`SELECT recent.id, recent.conversationId, recent.role,
      recent.content, recent.clientRequestId, recent.replyToMessageId,
      recent.metadata, recent.createdAt
    FROM (SELECT ai_messages.id, ai_messages.conversation_id AS conversationId,
        ai_messages.role, ai_messages.content,
        ai_messages.client_request_id AS clientRequestId,
        ai_messages.reply_to_message_id AS replyToMessageId,
        ai_messages.metadata_json AS metadata, ai_messages.created_at AS createdAt
      FROM ai_messages
      JOIN ai_conversations
        ON ai_conversations.organization_id = ai_messages.organization_id
       AND ai_conversations.id = ai_messages.conversation_id
      WHERE ai_messages.organization_id = ? AND ai_conversations.user_id = ?
        AND ai_messages.conversation_id = ? AND ai_conversations.deleted_at IS NULL
      ORDER BY ai_messages.created_at DESC, ai_messages.id DESC LIMIT ?) AS recent
    ORDER BY recent.createdAt ASC, recent.id ASC`,
  [organizationId, userId, conversationId, limit]);
  return result.rows.map(messageRow);
}

async function findUserMessageByRequest(organizationId, userId, requestId, db = pool) {
  const result = await db.query(`SELECT ai_messages.id,
      ai_messages.conversation_id AS conversationId, ai_messages.role,
      ai_messages.content, ai_messages.client_request_id AS clientRequestId,
      ai_messages.reply_to_message_id AS replyToMessageId,
      ai_messages.metadata_json AS metadata, ai_messages.created_at AS createdAt
    FROM ai_messages
    JOIN ai_conversations
      ON ai_conversations.organization_id = ai_messages.organization_id
     AND ai_conversations.id = ai_messages.conversation_id
    WHERE ai_messages.organization_id = ? AND ai_messages.user_id = ?
      AND ai_messages.client_request_id = ? AND ai_conversations.deleted_at IS NULL`,
  [organizationId, userId, requestId]);
  return messageRow(result.rows[0]);
}

async function findAssistantForMessage(organizationId, userMessageId, db = pool) {
  const result = await db.query(`SELECT id, conversation_id AS conversationId, role, content,
      client_request_id AS clientRequestId, reply_to_message_id AS replyToMessageId,
      metadata_json AS metadata, created_at AS createdAt
    FROM ai_messages WHERE organization_id = ? AND reply_to_message_id = ?`,
  [organizationId, userMessageId]);
  return messageRow(result.rows[0]);
}

async function createUserMessage({ organizationId, userId, conversationId, requestId, content,
  metadata }, db = pool) {
  await db.query(`INSERT INTO ai_messages
      (organization_id, conversation_id, user_id, role, content, client_request_id,
       metadata_json)
    VALUES (?, ?, ?, 'user', ?, ?, ?)`,
  [organizationId, conversationId, userId, content, requestId,
    metadata ? JSON.stringify(metadata) : null]);
  return findUserMessageByRequest(organizationId, userId, requestId, db);
}

async function createAssistantMessage({
  organizationId, conversationId, userMessageId, content, providerResponseId, metadata,
}, db = pool) {
  await db.query(`INSERT INTO ai_messages
      (organization_id, conversation_id, role, content, reply_to_message_id,
       provider_response_id, metadata_json)
    VALUES (?, ?, 'assistant', ?, ?, ?, ?)`, [
    organizationId, conversationId, content, userMessageId,
    providerResponseId, metadata ? JSON.stringify(metadata) : null,
  ]);
  return findAssistantForMessage(organizationId, userMessageId, db);
}

module.exports = {
  conversationRow,
  messageRow,
  listConversations,
  countConversations,
  findConversation,
  createConversation,
  renameConversation,
  generateTitle,
  touchConversation,
  deleteConversation,
  listMessages,
  listRecentMessages,
  findUserMessageByRequest,
  findAssistantForMessage,
  createUserMessage,
  createAssistantMessage,
};

const pool = require("../../db/pool");

function parseJson(value) {
  if (!value) return null;
  if (typeof value === "object") return value;
  try { return JSON.parse(value); } catch { return null; }
}

function mapRow(row) {
  if (!row) return null;
  return {
    id: row.id,
    organizationId: row.organizationId,
    userId: row.userId,
    conversationId: row.conversationId,
    userMessageId: row.userMessageId,
    actionKey: row.actionKey,
    arguments: parseJson(row.arguments),
    argumentsHash: row.argumentsHash,
    approvalTokenHash: row.approvalTokenHash,
    status: row.status,
    expiresAt: row.expiresAt,
    result: parseJson(row.result),
    errorCode: row.errorCode,
  };
}

async function create({ organizationId, userId, conversationId, userMessageId,
  actionKey, arguments: args, argumentsHash, approvalTokenHash, expiresAt }, db = pool) {
  await db.query(`INSERT INTO ai_action_approvals
    (organization_id, user_id, conversation_id, user_message_id, action_key,
     arguments_json, arguments_hash, approval_token_hash, expires_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`, [organizationId, userId, conversationId,
    userMessageId, actionKey, JSON.stringify(args), argumentsHash, approvalTokenHash, expiresAt]);
  return findProposal({ organizationId, userId, conversationId, userMessageId,
    actionKey, argumentsHash }, db);
}

async function findProposal({ organizationId, userId, conversationId, userMessageId,
  actionKey, argumentsHash }, db = pool) {
  const result = await db.query(`SELECT id, organization_id AS organizationId,
      user_id AS userId, conversation_id AS conversationId,
      user_message_id AS userMessageId, action_key AS actionKey,
      arguments_json AS arguments, arguments_hash AS argumentsHash,
      approval_token_hash AS approvalTokenHash, status, expires_at AS expiresAt,
      result_json AS result, error_code AS errorCode
    FROM ai_action_approvals
    WHERE organization_id = ? AND user_id = ? AND conversation_id = ?
      AND user_message_id = ? AND action_key = ? AND arguments_hash = ? LIMIT 1`,
  [organizationId, userId, conversationId, userMessageId, actionKey, argumentsHash]);
  return mapRow(result.rows[0]);
}

async function rotateToken({ organizationId, userId, approvalId, approvalTokenHash }, db = pool) {
  const result = await db.query(`UPDATE ai_action_approvals SET approval_token_hash = ?
    WHERE organization_id = ? AND user_id = ? AND id = ? AND status = 'pending'
      AND expires_at > UTC_TIMESTAMP(3)`,
  [approvalTokenHash, organizationId, userId, approvalId]);
  return Number(result.rowCount || result.affectedRows || 0) === 1;
}

async function findForOwner({ organizationId, userId, approvalId }, db = pool) {
  const result = await db.query(`SELECT id, organization_id AS organizationId,
      user_id AS userId, conversation_id AS conversationId,
      user_message_id AS userMessageId, action_key AS actionKey,
      arguments_json AS arguments, arguments_hash AS argumentsHash,
      approval_token_hash AS approvalTokenHash, status, expires_at AS expiresAt,
      result_json AS result, error_code AS errorCode
    FROM ai_action_approvals
    WHERE organization_id = ? AND user_id = ? AND id = ? LIMIT 1`,
  [organizationId, userId, approvalId]);
  return mapRow(result.rows[0]);
}

async function claim({ organizationId, userId, approvalId }, db = pool) {
  const result = await db.query(`UPDATE ai_action_approvals
    SET status = 'executing', confirmed_at = UTC_TIMESTAMP(3)
    WHERE organization_id = ? AND user_id = ? AND id = ? AND status = 'pending'
      AND expires_at > UTC_TIMESTAMP(3)`, [organizationId, userId, approvalId]);
  return Number(result.rowCount || result.affectedRows || 0) === 1;
}

async function markExpired({ organizationId, userId, approvalId }, db = pool) {
  await db.query(`UPDATE ai_action_approvals SET status = 'expired'
    WHERE organization_id = ? AND user_id = ? AND id = ? AND status = 'pending'
      AND expires_at <= UTC_TIMESTAMP(3)`, [organizationId, userId, approvalId]);
}

async function finish({ organizationId, userId, approvalId, status, result, errorCode }, db = pool) {
  await db.query(`UPDATE ai_action_approvals SET status = ?, result_json = ?, error_code = ?,
      completed_at = IF(? IN ('completed','failed'), UTC_TIMESTAMP(3), completed_at)
    WHERE organization_id = ? AND user_id = ? AND id = ? AND status = 'executing'`,
  [status, result ? JSON.stringify(result) : null, errorCode || null, status,
    organizationId, userId, approvalId]);
}

async function reject({ organizationId, userId, approvalId }, db = pool) {
  const result = await db.query(`UPDATE ai_action_approvals SET status = 'rejected',
      confirmed_at = UTC_TIMESTAMP(3)
    WHERE organization_id = ? AND user_id = ? AND id = ? AND status = 'pending'
      AND expires_at > UTC_TIMESTAMP(3)`, [organizationId, userId, approvalId]);
  return Number(result.rowCount || result.affectedRows || 0) === 1;
}

async function listForMessage({ organizationId, userId, conversationId, userMessageIds }, db = pool) {
  if (!userMessageIds.length) return [];
  const placeholders = userMessageIds.map(() => "?").join(",");
  const result = await db.query(`SELECT id, organization_id AS organizationId,
      user_id AS userId, conversation_id AS conversationId,
      user_message_id AS userMessageId, action_key AS actionKey,
      arguments_json AS arguments, arguments_hash AS argumentsHash,
      approval_token_hash AS approvalTokenHash, status, expires_at AS expiresAt,
      result_json AS result, error_code AS errorCode
    FROM ai_action_approvals
    WHERE organization_id = ? AND user_id = ? AND conversation_id = ?
      AND user_message_id IN (${placeholders})`,
  [organizationId, userId, conversationId, ...userMessageIds]);
  return result.rows.map(mapRow);
}

module.exports = {
  create,
  findProposal,
  rotateToken,
  findForOwner,
  claim,
  markExpired,
  finish,
  reject,
  listForMessage,
};
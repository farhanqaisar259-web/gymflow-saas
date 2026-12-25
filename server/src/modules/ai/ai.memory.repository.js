const pool = require("../../db/pool");

function memoryRow(row) {
  if (!row) return null;
  return {
    id: row.id,
    organizationId: row.organizationId,
    userId: row.userId,
    category: row.category,
    memoryKey: row.memoryKey,
    memoryValue: row.memoryValue,
    source: row.source,
    importance: row.importance,
    createdAt: row.createdAt ? new Date(row.createdAt).toISOString() : null,
    updatedAt: row.updatedAt ? new Date(row.updatedAt).toISOString() : null,
  };
}

async function listMemories({ organizationId, userId, category }, db = pool) {
  let query = `SELECT id, organization_id AS organizationId, user_id AS userId,
      category, memory_key AS memoryKey, memory_value AS memoryValue,
      source, importance, created_at AS createdAt, updated_at AS updatedAt
    FROM ai_memories
    WHERE organization_id = ? AND user_id = ? AND deleted_at IS NULL`;
  const params = [organizationId, userId];

  if (category) {
    query += " AND category = ?";
    params.push(category);
  }

  query += " ORDER BY category ASC, updated_at DESC, id ASC";

  const result = await db.query(query, params);
  return result.rows.map(memoryRow);
}

async function countMemories(organizationId, userId, db = pool) {
  const result = await db.query(`SELECT COUNT(*) AS total
    FROM ai_memories
    WHERE organization_id = ? AND user_id = ? AND deleted_at IS NULL`,
  [organizationId, userId]);
  return Number(result.rows[0]?.total || 0);
}

async function findMemory(organizationId, userId, memoryId, db = pool) {
  const result = await db.query(`SELECT id, organization_id AS organizationId, user_id AS userId,
      category, memory_key AS memoryKey, memory_value AS memoryValue,
      source, importance, created_at AS createdAt, updated_at AS updatedAt
    FROM ai_memories
    WHERE organization_id = ? AND user_id = ? AND id = ? AND deleted_at IS NULL`,
  [organizationId, userId, memoryId]);
  return memoryRow(result.rows[0]);
}

async function findMemoryByKey(organizationId, userId, category, memoryKey, db = pool) {
  const result = await db.query(`SELECT id, organization_id AS organizationId, user_id AS userId,
      category, memory_key AS memoryKey, memory_value AS memoryValue,
      source, importance, created_at AS createdAt, updated_at AS updatedAt
    FROM ai_memories
    WHERE organization_id = ? AND user_id = ? AND category = ? AND memory_key = ? AND deleted_at IS NULL`,
  [organizationId, userId, category, memoryKey]);
  return memoryRow(result.rows[0]);
}

async function createMemory({
  organizationId, userId, category, memoryKey, memoryValue, source = "user_explicit", importance = 1,
}, db = pool) {
  const result = await db.query(`INSERT INTO ai_memories
      (organization_id, user_id, category, memory_key, memory_value, source, importance)
    VALUES (?, ?, ?, ?, ?, ?, ?)`,
  [organizationId, userId, category, memoryKey, memoryValue, source, importance]);
  return findMemory(organizationId, userId, result.insertId, db);
}

async function updateMemory({
  organizationId, userId, memoryId, category, memoryKey, memoryValue, importance = 1,
}, db = pool) {
  const result = await db.query(`UPDATE ai_memories
    SET category = ?, memory_key = ?, memory_value = ?, importance = ?, updated_at = CURRENT_TIMESTAMP(3)
    WHERE organization_id = ? AND user_id = ? AND id = ? AND deleted_at IS NULL`,
  [category, memoryKey, memoryValue, importance, organizationId, userId, memoryId]);
  if (!result.affectedRows) return null;
  return findMemory(organizationId, userId, memoryId, db);
}

async function deleteMemory(organizationId, userId, memoryId, db = pool) {
  const result = await db.query(`UPDATE ai_memories
    SET deleted_at = CURRENT_TIMESTAMP(3), updated_at = CURRENT_TIMESTAMP(3)
    WHERE organization_id = ? AND user_id = ? AND id = ? AND deleted_at IS NULL`,
  [organizationId, userId, memoryId]);
  return result.affectedRows > 0;
}

async function clearMemories(organizationId, userId, db = pool) {
  const result = await db.query(`UPDATE ai_memories
    SET deleted_at = CURRENT_TIMESTAMP(3), updated_at = CURRENT_TIMESTAMP(3)
    WHERE organization_id = ? AND user_id = ? AND deleted_at IS NULL`,
  [organizationId, userId]);
  return result.affectedRows;
}

module.exports = {
  memoryRow,
  listMemories,
  countMemories,
  findMemory,
  findMemoryByKey,
  createMemory,
  updateMemory,
  deleteMemory,
  clearMemories,
};

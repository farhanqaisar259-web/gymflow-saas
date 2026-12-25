const pool = require("../../db/pool");

const sortColumns = { name: "name", code: "code", created_at: "created_at" };

async function list({ organizationId, page, pageSize, search, status, sort, order }, db = pool) {
  const pattern = `%${search}%`;
  const where = `organization_id = ?
    AND (? = '' OR code LIKE ? OR name LIKE ? OR COALESCE(description, '') LIKE ?)
    AND (? = '' OR status = ?)`;
  const values = [organizationId, search, pattern, pattern, pattern, status, status];
  const [items, count] = await Promise.all([
    db.query(`SELECT id, code, name, description, status, created_at, updated_at
      FROM hr_departments WHERE ${where} ORDER BY ${sortColumns[sort]}
      ${order === "asc" ? "ASC" : "DESC"}, id ASC LIMIT ? OFFSET ?`,
    [...values, pageSize, (page - 1) * pageSize]),
    db.query(`SELECT COUNT(*) AS total FROM hr_departments WHERE ${where}`, values),
  ]);
  return { items: items.rows, total: Number(count.rows[0].total) };
}

async function findById(organizationId, departmentId, db = pool, lock = false) {
  const result = await db.query(`SELECT id, organization_id, code, name, description, status,
      created_at, updated_at FROM hr_departments
    WHERE organization_id = ? AND id = ? ${lock ? "FOR UPDATE" : ""}`,
  [organizationId, departmentId]);
  return result.rows[0] || null;
}

async function create(organizationId, actorUserId, data, db = pool) {
  const result = await db.query(`INSERT INTO hr_departments
    (organization_id, code, name, description, created_by_user_id, updated_by_user_id)
    VALUES (?, ?, ?, ?, ?, ?)`, [organizationId, data.code, data.name,
    data.description, actorUserId, actorUserId]);
  return findById(organizationId, result.insertId, db);
}

async function update(organizationId, departmentId, actorUserId, data, db = pool) {
  const result = await db.query(`UPDATE hr_departments
    SET code = ?, name = ?, description = ?, updated_by_user_id = ?
    WHERE organization_id = ? AND id = ?`, [data.code, data.name, data.description,
    actorUserId, organizationId, departmentId]);
  return result.rowCount ? findById(organizationId, departmentId, db) : null;
}

async function updateStatus(organizationId, departmentId, actorUserId, status, db = pool) {
  const result = await db.query(`UPDATE hr_departments SET status = ?, updated_by_user_id = ?
    WHERE organization_id = ? AND id = ?`,
  [status, actorUserId, organizationId, departmentId]);
  return result.rowCount ? findById(organizationId, departmentId, db) : null;
}

module.exports = { list, findById, create, update, updateStatus };

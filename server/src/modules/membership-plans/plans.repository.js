const pool = require("../../db/pool");
const sortColumns = { name: "name", price_amount: "price_amount",
  duration_days: "duration_days", created_at: "created_at" };

async function list({ organizationId, page, pageSize, search, status, sort, order }, db = pool) {
  const pattern = `%${search}%`;
  const where = `organization_id = ? AND (? = '' OR name LIKE ? OR COALESCE(description, '') LIKE ?)
    AND (? = '' OR status = ?)`;
  const values = [organizationId, search, pattern, pattern, status, status];
  const [items, count] = await Promise.all([
    db.query(`SELECT id, name, price_amount, currency_code, duration_days, status
      FROM membership_plans WHERE ${where} ORDER BY ${sortColumns[sort]}
      ${order === "asc" ? "ASC" : "DESC"}, id ASC LIMIT ? OFFSET ?`,
      [...values, pageSize, (page - 1) * pageSize]),
    db.query(`SELECT COUNT(*) AS total FROM membership_plans WHERE ${where}`, values),
  ]);
  return { items: items.rows, total: Number(count.rows[0].total) };
}

async function findById(organizationId, planId, db = pool, lock = false) {
  const result = await db.query(`SELECT id, organization_id, name, description, price_amount,
    currency_code, duration_days, status, created_at, updated_at FROM membership_plans
    WHERE organization_id = ? AND id = ? ${lock ? "FOR UPDATE" : ""}`,
    [organizationId, planId]);
  return result.rows[0] || null;
}

async function create(organizationId, actorUserId, data, db = pool) {
  const result = await db.query(`INSERT INTO membership_plans (organization_id, name, description,
    price_amount, currency_code, duration_days, created_by_user_id, updated_by_user_id)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)`, [organizationId, data.name, data.description,
    data.priceAmount, data.currencyCode, data.durationDays, actorUserId, actorUserId]);
  return findById(organizationId, result.insertId, db);
}

async function update(organizationId, planId, actorUserId, data, db = pool) {
  const result = await db.query(`UPDATE membership_plans SET name = ?, description = ?,
    price_amount = ?, currency_code = ?, duration_days = ?, updated_by_user_id = ?
    WHERE organization_id = ? AND id = ?`, [data.name, data.description, data.priceAmount,
    data.currencyCode, data.durationDays, actorUserId, organizationId, planId]);
  return result.rowCount ? findById(organizationId, planId, db) : null;
}

async function updateStatus(organizationId, planId, actorUserId, status, db = pool) {
  const result = await db.query(`UPDATE membership_plans SET status = ?, updated_by_user_id = ?
    WHERE organization_id = ? AND id = ?`, [status, actorUserId, organizationId, planId]);
  return result.rowCount ? findById(organizationId, planId, db) : null;
}

module.exports = { list, findById, create, update, updateStatus };

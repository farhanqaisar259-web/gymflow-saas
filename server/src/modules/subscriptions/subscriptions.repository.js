const pool = require("../../db/pool");

const lifecycle = `CASE WHEN member_subscriptions.cancelled_at IS NOT NULL THEN 'cancelled'
  WHEN member_subscriptions.start_on > UTC_DATE() THEN 'upcoming'
  WHEN member_subscriptions.end_on < UTC_DATE() THEN 'expired' ELSE 'active' END`;
const fields = `member_subscriptions.id, member_subscriptions.organization_id,
  member_subscriptions.member_id, member_subscriptions.plan_id,
  member_subscriptions.plan_name_snapshot, member_subscriptions.price_amount_snapshot,
  member_subscriptions.currency_code_snapshot, member_subscriptions.duration_days_snapshot,
  member_subscriptions.start_on, member_subscriptions.end_on, member_subscriptions.cancelled_at,
  member_subscriptions.renewed_from_id, member_subscriptions.created_at,
  member_subscriptions.updated_at, ${lifecycle} AS lifecycle`;

async function findMember(organizationId, memberId, db = pool, lock = false) {
  const result = await db.query(`SELECT id, organization_id, status, joined_on FROM gym_members
    WHERE organization_id = ? AND id = ? ${lock ? "FOR UPDATE" : ""}`,
    [organizationId, memberId]);
  return result.rows[0] || null;
}

async function findById(organizationId, memberId, subscriptionId, db = pool, lock = false) {
  const result = await db.query(`SELECT ${fields} FROM member_subscriptions
    WHERE organization_id = ? AND member_id = ? AND id = ? ${lock ? "FOR UPDATE" : ""}`,
    [organizationId, memberId, subscriptionId]);
  return result.rows[0] || null;
}

async function currentAndUpcoming(organizationId, memberId, db = pool) {
  const result = await db.query(`SELECT ${fields} FROM member_subscriptions
    WHERE organization_id = ? AND member_id = ? AND cancelled_at IS NULL
      AND end_on >= UTC_DATE() ORDER BY start_on ASC, id ASC LIMIT 2`,
    [organizationId, memberId]);
  return result.rows;
}

async function latestUncancelled(organizationId, memberId, db = pool) {
  const result = await db.query(`SELECT ${fields} FROM member_subscriptions
    WHERE organization_id = ? AND member_id = ? AND cancelled_at IS NULL
    ORDER BY end_on DESC, id DESC LIMIT 1`, [organizationId, memberId]);
  return result.rows[0] || null;
}

async function latestForMember(organizationId, memberId, db = pool) {
  const result = await db.query(`SELECT ${fields} FROM member_subscriptions
    WHERE organization_id = ? AND member_id = ? ORDER BY created_at DESC, id DESC LIMIT 1`,
    [organizationId, memberId]);
  return result.rows[0] || null;
}

async function listHistory(organizationId, memberId, page, pageSize, db = pool) {
  const where = `organization_id = ? AND member_id = ?
    AND (cancelled_at IS NOT NULL OR end_on < UTC_DATE())`;
  const [items, count] = await Promise.all([
    db.query(`SELECT ${fields} FROM member_subscriptions WHERE ${where}
      ORDER BY end_on DESC, id DESC LIMIT ? OFFSET ?`,
      [organizationId, memberId, pageSize, (page - 1) * pageSize]),
    db.query(`SELECT COUNT(*) AS total FROM member_subscriptions WHERE ${where}`,
      [organizationId, memberId]),
  ]);
  return { items: items.rows, total: Number(count.rows[0].total) };
}

async function hasOverlap(organizationId, memberId, startOn, endOn, db = pool) {
  const result = await db.query(`SELECT 1 FROM member_subscriptions
    WHERE organization_id = ? AND member_id = ? AND cancelled_at IS NULL
      AND start_on <= ? AND end_on >= ? LIMIT 1`,
    [organizationId, memberId, endOn, startOn]);
  return result.rowCount > 0;
}

async function hasLiveForMember(organizationId, memberId, db = pool) {
  const result = await db.query(`SELECT 1 FROM member_subscriptions
    WHERE organization_id = ? AND member_id = ? AND cancelled_at IS NULL
      AND end_on >= UTC_DATE() LIMIT 1`, [organizationId, memberId]);
  return result.rowCount > 0;
}

async function create(organizationId, memberId, plan, startOn, endOn, actorUserId,
  renewedFromId = null, db = pool) {
  const result = await db.query(`INSERT INTO member_subscriptions (organization_id, member_id, plan_id,
    plan_name_snapshot, price_amount_snapshot, currency_code_snapshot, duration_days_snapshot,
    start_on, end_on, renewed_from_id, created_by_user_id)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`, [organizationId, memberId, plan.id,
    plan.name, plan.price_amount, plan.currency_code, plan.duration_days, startOn, endOn,
    renewedFromId, actorUserId]);
  return findById(organizationId, memberId, result.insertId, db);
}

async function cancel(organizationId, memberId, subscriptionId, actorUserId, db = pool) {
  await db.query(`UPDATE member_subscriptions SET cancelled_at = CURRENT_TIMESTAMP(3),
    cancelled_by_user_id = ? WHERE organization_id = ? AND member_id = ? AND id = ?
      AND cancelled_at IS NULL`, [actorUserId, organizationId, memberId, subscriptionId]);
  return findById(organizationId, memberId, subscriptionId, db);
}

module.exports = { findMember, findById, currentAndUpcoming, latestUncancelled,
  latestForMember, listHistory, hasOverlap, hasLiveForMember, create, cancel };

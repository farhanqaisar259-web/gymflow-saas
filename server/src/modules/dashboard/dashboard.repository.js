const pool = require("../../db/pool");

async function getUserSummary(organizationId, db = pool) {
  const result = await db.query(`SELECT COUNT(*) AS total,
    COALESCE(SUM(status = 'active'), 0) AS active,
    COALESCE(SUM(status = 'suspended'), 0) AS suspended
    FROM organization_memberships WHERE organization_id = ?`, [organizationId]);
  return result.rows[0];
}

async function getProductSummary(organizationId, db = pool) {
  const [count, recent] = await Promise.all([
    db.query("SELECT COUNT(*) AS total FROM products WHERE organization_id = ?", [organizationId]),
    db.query(`SELECT id, name, price, created_at FROM products WHERE organization_id = ?
      ORDER BY created_at DESC, id DESC LIMIT 5`, [organizationId]),
  ]);
  return { total: Number(count.rows[0].total), recent: recent.rows };
}

async function getMemberSummary(organizationId, db = pool) {
  const result = await db.query(`SELECT COALESCE(SUM(status <> 'archived'), 0) AS total,
    COALESCE(SUM(status = 'active'), 0) AS active,
    COALESCE(SUM(status = 'inactive'), 0) AS inactive,
    COALESCE(SUM(status = 'archived'), 0) AS archived FROM gym_members WHERE organization_id = ?`,
    [organizationId]);
  return result.rows[0];
}

async function getSubscriptionSummary(organizationId, db = pool) {
  const result = await db.query(`SELECT
    COALESCE(SUM(cancelled_at IS NULL AND start_on <= UTC_DATE() AND end_on >= UTC_DATE()), 0) AS active,
    COALESCE(SUM(cancelled_at IS NULL AND start_on > UTC_DATE()), 0) AS upcoming
    FROM member_subscriptions WHERE organization_id = ?`, [organizationId]);
  return result.rows[0];
}

async function getAttendanceSummary(organizationId, db = pool) {
  const result = await db.query(`SELECT COUNT(*) AS today FROM attendance_check_ins
    WHERE organization_id = ? AND business_date = UTC_DATE()`, [organizationId]);
  return result.rows[0];
}

async function getRecentActivity(organizationId, db = pool) {
  const result = await db.query(`SELECT security_audit_logs.id, security_audit_logs.event_type,
    security_audit_logs.created_at, actor.display_name AS actor_name,
    target.display_name AS target_name FROM security_audit_logs
    LEFT JOIN users actor ON actor.id = security_audit_logs.actor_user_id
    LEFT JOIN users target ON target.id = security_audit_logs.target_user_id
    WHERE security_audit_logs.organization_id = ?
    ORDER BY security_audit_logs.created_at DESC, security_audit_logs.id DESC LIMIT 6`,
    [organizationId]);
  return result.rows;
}

module.exports = { getUserSummary, getProductSummary, getMemberSummary,
  getSubscriptionSummary, getAttendanceSummary, getRecentActivity };

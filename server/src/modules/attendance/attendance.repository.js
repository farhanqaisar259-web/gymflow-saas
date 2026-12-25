const pool = require("../../db/pool");

const fields = `attendance_check_ins.id, attendance_check_ins.member_id,
  attendance_check_ins.subscription_id, attendance_check_ins.checked_in_at,
  attendance_check_ins.checked_out_at, attendance_check_ins.business_date,
  attendance_check_ins.checked_in_by_user_id, attendance_check_ins.checked_out_by_user_id,
  gym_members.member_number, gym_members.first_name, gym_members.last_name,
  member_subscriptions.plan_name_snapshot`;
const joins = `FROM attendance_check_ins
  JOIN gym_members ON gym_members.organization_id = attendance_check_ins.organization_id
    AND gym_members.id = attendance_check_ins.member_id
  LEFT JOIN member_subscriptions ON member_subscriptions.organization_id = attendance_check_ins.organization_id
    AND member_subscriptions.id = attendance_check_ins.subscription_id`;

const memberSearch = (alias = "gym_members") => `(? = '' OR CAST(${alias}.member_number AS CHAR) LIKE ?
  OR ${alias}.first_name LIKE ? OR ${alias}.last_name LIKE ?
  OR CONCAT(${alias}.first_name, ' ', ${alias}.last_name) LIKE ?)`;
const searchValues = (search) => [search, ...Array(4).fill(`%${search}%`)];

async function findMember(organizationId, memberId, db = pool, lock = false) {
  const result = await db.query(`SELECT id, member_number, first_name, last_name, status
    FROM gym_members WHERE organization_id = ? AND id = ? ${lock ? "FOR UPDATE" : ""}`,
    [organizationId, memberId]);
  return result.rows[0] || null;
}

async function searchMembers(organizationId, search, page, pageSize, db = pool) {
  const where = `organization_id = ? AND ${memberSearch("gym_members")}`;
  const values = [organizationId, ...searchValues(search)];
  const [items, count] = await Promise.all([
    db.query(`SELECT id, member_number, first_name, last_name, status FROM gym_members
      WHERE ${where} ORDER BY member_number ASC, id ASC LIMIT ? OFFSET ?`,
      [...values, pageSize, (page - 1) * pageSize]),
    db.query(`SELECT COUNT(*) AS total FROM gym_members WHERE ${where}`, values),
  ]);
  return { items: items.rows, total: Number(count.rows[0].total) };
}

async function findToday(organizationId, memberId, db = pool) {
  const result = await db.query(`SELECT ${fields} ${joins}
    WHERE attendance_check_ins.organization_id = ? AND attendance_check_ins.member_id = ?
      AND attendance_check_ins.business_date = UTC_DATE() LIMIT 1`, [organizationId, memberId]);
  return result.rows[0] || null;
}

async function findById(organizationId, checkInId, db = pool) {
  const result = await db.query(`SELECT ${fields} ${joins}
    WHERE attendance_check_ins.organization_id = ? AND attendance_check_ins.id = ?`,
    [organizationId, checkInId]);
  return result.rows[0] || null;
}

async function create(organizationId, memberId, subscriptionId, actorUserId, db = pool) {
  const result = await db.query(`INSERT INTO attendance_check_ins
    (organization_id, member_id, subscription_id, checked_in_by_user_id, business_date)
    VALUES (?, ?, ?, ?, UTC_DATE())`, [organizationId, memberId, subscriptionId, actorUserId]);
  return findById(organizationId, result.insertId, db);
}
async function checkOut(organizationId,checkInId,actorUserId,db=pool){
  const result=await db.query(`UPDATE attendance_check_ins SET checked_out_at=CURRENT_TIMESTAMP(3),checked_out_by_user_id=?
    WHERE organization_id=? AND id=? AND checked_out_at IS NULL`,[actorUserId,organizationId,checkInId]);
  return result.rowCount===1?findById(organizationId,checkInId,db):null;
}

async function listForDate(organizationId, { date, search, sort, order, page, pageSize }, db = pool) {
  const sorting = { checked_in_at: "attendance_check_ins.checked_in_at",
    name: "CONCAT(gym_members.first_name, ' ', gym_members.last_name)",
    member_number: "gym_members.member_number" };
  const where = `attendance_check_ins.organization_id = ? AND attendance_check_ins.business_date = ?
    AND ${memberSearch()}`;
  const values = [organizationId, date, ...searchValues(search)];
  const [items, count] = await Promise.all([
    db.query(`SELECT ${fields} ${joins} WHERE ${where} ORDER BY ${sorting[sort]}
      ${order.toUpperCase()}, attendance_check_ins.id DESC LIMIT ? OFFSET ?`,
      [...values, pageSize, (page - 1) * pageSize]),
    db.query(`SELECT COUNT(*) AS total ${joins} WHERE ${where}`, values),
  ]);
  return { items: items.rows, total: Number(count.rows[0].total) };
}

async function listForMember(organizationId, memberId, page, pageSize, db = pool) {
  const where = `attendance_check_ins.organization_id = ? AND attendance_check_ins.member_id = ?`;
  const [items, count] = await Promise.all([
    db.query(`SELECT ${fields} ${joins} WHERE ${where}
      ORDER BY attendance_check_ins.checked_in_at DESC, attendance_check_ins.id DESC
      LIMIT ? OFFSET ?`, [organizationId, memberId, pageSize, (page - 1) * pageSize]),
    db.query(`SELECT COUNT(*) AS total FROM attendance_check_ins WHERE ${where}`,
      [organizationId, memberId]),
  ]);
  return { items: items.rows, total: Number(count.rows[0].total) };
}

async function getReport(organizationId, query, db = pool) {
  const { start_date, end_date, search, sort, order, page, pageSize } = query;
  const sortColumns = { checked_in_at: "attendance_check_ins.checked_in_at",
    member_number: "gym_members.member_number",
    member_name: "gym_members.last_name, gym_members.first_name",
    business_date: "attendance_check_ins.business_date" };
  const where = `attendance_check_ins.organization_id = ?
    AND attendance_check_ins.business_date >= ? AND attendance_check_ins.business_date <= ?
    AND ${memberSearch()}`;
  const values = [organizationId, start_date, end_date, ...searchValues(search)];
  const [summary, items, count, daily] = await Promise.all([
    db.query(`SELECT COUNT(*) AS total_check_ins, COUNT(DISTINCT member_id) AS unique_members
      FROM attendance_check_ins WHERE organization_id = ? AND business_date >= ? AND business_date <= ?`,
      [organizationId, start_date, end_date]),
    db.query(`SELECT ${fields} ${joins} WHERE ${where} ORDER BY ${sortColumns[sort]}
      ${order.toUpperCase()}, attendance_check_ins.id DESC LIMIT ? OFFSET ?`,
      [...values, pageSize, (page - 1) * pageSize]),
    db.query(`SELECT COUNT(*) AS total ${joins} WHERE ${where}`, values),
    db.query(`SELECT business_date, COUNT(*) AS check_ins FROM attendance_check_ins
      WHERE organization_id = ? AND business_date >= ? AND business_date <= ?
      GROUP BY business_date ORDER BY business_date`, [organizationId, start_date, end_date]),
  ]);
  return { summary: { totalCheckIns: Number(summary.rows[0].total_check_ins),
    uniqueMembers: Number(summary.rows[0].unique_members),
    daily: daily.rows.map((row) => ({ businessDate: row.business_date,
      checkIns: Number(row.check_ins) })) }, items: items.rows, total: Number(count.rows[0].total) };
}

async function getAnalytics(organizationId, { start_date, end_date, search }, db = pool) {
  const filter = `attendance_check_ins.organization_id = ?
    AND attendance_check_ins.business_date >= ? AND attendance_check_ins.business_date <= ?
    AND ${memberSearch()}`;
  const values = [organizationId, start_date, end_date, ...searchValues(search)];
  const [summary, daily, membership] = await Promise.all([
    db.query(`SELECT COUNT(*) AS total_check_ins,
      COUNT(DISTINCT attendance_check_ins.member_id) AS unique_members,
      COUNT(DISTINCT IF(gym_members.status = 'active', attendance_check_ins.member_id, NULL)) AS active_members_attended
      FROM attendance_check_ins JOIN gym_members
        ON gym_members.organization_id = attendance_check_ins.organization_id
       AND gym_members.id = attendance_check_ins.member_id WHERE ${filter}`, values),
    db.query(`WITH RECURSIVE calendar AS (
        SELECT CAST(? AS DATE) AS business_date UNION ALL
        SELECT DATE_ADD(business_date, INTERVAL 1 DAY) FROM calendar WHERE business_date < CAST(? AS DATE)
      ), filtered AS (
        SELECT attendance_check_ins.id, attendance_check_ins.business_date FROM attendance_check_ins
        JOIN gym_members ON gym_members.organization_id = attendance_check_ins.organization_id
          AND gym_members.id = attendance_check_ins.member_id WHERE ${filter}
      ) SELECT calendar.business_date, COUNT(filtered.id) AS check_ins FROM calendar
      LEFT JOIN filtered ON filtered.business_date = calendar.business_date
      GROUP BY calendar.business_date ORDER BY calendar.business_date`, [start_date, end_date, ...values]),
    db.query(`SELECT (SELECT COUNT(*) FROM gym_members
        WHERE organization_id = ? AND status = 'active') AS active_members,
      COALESCE(SUM(cancelled_at IS NULL AND start_on <= UTC_DATE() AND end_on >= UTC_DATE()), 0) AS active_subscriptions,
      COALESCE(SUM(cancelled_at IS NULL AND start_on > UTC_DATE()), 0) AS scheduled_renewals,
      COALESCE(SUM(cancelled_at IS NULL AND start_on <= UTC_DATE()
        AND end_on BETWEEN UTC_DATE() AND DATE_ADD(UTC_DATE(), INTERVAL 7 DAY)), 0) AS expiring_soon
      FROM member_subscriptions WHERE organization_id = ?`, [organizationId, organizationId]),
  ]);
  return { attendance: summary.rows[0], daily: daily.rows, membership: membership.rows[0] };
}

async function getExportRecords(organizationId, { start_date, end_date, search }, db = pool) {
  const values = [organizationId, start_date, end_date, ...searchValues(search)];
  const result = await db.query(`SELECT attendance_check_ins.business_date,
    DATE_FORMAT(attendance_check_ins.checked_in_at, '%H:%i:%s') AS check_in_time,
    CAST(gym_members.member_number AS CHAR) AS member_number,
    CONCAT(gym_members.first_name, ' ', gym_members.last_name) AS member_name
    FROM attendance_check_ins JOIN gym_members
      ON gym_members.organization_id = attendance_check_ins.organization_id
     AND gym_members.id = attendance_check_ins.member_id
    WHERE attendance_check_ins.organization_id = ? AND attendance_check_ins.business_date >= ?
      AND attendance_check_ins.business_date <= ? AND ${memberSearch()}
    ORDER BY attendance_check_ins.business_date, attendance_check_ins.checked_in_at,
      attendance_check_ins.id LIMIT 10001`, values);
  return result.rows;
}

module.exports = { findMember, searchMembers, findToday, findById, create, listForDate,
  listForMember, getReport, getAnalytics, getExportRecords, checkOut };

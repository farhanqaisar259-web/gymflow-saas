const pool = require("../../db/pool");

const sortColumns = { member_number: "gym_members.member_number", status: "gym_members.status",
  joined_on: "gym_members.joined_on", created_at: "gym_members.created_at" };
const selectFields = `gym_members.id, gym_members.member_number, gym_members.organization_id,
  gym_members.person_id, gym_members.first_name, gym_members.last_name, gym_members.email, gym_members.phone,
  gym_members.date_of_birth, gym_members.emergency_contact_name, gym_members.emergency_contact_phone,
  gym_members.notes, gym_members.status, gym_members.joined_on, gym_members.archived_at,
  gym_members.created_at, gym_members.updated_at, creator.display_name AS created_by_name,
  updater.display_name AS updated_by_name`;
const listFields = `gym_members.id, gym_members.member_number, gym_members.person_id, gym_members.first_name,
  gym_members.last_name, gym_members.email, gym_members.phone, gym_members.status, gym_members.joined_on`;

async function list({ organizationId, page, pageSize, search, status, sort, order }, db = pool) {
  const direction = order === "asc" ? "ASC" : "DESC";
  const ordering = sort === "name" ? `gym_members.last_name ${direction}, gym_members.first_name ${direction}`
    : `${sortColumns[sort]} ${direction}`;
  const pattern = `%${search}%`;
  const where = `gym_members.organization_id = ? AND (? = '' OR CAST(gym_members.member_number AS CHAR) LIKE ?
    OR gym_members.first_name LIKE ? OR gym_members.last_name LIKE ?
    OR CONCAT(gym_members.first_name, ' ', gym_members.last_name) LIKE ?
    OR COALESCE(gym_members.email, '') LIKE ? OR COALESCE(gym_members.phone, '') LIKE ?)
    AND (? = '' OR gym_members.status = ?)`;
  const values = [organizationId, search, pattern, pattern, pattern, pattern, pattern, pattern, status, status];
  const [items, count] = await Promise.all([
    db.query(`SELECT ${listFields} FROM gym_members WHERE ${where}
      ORDER BY ${ordering}, gym_members.id ASC LIMIT ? OFFSET ?`,
      [...values, pageSize, (page - 1) * pageSize]),
    db.query(`SELECT COUNT(*) AS total FROM gym_members WHERE ${where}`, values),
  ]);
  return { items: items.rows, total: Number(count.rows[0].total) };
}

async function findById(organizationId, memberId, db = pool, lock = false) {
  const result = await db.query(`SELECT ${selectFields} FROM gym_members
    LEFT JOIN users creator ON creator.id = gym_members.created_by_user_id
    LEFT JOIN users updater ON updater.id = gym_members.updated_by_user_id
    WHERE gym_members.organization_id = ? AND gym_members.id = ? ${lock ? "FOR UPDATE" : ""}`,
    [organizationId, memberId]);
  return result.rows[0] || null;
}

async function create(organizationId, actorUserId, member, db = pool) {
  const result = await db.query(`INSERT INTO gym_members (organization_id, person_id, first_name, last_name, email,
    phone, date_of_birth, emergency_contact_name, emergency_contact_phone, notes, joined_on,
    created_by_user_id, updated_by_user_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [organizationId, member.personId || null, member.firstName, member.lastName, member.email, member.phone,
      member.dateOfBirth, member.emergencyContactName, member.emergencyContactPhone,
      member.notes, member.joinedOn, actorUserId, actorUserId]);
  await db.query("UPDATE gym_members SET member_number = id WHERE id = ? AND member_number IS NULL", [result.insertId]);
  return findById(organizationId, result.insertId, db);
}

async function update(organizationId, memberId, actorUserId, member, db = pool) {
  const result = await db.query(`UPDATE gym_members SET first_name = ?, last_name = ?, email = ?,
    phone = ?, date_of_birth = ?, emergency_contact_name = ?, emergency_contact_phone = ?,
    notes = ?, joined_on = ?, updated_by_user_id = ?
    WHERE organization_id = ? AND id = ? AND status <> 'archived'`,
    [member.firstName, member.lastName, member.email, member.phone, member.dateOfBirth,
      member.emergencyContactName, member.emergencyContactPhone, member.notes, member.joinedOn,
      actorUserId, organizationId, memberId]);
  return result.rowCount ? findById(organizationId, memberId, db) : null;
}

async function updateStatus(organizationId, memberId, actorUserId, status, db = pool) {
  const result = await db.query(`UPDATE gym_members SET status = ?, updated_by_user_id = ?
    WHERE organization_id = ? AND id = ? AND status <> 'archived'`,
    [status, actorUserId, organizationId, memberId]);
  return result.rowCount ? findById(organizationId, memberId, db) : null;
}

async function archive(organizationId, memberId, actorUserId, db = pool) {
  const result = await db.query(`UPDATE gym_members SET status = 'archived',
    archived_at = CURRENT_TIMESTAMP(3), updated_by_user_id = ?
    WHERE organization_id = ? AND id = ? AND status <> 'archived'`,
    [actorUserId, organizationId, memberId]);
  return result.rowCount ? findById(organizationId, memberId, db) : null;
}

module.exports = { list, findById, create, update, updateStatus, archive };

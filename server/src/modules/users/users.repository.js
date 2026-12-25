const pool = require("../../db/pool");

const split = (value) => value ? value.split(",") : [];

async function list({ organizationId, page, pageSize, search, status, roleId }, db = pool) {
  const pattern = `%${search}%`;
  const where = `organization_memberships.organization_id = ?
    AND (? = '' OR COALESCE(organization_memberships.display_name_override, users.display_name) LIKE ?
      OR COALESCE(organization_memberships.father_name_override, users.father_name, '') LIKE ?
      OR users.email LIKE ? OR COALESCE(organization_memberships.phone_override, users.phone, '') LIKE ?)
    AND (? = '' OR organization_memberships.status = ?)
    AND (? = '' OR EXISTS (SELECT 1 FROM membership_roles filtered_roles
      WHERE filtered_roles.organization_membership_id = organization_memberships.id
        AND filtered_roles.role_id = ?))`;
  const values = [organizationId, search, pattern, pattern, pattern, pattern,
    status, status, roleId, roleId];
  const [items, count] = await Promise.all([
    db.query(`SELECT organization_memberships.id, users.id AS user_id, users.email,
        COALESCE(organization_memberships.display_name_override, users.display_name) AS display_name,
        COALESCE(organization_memberships.father_name_override, users.father_name) AS father_name,
        COALESCE(organization_memberships.phone_override, users.phone) AS phone,
        organization_memberships.status,
        GROUP_CONCAT(DISTINCT roles.id ORDER BY roles.name SEPARATOR ',') AS role_ids,
        GROUP_CONCAT(DISTINCT roles.key ORDER BY roles.name SEPARATOR ',') AS roles,
        GROUP_CONCAT(DISTINCT roles.name ORDER BY roles.name SEPARATOR ',') AS role_names,
        users.last_login_at, organization_memberships.created_at
      FROM organization_memberships
      JOIN users ON users.id = organization_memberships.user_id
      LEFT JOIN membership_roles ON membership_roles.organization_membership_id = organization_memberships.id
      LEFT JOIN roles ON roles.id = membership_roles.role_id
      WHERE ${where}
      GROUP BY organization_memberships.id, users.id
      ORDER BY organization_memberships.created_at DESC, display_name ASC LIMIT ? OFFSET ?`,
      [...values, pageSize, (page - 1) * pageSize]),
    db.query(`SELECT COUNT(*) AS total FROM organization_memberships
      JOIN users ON users.id = organization_memberships.user_id WHERE ${where}`, values),
  ]);
  return {
    items: items.rows.map((row) => ({ ...row, role_ids: split(row.role_ids),
      roles: split(row.roles), role_names: split(row.role_names) })),
    total: Number(count.rows[0].total),
  };
}

async function listRoles(organizationId, db = pool) {
  const result = await db.query(
    "SELECT id, `key`, name FROM roles WHERE organization_id = ? ORDER BY name", [organizationId]
  );
  return result.rows;
}

async function findMembership(organizationId, membershipId, db = pool, lock = false) {
  const result = await db.query(
    `SELECT organization_memberships.id, organization_memberships.organization_id,
      organization_memberships.user_id, organization_memberships.status,
      users.email, users.status AS user_status,
      COALESCE(organization_memberships.display_name_override, users.display_name) AS display_name,
      COALESCE(organization_memberships.father_name_override, users.father_name) AS father_name,
      COALESCE(organization_memberships.phone_override, users.phone) AS phone,
      users.last_login_at, organization_memberships.created_at
     FROM organization_memberships JOIN users ON users.id = organization_memberships.user_id
     WHERE organization_memberships.organization_id = ? AND organization_memberships.id = ?
     ${lock ? "FOR UPDATE" : ""}`, [organizationId, membershipId]
  );
  const membership = result.rows[0];
  if (!membership) return null;
  const roles = await db.query(`SELECT roles.id, roles.key, roles.name, roles.is_system
    FROM membership_roles JOIN roles ON roles.id = membership_roles.role_id
    WHERE membership_roles.organization_membership_id = ? ORDER BY roles.name`, [membershipId]);
  return { ...membership, role_records: roles.rows, roles: roles.rows.map((role) => role.key) };
}

async function findUserByEmail(email, db = pool) {
  const result = await db.query("SELECT id FROM users WHERE email = ?", [email]);
  return result.rows[0] || null;
}

async function countMembershipsForUser(userId, db = pool) {
  const result = await db.query(
    "SELECT COUNT(*) AS count FROM organization_memberships WHERE user_id = ?", [userId]
  );
  return Number(result.rows[0].count);
}

async function findRole(organizationId, roleId, db = pool) {
  const result = await db.query(
    "SELECT id, `key`, name, is_system FROM roles WHERE organization_id = ? AND id = ?",
    [organizationId, roleId]
  );
  return result.rows[0] || null;
}

async function createUser({ organizationId, displayName, fatherName, email, phone, passwordHash,
  roleId, status }, db = pool) {
  const userResult = await db.query(`INSERT INTO users (email, display_name, father_name, phone)
    VALUES (?, ?, ?, ?)`, [email, displayName, fatherName, phone]);
  const userId = userResult.insertId;
  await db.query(`INSERT INTO user_credentials (user_id, password_hash) VALUES (?, ?)`,
    [userId, passwordHash]);
  const membershipResult = await db.query(`INSERT INTO organization_memberships
    (organization_id, user_id, status, display_name_override, father_name_override, phone_override)
    VALUES (?, ?, ?, ?, ?, ?)`,
  [organizationId, userId, status, displayName, fatherName, phone]);
  const membershipId = membershipResult.insertId;
  await db.query(`INSERT INTO membership_roles (organization_membership_id, role_id, organization_id)
    VALUES (?, ?, ?)`, [membershipId, roleId, organizationId]);
  return { id: membershipId, user_id: userId, email, display_name: displayName,
    father_name: fatherName, phone, status };
}

async function lockOrganization(organizationId, db = pool) {
  await db.query("SELECT id FROM organizations WHERE id = ? FOR UPDATE", [organizationId]);
}

async function updateProfile(organizationId, membershipId, userId,
  { displayName, fatherName, email, phone }, db = pool) {
  await db.query("UPDATE users SET email = ? WHERE id = ?", [email, userId]);
  const result = await db.query(`UPDATE organization_memberships
    SET display_name_override = ?, father_name_override = ?, phone_override = ?
    WHERE organization_id = ? AND id = ?`,
  [displayName, fatherName, phone, organizationId, membershipId]);
  return result.rowCount === 1;
}

async function countActiveAdmins(organizationId, db = pool) {
  const result = await db.query(`SELECT COUNT(DISTINCT organization_memberships.id) AS count
    FROM organization_memberships
    JOIN membership_roles ON membership_roles.organization_membership_id = organization_memberships.id
    JOIN roles ON roles.id = membership_roles.role_id
    WHERE organization_memberships.organization_id = ? AND organization_memberships.status = 'active'
      AND roles.organization_id = ? AND roles.key = 'admin'`, [organizationId, organizationId]);
  return Number(result.rows[0].count);
}

async function updateStatus(organizationId, membershipId, status, db = pool) {
  const result = await db.query(`UPDATE organization_memberships SET status = ?
    WHERE organization_id = ? AND id = ?`, [status, organizationId, membershipId]);
  return result.rowCount === 1;
}

async function setRole(organizationId, membershipId, roleId, db = pool) {
  const role = await findRole(organizationId, roleId, db);
  if (!role) return false;
  await db.query("DELETE FROM membership_roles WHERE organization_membership_id = ?", [membershipId]);
  await db.query("INSERT INTO membership_roles (organization_membership_id, role_id, organization_id) VALUES (?, ?, ?)",
    [membershipId, roleId, organizationId]);
  return true;
}

module.exports = { list, listRoles, findMembership, findUserByEmail, countMembershipsForUser,
  findRole, createUser,
  lockOrganization, updateProfile, countActiveAdmins, updateStatus, setRole };

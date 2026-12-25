const pool = require("../../db/pool");

const split = (value) => value ? value.split(",") : [];

async function list(organizationId, db = pool) {
  const result = await db.query(`SELECT roles.id, roles.key, roles.name, roles.description,
      roles.is_system, roles.created_at, COUNT(DISTINCT membership_roles.organization_membership_id) AS user_count,
      GROUP_CONCAT(DISTINCT permissions.key ORDER BY permissions.key SEPARATOR ',') AS permissions
    FROM roles
    LEFT JOIN membership_roles ON membership_roles.role_id = roles.id
    LEFT JOIN role_permissions ON role_permissions.role_id = roles.id
    LEFT JOIN permissions ON permissions.id = role_permissions.permission_id
    WHERE roles.organization_id = ?
    GROUP BY roles.id ORDER BY roles.is_system DESC, roles.name`, [organizationId]);
  return result.rows.map((row) => ({ ...row, is_system: Boolean(row.is_system),
    user_count: Number(row.user_count), permissions: split(row.permissions) }));
}

async function find(organizationId, roleId, db = pool, lock = false) {
  const result = await db.query(`SELECT id, organization_id, \`key\`, name, description, is_system
    FROM roles WHERE organization_id = ? AND id = ? ${lock ? "FOR UPDATE" : ""}`,
    [organizationId, roleId]);
  return result.rows[0] || null;
}

async function permissionCatalog(db = pool) {
  const result = await db.query("SELECT `key`, description FROM permissions ORDER BY `key`");
  return result.rows;
}

async function create(organizationId, { name, description, key }, db = pool) {
  const result = await db.query(`INSERT INTO roles (organization_id, \`key\`, name, description)
    VALUES (?, ?, ?, ?)`, [organizationId, key, name, description]);
  return find(organizationId, result.insertId, db);
}

async function update(organizationId, roleId, { name, description }, db = pool) {
  const result = await db.query(`UPDATE roles SET name = ?, description = ?
    WHERE organization_id = ? AND id = ?`, [name, description, organizationId, roleId]);
  return result.rowCount === 1;
}

async function countAssignments(roleId, db = pool) {
  const result = await db.query(
    "SELECT COUNT(*) AS count FROM membership_roles WHERE role_id = ?", [roleId]
  );
  return Number(result.rows[0].count);
}

async function remove(organizationId, roleId, db = pool) {
  const result = await db.query(
    "DELETE FROM roles WHERE organization_id = ? AND id = ? AND is_system = FALSE",
    [organizationId, roleId]
  );
  return result.rowCount === 1;
}

async function replacePermissions(roleId, keys, db = pool) {
  const available = await db.query(`SELECT id, \`key\` FROM permissions
    WHERE \`key\` IN (${keys.map(() => "?").join(",") || "NULL"})`, keys);
  if (available.rows.length !== new Set(keys).size) return false;
  await db.query("DELETE FROM role_permissions WHERE role_id = ?", [roleId]);
  for (const permission of available.rows) {
    await db.query("INSERT INTO role_permissions (role_id, permission_id) VALUES (?, ?)",
      [roleId, permission.id]);
  }
  return true;
}

module.exports = { list, find, permissionCatalog, create, update, countAssignments,
  remove, replacePermissions };

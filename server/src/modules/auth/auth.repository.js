const pool = require("../../db/pool");

const list = (value) => value ? value.split(",") : [];

async function permissionRows(userId, organizationId, db) {
  const result = await db.query(`SELECT DISTINCT memberships.organization_id, permissions.\`key\`
    FROM organization_memberships memberships
    JOIN organizations ON organizations.id = memberships.organization_id
    JOIN membership_roles ON membership_roles.organization_membership_id = memberships.id
    JOIN role_permissions ON role_permissions.role_id = membership_roles.role_id
    JOIN permissions ON permissions.id = role_permissions.permission_id
    WHERE memberships.user_id = ? AND memberships.status = 'active' AND organizations.status = 'active'
      ${organizationId ? "AND memberships.organization_id = ?" : ""}
    ORDER BY permissions.\`key\``, organizationId ? [userId, organizationId] : [userId]);
  return result.rows;
}

async function findLoginByEmail(email, db = pool) {
  const result = await db.query(
    `SELECT users.id, users.email, users.display_name, users.status,
            user_credentials.password_hash
     FROM users JOIN user_credentials ON user_credentials.user_id = users.id
     WHERE users.email = ?
       AND EXISTS (
         SELECT 1 FROM organization_memberships
         JOIN organizations ON organizations.id = organization_memberships.organization_id
         WHERE organization_memberships.user_id = users.id
           AND organization_memberships.status = 'active' AND organizations.status = 'active'
       )`, [email]
  );
  return result.rows[0] || null;
}

async function createSession({ userId, tokenHash, csrfHash, expiresAt }, db = pool) {
  await db.query(
    `INSERT INTO user_sessions (user_id, token_hash, csrf_hash, expires_at)
     VALUES (?, ?, ?, ?)`, [userId, tokenHash, csrfHash, expiresAt]
  );
}

async function recordLogin(userId, db = pool) {
  await db.query("UPDATE users SET last_login_at = CURRENT_TIMESTAMP(3) WHERE id = ?", [userId]);
}

async function findSession(tokenHash, db = pool) {
  const result = await db.query(
    `SELECT users.id, users.email, users.display_name, users.status,
            user_sessions.id AS session_id, user_sessions.csrf_hash, user_sessions.expires_at
     FROM user_sessions JOIN users ON users.id = user_sessions.user_id
     WHERE user_sessions.token_hash = ? AND user_sessions.revoked_at IS NULL
       AND user_sessions.expires_at > CURRENT_TIMESTAMP(3) AND users.status = 'active'`, [tokenHash]
  );
  return result.rows[0] || null;
}

async function revokeSession(tokenHash, db = pool) {
  await db.query(`UPDATE user_sessions SET revoked_at = CURRENT_TIMESTAMP(3)
    WHERE token_hash = ? AND revoked_at IS NULL`, [tokenHash]);
}

async function revokeOtherSessions(userId, sessionId, db = pool) {
  await db.query(`UPDATE user_sessions SET revoked_at = CURRENT_TIMESTAMP(3)
    WHERE user_id = ? AND id <> ? AND revoked_at IS NULL`, [userId, sessionId]);
}

async function revokeAllSessions(userId, db = pool) {
  await db.query(`UPDATE user_sessions SET revoked_at = CURRENT_TIMESTAMP(3)
    WHERE user_id = ? AND revoked_at IS NULL`, [userId]);
}

async function getPasswordHash(userId, db = pool) {
  const result = await db.query("SELECT password_hash FROM user_credentials WHERE user_id = ?", [userId]);
  return result.rows[0]?.password_hash || null;
}

async function updatePassword(userId, passwordHash, db = pool) {
  await db.query(`UPDATE user_credentials SET password_hash = ?,
    password_changed_at = CURRENT_TIMESTAMP(3) WHERE user_id = ?`, [passwordHash, userId]);
}

async function updateProfile(userId, displayName, db = pool) {
  await db.query("UPDATE users SET display_name = ? WHERE id = ?", [displayName, userId]);
  const result = await db.query(
    "SELECT id, email, display_name, last_login_at FROM users WHERE id = ?", [userId]
  );
  return result.rows[0];
}

async function listOrganizations(userId, db = pool) {
  const result = await db.query(
    `SELECT organizations.id, organizations.name, organizations.slug,
      GROUP_CONCAT(DISTINCT roles.key ORDER BY roles.key SEPARATOR ',') AS roles,
      GROUP_CONCAT(DISTINCT permissions.key ORDER BY permissions.key SEPARATOR ',') AS permissions
     FROM organization_memberships
     JOIN organizations ON organizations.id = organization_memberships.organization_id
     LEFT JOIN membership_roles ON membership_roles.organization_membership_id = organization_memberships.id
     LEFT JOIN roles ON roles.id = membership_roles.role_id
     LEFT JOIN role_permissions ON role_permissions.role_id = roles.id
     LEFT JOIN permissions ON permissions.id = role_permissions.permission_id
     WHERE organization_memberships.user_id = ? AND organization_memberships.status = 'active'
       AND organizations.status = 'active'
     GROUP BY organizations.id, organizations.name, organizations.slug ORDER BY organizations.name`, [userId]
  );
  // GROUP_CONCAT has a server-dependent length limit (1024 on common MySQL
  // installations). Never use its potentially truncated output for authority.
  const permissions = await permissionRows(userId, null, db);
  return result.rows.map((row) => ({ ...row, roles: list(row.roles),
    permissions: permissions.filter((item) => item.organization_id === row.id).map((item) => item.key) }));
}

async function getOrganizationAccess(userId, organizationId, db = pool) {
  const result = await db.query(
    `SELECT organizations.id, organizations.name, organizations.slug,
      GROUP_CONCAT(DISTINCT permissions.key ORDER BY permissions.key SEPARATOR ',') AS permissions
     FROM organization_memberships
     JOIN organizations ON organizations.id = organization_memberships.organization_id
     LEFT JOIN membership_roles ON membership_roles.organization_membership_id = organization_memberships.id
     LEFT JOIN role_permissions ON role_permissions.role_id = membership_roles.role_id
     LEFT JOIN permissions ON permissions.id = role_permissions.permission_id
     WHERE organization_memberships.user_id = ? AND organization_memberships.organization_id = ?
       AND organization_memberships.status = 'active' AND organizations.status = 'active'
     GROUP BY organizations.id, organizations.name, organizations.slug`, [userId, organizationId]
  );
  const row = result.rows[0];
  return row ? { ...row, permissions: (await permissionRows(userId, organizationId, db)).map((item) => item.key) } : null;
}

module.exports = { findLoginByEmail, createSession, recordLogin, findSession, revokeSession,
  revokeOtherSessions, revokeAllSessions, getPasswordHash, updatePassword, updateProfile,
  listOrganizations, getOrganizationAccess };

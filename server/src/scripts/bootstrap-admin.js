const { randomBytes } = require("node:crypto");
const { withTransaction } = require("../db/transaction");
const pool = require("../db/pool");
const { hashPassword } = require("../modules/auth/password");

const value = (name, fallback) => process.env[name]?.trim() || fallback;

async function main() {
  const username = value("BOOTSTRAP_USERNAME", "admin").toLowerCase();
  const displayName = value("BOOTSTRAP_FULL_NAME", "GymFlow Administrator");
  const email = value("BOOTSTRAP_EMAIL", "admin@gymflow.local").toLowerCase();
  const phone = value("BOOTSTRAP_PHONE", "03000000000");
  const organizationName = value("BOOTSTRAP_ORGANIZATION_NAME", "GymFlow");
  const organizationSlug = value("BOOTSTRAP_ORGANIZATION_SLUG", "gymflow").toLowerCase();
  const configuredPassword = process.env.BOOTSTRAP_PASSWORD;
  const password = configuredPassword || randomBytes(24).toString("base64url");
  if (password.length < 12 || password.length > 128) {
    throw new Error("BOOTSTRAP_PASSWORD must contain 12 to 128 characters.");
  }
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(organizationSlug)) {
    throw new Error("BOOTSTRAP_ORGANIZATION_SLUG must be a lowercase URL slug.");
  }

  const existing = await pool.query(`SELECT users.username, users.email, organizations.name
    FROM users
    JOIN organization_memberships ON organization_memberships.user_id = users.id
    JOIN organizations ON organizations.id = organization_memberships.organization_id
    JOIN membership_roles ON membership_roles.organization_membership_id = organization_memberships.id
    JOIN roles ON roles.id = membership_roles.role_id
    WHERE (users.email = ? OR users.username = ?)
      AND organizations.slug = ? AND roles.key = 'admin'`,
    [email, username, organizationSlug]);
  if (existing.rowCount) {
    process.stdout.write(`Admin ${existing.rows[0].username || existing.rows[0].email} already exists for ${existing.rows[0].name}; no changes made.\n`);
    return;
  }

  const passwordHash = await hashPassword(password);
  const created = await withTransaction(async (db) => {
    const collisions = await db.query(`SELECT
      EXISTS(SELECT 1 FROM users WHERE email = ? OR username = ?) AS user_exists,
      EXISTS(SELECT 1 FROM organizations WHERE slug = ?) AS slug_exists`,
    [email, username, organizationSlug]);
    if (collisions.rows[0].user_exists || collisions.rows[0].slug_exists) {
      throw new Error("Bootstrap username, email, or organization slug already belongs to another record.");
    }
    const orgRes = await db.query("INSERT INTO organizations (name, slug) VALUES (?, ?)",
      [organizationName, organizationSlug]);
    const organizationId = orgRes.insertId;
    const userRes = await db.query(`INSERT INTO users (username, email, display_name, phone, status)
      VALUES (?, ?, ?, ?, 'active')`, [username, email, displayName, phone]);
    const userId = userRes.insertId;
    await db.query("INSERT INTO user_credentials (user_id, password_hash) VALUES (?, ?)",
      [userId, passwordHash]);
    const membershipRes = await db.query(`INSERT INTO organization_memberships
      (organization_id, user_id, status, display_name_override, phone_override)
      VALUES (?, ?, 'active', ?, ?)`,
      [organizationId, userId, displayName, phone]);
    const membershipId = membershipRes.insertId;
    const roleRes = await db.query(`INSERT INTO roles
      (organization_id, \`key\`, name, description, is_system)
      VALUES (?, 'admin', 'Admin', 'Full organization access', TRUE)`,
      [organizationId]);
    const roleId = roleRes.insertId;
    await db.query(`INSERT INTO role_permissions (role_id, permission_id)
      SELECT ?, id FROM permissions`, [roleId]);
    await db.query("INSERT INTO membership_roles (organization_membership_id, role_id, organization_id) VALUES (?, ?, ?)",
      [membershipId, roleId, organizationId]);
    await db.query(`INSERT INTO accounting_ledgers
      (organization_id, code, name, ledger_type, account_category, system_key, is_system)
      VALUES (?, 'REV-MEMBERSHIP', 'Membership Revenue', 'revenue', 'income', 'membership_revenue', TRUE),
             (?, 'CASH-MAIN', 'Main Cash', 'cash', 'asset', 'main_cash', TRUE)`,
    [organizationId, organizationId]);
    return { username, email, organization: organizationName };
  });
  process.stdout.write(`Created admin ${created.username} (${created.email}) for ${created.organization}.\n`);
  if (!configuredPassword) process.stdout.write(`Generated password (shown once): ${password}\n`);
}

main().catch((error) => {
  process.stderr.write(`Bootstrap failed: ${error.message}\n`);
  process.exitCode = 1;
}).finally(() => pool.end());

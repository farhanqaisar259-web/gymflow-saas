const fs = require("node:fs");
const path = require("node:path");

function statements() {
  const filename = path.resolve(__dirname, "../../database/mysql/gymflow.sql");
  return fs.readFileSync(filename, "utf8")
    .split(/;\s*(?:\r?\n|$)/)
    .map((statement) => statement.trim())
    .filter(Boolean);
}

async function up(client) {
  for (const statement of statements()) await client.query(statement);
}

async function down(client) {
  await client.query("SET FOREIGN_KEY_CHECKS = 0");
  for (const table of [
    "game_results", "security_audit_logs", "attendance_check_ins", "member_subscriptions",
    "membership_plans", "gym_members", "products", "membership_roles",
    "organization_memberships", "role_permissions", "roles", "permissions",
    "user_sessions", "user_credentials", "users", "organizations",
  ]) {
    await client.query(`DROP TABLE IF EXISTS \`${table}\``);
  }
  await client.query("SET FOREIGN_KEY_CHECKS = 1");
}

module.exports = { up, down };

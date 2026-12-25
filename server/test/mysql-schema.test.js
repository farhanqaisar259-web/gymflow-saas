const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const sql = fs.readFileSync(path.resolve(__dirname, "../../database/mysql/gymflow.sql"), "utf8");
const migration = require("../migrations/001_mysql_schema");

test("phpMyAdmin schema contains every runtime table and the permission catalog", () => {
  for (const table of ["organizations", "users", "user_credentials", "user_sessions", "permissions",
    "roles", "role_permissions", "organization_memberships", "membership_roles", "products",
    "gym_members", "membership_plans", "member_subscriptions", "attendance_check_ins",
    "security_audit_logs", "accounting_ledgers", "accounting_voucher_sequences",
    "accounting_transactions", "accounting_vouchers", "accounting_transaction_entries",
    "admissions", "accounting_payments", "hr_departments", "game_results",
    "ai_conversations", "ai_messages"])
    assert.match(sql, new RegExp(`CREATE TABLE IF NOT EXISTS ${table}`));
  for (const permission of ["users.create", "roles.permissions_manage", "members.read",
    "attendance.check_in", "subscriptions.cancel", "admissions.create", "vouchers.reverse",
    "accounting.reports.export", "hr.departments.read", "hr.departments.status.manage"])
    assert.match(sql, new RegExp(permission.replace(".", "\\.")));
  assert.match(sql, /father_name VARCHAR\(150\)/);
  assert.match(sql, /father_name_override VARCHAR\(150\)/);
});

test("MySQL schema has no PostgreSQL dialect artifacts", () => {
  for (const pattern of [/\bSERIAL\b/i, /TIMESTAMPTZ/i, /JSONB/i, /gen_random_uuid/i,
    /ON CONFLICT/i, /ILIKE/i, /::[a-z]/i, /EXCLUDE USING/i]) assert.doesNotMatch(sql, pattern);
  assert.match(sql, /ENGINE=InnoDB/);
  assert.match(sql, /COLLATE=utf8mb4_unicode_ci/);
  assert.doesNotMatch(sql, /utf8mb4_0900_ai_ci/);
  assert.match(sql, /FOREIGN KEY/);
  assert.match(sql, /game_results_org_user_run_uq/);
  assert.match(sql, /game_results_leaderboard_idx/);
  assert.match(sql, /ai_conversations_org_user_updated_idx/);
  assert.match(sql, /ai_messages_org_user_request_uq/);
  assert.match(sql, /ai_messages_shape_chk/);
  assert.match(sql, /game_key IN \('reaction','memory','target-trainer','snake','runner','emoji-bounce'\)/);
});

test("migration executes the phpMyAdmin schema as its source of truth", async () => {
  const statements = [];
  await migration.up({ query: async (statement) => statements.push(statement) });
  assert.ok(statements.length >= 18);
  assert.ok(statements.some((statement) => statement.includes("CREATE TABLE IF NOT EXISTS users")));
  assert.ok(statements.some((statement) => statement.includes("INSERT IGNORE INTO permissions")));
});

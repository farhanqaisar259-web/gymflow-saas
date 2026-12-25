const { test } = require("node:test");
const assert = require("node:assert/strict");
const { buildConfig } = require("../src/config/env");
const errorHandler = require("../src/middleware/error-handler");
const { databaseTestsEnabled } = require("./helpers/test-database");
const { createApp } = require("../src/app");
const { ledgerCsv } = require("../src/modules/accounting/accounting.service");
const auth = require("../src/modules/auth/auth.repository");

test("malformed JSON and oversized ordinary bodies return safe 400/413, not 500", async () => {
  const server = createApp().listen(0, "127.0.0.1");
  await new Promise((resolve) => server.once("listening", resolve));
  try {
    for (const [body, status, code] of [['{"password":"private-test-input",', 400, "INVALID_JSON"], [JSON.stringify({ password: "x".repeat(110000) }), 413, "PAYLOAD_TOO_LARGE"]]) {
      const response = await fetch(`http://127.0.0.1:${server.address().port}/api/v1/auth/login`, { method: "POST", headers: { "Content-Type": "application/json" }, body });
      assert.equal(response.status, status);
      const result = await response.json(); assert.equal(result.error.code, code);
      assert.doesNotMatch(JSON.stringify(result), /private-test-input|stack|SyntaxError/);
    }
  } finally { await new Promise((resolve) => server.close(resolve)); }
});
test("unknown exceptions never log submitted secrets in any environment", (t) => {
  let logged = "", payload;
  t.mock.method(process.stderr, "write", (text) => { logged += text; return true; });
  const res = { locals: { requestId: "test" }, status: () => res, json: (value) => { payload = value; } };
  errorHandler(new Error("password=private token=private"), { method: "POST", originalUrl: "/api/test?token=private" }, res);
  assert.doesNotMatch(logged + JSON.stringify(payload), /password=|token=|private|stack/);
  assert.match(logged, /request_error/);
});
test("stale schema errors return an actionable migration response", (t) => {
  let logged = "", status, payload;
  t.mock.method(process.stderr, "write", (text) => { logged += text; return true; });
  const res = {
    locals: { requestId: "schema-test" },
    status: (value) => { status = value; return res; },
    json: (value) => { payload = value; },
  };

  errorHandler(
    { code: "ER_NO_SUCH_TABLE", message: "Table 'private_name' doesn't exist" },
    { method: "GET", originalUrl: "/api/v1/messages" },
    res,
  );

  assert.equal(status, 503);
  assert.equal(payload.error.code, "DATABASE_MIGRATION_REQUIRED");
  assert.match(payload.error.message, /pending database migration/i);
  assert.equal(payload.error.requestId, "schema-test");
  assert.doesNotMatch(logged + JSON.stringify(payload), /private_name/);
});
test("database TLS configuration is opt-in, certificate verified, and production password is required", () => {
  const base = { DB_HOST: "localhost", DB_USER: "test", DB_NAME: "gymflow_test_config" };
  assert.equal(buildConfig(base).databaseTls.enabled, false);
  assert.equal(buildConfig({ ...base, DB_SSL: "true", DB_SSL_CA_FILE: "test-ca.pem" }).databaseTls.caFile, "test-ca.pem");
  assert.throws(() => buildConfig({ ...base, DB_SSL: "yes" }), /DB_SSL/);
  assert.throws(() => buildConfig({ ...base, DB_SSL_CA_FILE: "test-ca.pem" }), /DB_SSL/);
  assert.throws(() => buildConfig({ ...base, NODE_ENV: "production", CLIENT_ORIGIN: "https://example.test" }), /DB_PASSWORD/);
});
test("destructive integration tests refuse production/shared databases even with RUN_DB_TESTS=true", () => {
  assert.equal(databaseTestsEnabled({}, "gymflow"), false);
  for (const environment of [
    { RUN_DB_TESTS: "true", NODE_ENV: "production", TEST_DB_NAME: "gymflow_test_x" },
    { RUN_DB_TESTS: "true", NODE_ENV: "test", TEST_DB_NAME: "gymflow" },
    { RUN_DB_TESTS: "true", NODE_ENV: "test", TEST_DB_NAME: "gymflow_test_other" },
  ]) assert.throws(() => databaseTestsEnabled(environment, "gymflow_test_x"), /Database tests require/);
  assert.equal(databaseTestsEnabled({ RUN_DB_TESTS: "true", NODE_ENV: "test", TEST_DB_NAME: "gymflow_test_x" }, "gymflow_test_x"), true);
});
test("accounting CSV neutralizes spreadsheet formula prefixes", () => {
  const text = ledgerCsv({ entries: [{ date: "2026-10-10", voucherNumber: "RV-1", voucherType: "RV",
    description: "\t=HYPERLINK(\"https://example.invalid\")", debit: 0, credit: 1, balance: -1 }] });
  assert.match(text, /'\t=HYPERLINK/); assert.match(text, /'-1\.00/);
});
test("permission authority is not truncated by GROUP_CONCAT length limits", async () => {
  const keys = Array.from({ length: 100 }, (_, i) => ({ organization_id: "org", key: `module_${i}.read_permission` }));
  let calls = 0;
  const db = { query: async () => ({ rows: ++calls === 1 ? [{ id: "org", permissions: "truncated" }] : keys }) };
  const result = await auth.getOrganizationAccess("user", "org", db);
  assert.equal(result.permissions.length, 100); assert.deepEqual(result.permissions, keys.map((row) => row.key));
});

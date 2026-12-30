const test = require("node:test");
const assert = require("node:assert/strict");
const config = require("../src/config/env");

test("superAdminEmails config includes default platform owner emails in lowercase", () => {
  assert.ok(Array.isArray(config.superAdminEmails));
  assert.ok(config.superAdminEmails.includes("farhanqaisar259@gmail.com"));
  assert.ok(config.superAdminEmails.includes("superadmin@gymflow.io"));
});

test("buildConfig parses custom SUPER_ADMIN_EMAILS cleanly", () => {
  const custom = config.buildConfig({
    ...process.env,
    NODE_ENV: "test",
    DB_USER: "root",
    DB_HOST: "localhost",
    DB_NAME: "gymflow",
    SESSION_SECRET: "x".repeat(32),
    SUPER_ADMIN_EMAILS: "Boss@Gym.io, Admin2@Gym.io ",
  });
  assert.deepEqual(custom.superAdminEmails, ["boss@gym.io", "admin2@gym.io"]);
});

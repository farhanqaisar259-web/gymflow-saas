const test = require("node:test");
const assert = require("node:assert/strict");
const users = require("../src/modules/users/users.validation");
const roles = require("../src/modules/roles/roles.validation");

const id = "123e4567-e89b-42d3-a456-426614174000";

test("direct staff creation validates all security-sensitive fields", () => {
  assert.deepEqual(users.validateCreate({ body: { displayName: "Ahmed Khan",
    fatherName: "Test Father", email: "AHMED@example.com", phone: "+92 300 1234567",
    password: "A secure password 123!", roleId: id, status: "active" } }).body.email,
  "ahmed@example.com");
  assert.throws(() => users.validateCreate({ body: { displayName: "", email: "bad",
    phone: "script", password: "short", roleId: "admin" } }), { code: "VALIDATION_ERROR" });
});

test("staff profile updates validate editable identity fields and reject mass assignment", () => {
  const result = users.validateUpdate({ params: { membershipId: id }, body: {
    displayName: "Ahmed Khan", fatherName: "Test Father", email: "NEW@example.com",
    phone: "03001234567", roleId: "attacker-controlled", status: "active",
    password: "must-not-be-accepted-here",
  } });
  assert.deepEqual(result.body, { displayName: "Ahmed Khan", fatherName: "Test Father",
    email: "new@example.com", phone: "03001234567" });
});

test("role permissions only accept catalog-shaped permission keys", () => {
  assert.deepEqual(roles.validatePermissions({ params: { roleId: id },
    body: { permissions: ["members.read", "members.read", "attendance.check_in"] } }).body.permissions,
  ["members.read", "attendance.check_in"]);
  assert.throws(() => roles.validatePermissions({ params: { roleId: id },
    body: { permissions: ["arbitrary-root-access"] } }), { code: "VALIDATION_ERROR" });
});

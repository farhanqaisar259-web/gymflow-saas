import test from "node:test";
import assert from "node:assert/strict";
import { validateUserForm } from "../src/features/users/userForm.validation.js";
import { validateRoleForm } from "../src/features/roles/roleForm.validation.js";

test("staff creation validates identity, contact, password, and role", () => {
  assert.deepEqual(validateUserForm({ displayName: "Ahmed", fatherName: "Test Father",
    email: "ahmed@example.com", phone: "+92 300 1234567",
    password: "A secure password 123!", roleId: "role", status: "active" },
  { creating: true }), {});
  const fields = validateUserForm({ displayName: "", fatherName: "", email: "bad", phone: "bad",
    password: "short", roleId: "", status: "" }, { creating: true });
  assert.deepEqual(Object.keys(fields).sort(), ["displayName", "email", "fatherName",
    "password", "phone", "roleId", "status"]);
});

test("role form rejects empty, unsafe, and oversized values", () => {
  assert.deepEqual(validateRoleForm({ name: "Receptionist", description: "Front desk" }), {});
  assert.ok(validateRoleForm({ name: "<script>", description: "" }).name);
  assert.ok(validateRoleForm({ name: "Valid", description: "x".repeat(501) }).description);
});

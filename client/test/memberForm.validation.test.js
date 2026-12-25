import test from "node:test";
import assert from "node:assert/strict";
import { today, validateMemberForm } from "../src/features/members/memberForm.validation.js";

function validForm() {
  return { firstName: "Amina", lastName: "Khan", email: "amina@example.test",
    joinedOn: today(), dateOfBirth: "1997-04-12" };
}

test("member form accepts valid required and optional fields", () => {
  assert.deepEqual(validateMemberForm(validForm()), {});
  assert.deepEqual(validateMemberForm({ ...validForm(), email: "", dateOfBirth: "" }), {});
});

test("member form flags missing names before submission", () => {
  const fields = validateMemberForm({ ...validForm(), firstName: "  ", lastName: "" });
  assert.equal(fields.firstName[0], "First name is required.");
  assert.equal(fields.lastName[0], "Last name is required.");
});

test("member form flags invalid email and dates before submission", () => {
  const fields = validateMemberForm({ ...validForm(), email: "invalid", joinedOn: "2099-01-01",
    dateOfBirth: "2099-01-01" });
  assert.ok(fields.email);
  assert.ok(fields.joinedOn);
  assert.ok(fields.dateOfBirth);
});

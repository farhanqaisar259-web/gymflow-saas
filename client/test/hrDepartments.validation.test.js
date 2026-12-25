import test from "node:test";
import assert from "node:assert/strict";
import { validateDepartmentForm } from
  "../src/features/hr/departments/departmentForm.validation.js";

test("department form accepts gym-specific department details", () => {
  assert.deepEqual(validateDepartmentForm({ code: "FITNESS_OPS",
    name: "Fitness Operations", description: "Trainers and gym floor operations" }), {});
});

test("department form requires a safe code and name and bounds description", () => {
  const fields = validateDepartmentForm({ code: "1 bad code", name: " ",
    description: "x".repeat(1001) });
  assert.ok(fields.code);
  assert.ok(fields.name);
  assert.ok(fields.description);
});

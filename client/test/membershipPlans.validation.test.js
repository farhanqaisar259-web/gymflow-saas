import test from "node:test";
import assert from "node:assert/strict";
import { validatePlanForm } from "../src/features/membership-plans/planForm.validation.js";

const valid = () => ({ name: "Basic", description: "Gym access", priceAmount: "49.00",
  currencyCode: "USD", durationDays: "30" });

test("plan form accepts valid commercial terms", () => {
  assert.deepEqual(validatePlanForm(valid()), {});
  assert.deepEqual(validatePlanForm({ ...valid(), priceAmount: "0" }), {});
});

test("plan form rejects invalid name, money, currency and duration", () => {
  const fields = validatePlanForm({ ...valid(), name: " ", priceAmount: "-1.00",
    currencyCode: "US", durationDays: "0" });
  for (const key of ["name", "priceAmount", "currencyCode", "durationDays"]) {
    assert.ok(fields[key], `${key} should be invalid`);
  }
  assert.ok(validatePlanForm({ ...valid(), priceAmount: "1.234" }).priceAmount);
  assert.ok(validatePlanForm({ ...valid(), durationDays: "3651" }).durationDays);
});

import test from "node:test";
import assert from "node:assert/strict";
import { admissionTotals, validateAdmission } from "../src/features/admissions/admission.validation.js";
import { validatePayment } from "../src/features/accounting/payment.validation.js";

test("admission preview calculates net charge, payment and outstanding", () => {
  assert.deepEqual(admissionTotals("10000", "1000", "0", "4000"), {
    gross: 10000, discount: 1000, additional: 0, net: 9000, paid: 4000, outstanding: 5000,
  });
});

test("admission validation rejects overpayment and requires its cash or bank ledger", () => {
  const plan = { id: "plan", priceAmount: 10000 };
  const base = { memberId: "member", planId: "plan", startOn: "2026-10-06",
    discountAmount: "0", additionalAmount: "0", paidAmount: "11000", paymentLedgerId: "" };
  const fields = validateAdmission(base, plan);
  assert.ok(fields.paidAmount);
  assert.ok(fields.paymentLedgerId);
});

test("payment validation enforces positive amount and current outstanding", () => {
  const base = { paymentDate: "2026-10-06", paymentLedgerId: "cash", amount: "6001" };
  assert.ok(validatePayment(base, 6000).amount);
  assert.deepEqual(validatePayment({ ...base, amount: "6000" }, 6000), {});
  assert.ok(validatePayment({ ...base, amount: "-1" }, 6000).amount);
});

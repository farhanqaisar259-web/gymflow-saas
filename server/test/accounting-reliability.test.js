const { test } = require("node:test");
const assert = require("node:assert/strict");
const pool = require("../src/db/pool");
const repository = require("../src/modules/accounting/accounting.repository");
const accounting = require("../src/modules/accounting/accounting.service");
const admissions = require("../src/modules/admissions/admissions.service");
const admissionRepository = require("../src/modules/admissions/admissions.repository");
const plans = require("../src/modules/membership-plans/plans.repository");
const subscriptions = require("../src/modules/subscriptions/subscriptions.repository");
const audit = require("../src/modules/audit/audit.repository");

function transaction(t) {
  const db = { beginTransaction: async () => {}, commit: async () => {}, rollback: async () => {}, release: () => {} };
  t.mock.method(pool, "connect", async () => db); return db;
}
test("filtered ledger balance cannot change authoritative current outstanding", async (t) => {
  t.mock.method(repository, "memberLedger", async () => ({ customer: null, membership: null, ledger: { id: "ledger" },
    opening: 0, currentOutstanding: 6000,
    rows: [{ transaction_id: "charge", debit_amount: 10000, credit_amount: 0 }] }));
  const result = await accounting.getMemberLedger({ organizationId: "org", memberId: "member", filters: { voucherType: "JV" } });
  assert.equal(result.closingBalance, 10000); assert.equal(result.currentOutstanding, 6000);
});
test("current balance query is tenant/ledger scoped and independent of date and voucher filters", async () => {
  const queries = [];
  const db = { query: async (sql, args) => {
    queries.push({ sql, args });
    if (sql.includes("FROM gym_members")) return { rows: [{ id: "member" }] };
    if (sql.includes("FROM admissions")) return { rows: [] };
    if (sql.includes("FROM accounting_ledgers")) return { rows: [{ id: "ledger" }] };
    if (sql.includes("SUM(debit_amount-credit_amount)")) return { rows: [{ balance: 6000 }] };
    if (sql.includes("AS balance")) return { rows: [{ balance: 0 }] };
    return { rows: [] };
  } };
  const result = await repository.memberLedger("org", "member", { startDate: "2026-01-01", voucherType: "JV" }, db);
  assert.equal(result.currentOutstanding, 6000);
  const balance = queries.find((item) => item.sql.includes("SUM(debit_amount-credit_amount)"));
  assert.deepEqual(balance.args, ["org", "ledger"]); assert.doesNotMatch(balance.sql, /transaction_date|voucher_type/);
});
test("admission rejects non-PKR accounting and already-expired periods before financial writes", async (t) => {
  transaction(t);
  t.mock.method(repository, "lockOrganization", async () => {});
  t.mock.method(admissionRepository, "findMember", async () => ({ id: "member", status: "active", joined_on: "2000-01-01" }));
  let currency = "USD";
  t.mock.method(plans, "findById", async () => ({ id: "plan", status: "active", price_amount: "1000", currency_code: currency, duration_days: 30 }));
  t.mock.method(subscriptions, "hasLiveForMember", async () => false);
  t.mock.method(accounting, "postTransaction", () => assert.fail("must not post"));
  const args = { organizationId: "org", actorUserId: "user", data: { memberId: "member", planId: "plan", startOn: "2020-01-01", discountAmount: "0", additionalAmount: "0", paidAmount: "0" } };
  await assert.rejects(() => admissions.create(args), (error) => { assert.ok(error.fields.planId); return true; });
  currency = "PKR";
  await assert.rejects(() => admissions.create(args), (error) => { assert.ok(error.fields.startOn); return true; });
});
test("admission cancellation reuses an existing receipt reversal, never reverses it twice", async (t) => {
  transaction(t);
  const admission = { id: "admission", status: "active", initial_receipt_transaction_id: "receipt", charge_transaction_id: "charge", member_id: "member", subscription_id: "subscription" };
  t.mock.method(admissionRepository, "find", async () => admission);
  t.mock.method(repository, "findTransaction", async () => ({ id: "receipt", status: "reversed" }));
  t.mock.method(repository, "findReversal", async () => ({ id: "prior-reversal" }));
  const reversed = [];
  t.mock.method(accounting, "reverseWithinTransaction", async ({ transactionId }) => { reversed.push(transactionId); return { reversal: { transactionId: "charge-reversal" } }; });
  t.mock.method(subscriptions, "cancel", async () => {});
  let cancellation;
  t.mock.method(admissionRepository, "cancel", async (...args) => { cancellation = args; });
  t.mock.method(audit, "record", async () => {});
  await admissions.cancel({ organizationId: "org", admissionId: "admission", actorUserId: "user", transactionDate: "2026-10-10", reason: "Test cancellation", idempotencyKey: "test-cancel" });
  assert.deepEqual(reversed, ["charge"]); assert.equal(cancellation[4], "prior-reversal");
});

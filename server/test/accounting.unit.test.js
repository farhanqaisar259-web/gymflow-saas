const test = require("node:test");
const assert = require("node:assert/strict");
const { validateBalancedTransaction } = require("../src/modules/accounting/accounting.service");
const { toCents, fromCents } = require("../src/modules/accounting/money");

test("money conversion uses exact cents", () => {
  assert.equal(toCents("10000.00"), 1000000);
  assert.equal(fromCents(600000), "6000.00");
  assert.throws(() => toCents("-1"), { code: "VALIDATION_ERROR" });
  assert.throws(() => toCents("1.001"), { code: "VALIDATION_ERROR" });
});

test("central posting validation accepts balanced double-entry transactions", () => {
  assert.deepEqual(validateBalancedTransaction([
    { ledgerId: "customer", debit: "10000.00", credit: "0" },
    { ledgerId: "revenue", debit: "0", credit: "10000.00" },
  ]), { debit: 1000000, credit: 1000000 });
});

test("central posting validation rejects unbalanced or ambiguous entries", () => {
  assert.throws(() => validateBalancedTransaction([
    { ledgerId: "customer", debit: "10000.00", credit: "0" },
    { ledgerId: "revenue", debit: "0", credit: "9999.00" },
  ]), { code: "VALIDATION_ERROR" });
  assert.throws(() => validateBalancedTransaction([
    { ledgerId: "customer", debit: "1.00", credit: "1.00" },
    { ledgerId: "revenue", debit: "0", credit: "1.00" },
  ]), { code: "VALIDATION_ERROR" });
});

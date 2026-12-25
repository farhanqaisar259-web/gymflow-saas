const test = require("node:test");
const assert = require("node:assert/strict");
const dates = require("../src/modules/subscriptions/subscription-dates");
const plans = require("../src/modules/membership-plans/plans.validation");

test("subscription dates use inclusive fixed-day periods", () => {
  assert.equal(dates.endOn("2026-01-31", 30), "2026-03-01");
  assert.equal(dates.renewalStartOn("2026-03-01", "2026-02-20"), "2026-03-02");
  assert.equal(dates.renewalStartOn("2026-03-01", "2026-04-01"), "2026-04-01");
  assert.equal(dates.validDate("2026-02-30"), false);
});

test("plan validation protects decimal pricing and bounded durations", () => {
  const body = (priceAmount, durationDays) => ({ body: { name: "Basic",
    priceAmount, currencyCode: "USD", durationDays } });
  assert.equal(plans.validateBody(body("49.00", 30)).body.priceAmount, "49.00");
  assert.throws(() => plans.validateBody(body("-1.00", 30)), { code: "VALIDATION_ERROR" });
  assert.throws(() => plans.validateBody(body("49.001", 30)), { code: "VALIDATION_ERROR" });
  assert.throws(() => plans.validateBody(body("49.00", 3651)), { code: "VALIDATION_ERROR" });
});

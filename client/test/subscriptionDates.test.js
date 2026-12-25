import test from "node:test";
import assert from "node:assert/strict";
import { endOn, renewalStartOn, today } from "../src/features/subscriptions/subscription-dates.js";
import { validateAssignmentStart } from "../src/features/subscriptions/subscriptionForm.validation.js";

test("fixed-day periods have inclusive end dates and contiguous renewals", () => {
  assert.equal(endOn("2026-01-31", 30), "2026-03-01");
  assert.equal(renewalStartOn("2026-03-01", "2026-02-20"), "2026-03-02");
  assert.equal(renewalStartOn("2026-03-01", "2026-04-01"), "2026-04-01");
});

test("assignment preview rejects dates before joining and already expired periods", () => {
  assert.ok(validateAssignmentStart("2026-01-01", "2026-02-01", 30));
  assert.ok(validateAssignmentStart("1900-01-01", "1900-01-01", 30));
  assert.ok(validateAssignmentStart("invalid", "2026-01-01", 30));
  assert.equal(validateAssignmentStart(today(), "2026-01-01", 3650), null);
});

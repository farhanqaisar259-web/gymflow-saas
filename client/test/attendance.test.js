import test from "node:test";
import assert from "node:assert/strict";
import { analyticsFilters, eligibilityMessage, formatBusinessDate, formatCheckInTime,
  reportPresetRange, validBusinessDate, validateReportRange } from "../src/features/attendance/attendance-format.js";

test("attendance dates use strict UTC business dates", () => {
  assert.equal(validBusinessDate("2024-02-29"), true);
  assert.equal(validBusinessDate("2025-02-29"), false);
  assert.equal(validBusinessDate("2025-02-30"), false);
  assert.equal(validBusinessDate("2025-01-01;DROP TABLE"), false);
  assert.equal(validBusinessDate("1899-12-31"), false);
  assert.match(formatBusinessDate("2024-02-29"), /2024/);
  assert.match(formatCheckInTime("2024-02-29T23:59:00.000Z"), /59.*UTC/);
});

test("eligibility feedback uses server-provided reason", () => {
  assert.equal(eligibilityMessage({ eligible: true }), "Eligible to check in today.");
  assert.equal(eligibilityMessage({ eligible: false, reason: "Membership expired." }),
    "Membership expired.");
  assert.equal(eligibilityMessage(null), "Check-in is unavailable.");
});

test("analytics range validation includes both UTC endpoints and caps the range", () => {
  assert.equal(validateReportRange("2026-10-01", "2026-10-01"), "");
  assert.equal(validateReportRange("2026-10-02", "2026-10-01"),
    "Start date must be on or before end date.");
  assert.equal(validateReportRange("2025-10-01", "2026-10-02"),
    "Analytics and exports support a maximum range of 366 calendar days.");
});

test("analytics quick ranges use UTC dates", () => {
  const today = new Date().toISOString().slice(0, 10);
  assert.deepEqual(reportPresetRange("today"), { startDate: today, endDate: today });
  assert.equal(Date.parse(`${reportPresetRange("7-days").endDate}T00:00:00Z`)
    - Date.parse(`${reportPresetRange("7-days").startDate}T00:00:00Z`), 6 * 86400000);
  assert.equal(reportPresetRange("month").startDate, `${today.slice(0, 7)}-01`);
});

test("analytics receives the same member filter as report records", () => {
  assert.deepEqual(analyticsFilters({
    start_date: "2026-10-01",
    end_date: "2026-10-03",
    search: "Alicia",
    page: "2",
    pageSize: "20",
  }), {
    start_date: "2026-10-01",
    end_date: "2026-10-03",
    search: "Alicia",
  });
});

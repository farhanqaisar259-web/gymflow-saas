const test = require("node:test");
const assert = require("node:assert/strict");
const { ValidationError } = require("../src/shared/errors");
const { serializeAttendanceCsv } = require("../src/modules/attendance/attendance.csv");
const { validateAnalytics, validateExport, validateReport } = require("../src/modules/attendance/attendance.validation");
const attendanceRepository = require("../src/modules/attendance/attendance.repository");
const attendanceService = require("../src/modules/attendance/attendance.service");

test("analytics and export filters validate dates and normalize member search", () => {
  const req = { query: { start_date: "2026-10-01", end_date: "2026-10-31", member: " Alicia " } };
  assert.deepEqual(validateAnalytics(req).query, {
    start_date: "2026-10-01", end_date: "2026-10-31", search: "Alicia",
  });
  assert.deepEqual(validateExport(req).query, validateAnalytics(req).query);
  assert.throws(() => validateAnalytics({ query: { start_date: "2026-10-31", end_date: "2026-10-01" } }), ValidationError);
  assert.throws(() => validateExport({ query: { start_date: "2025-10-01", end_date: "2026-10-02" } }), ValidationError);
  assert.throws(() => validateAnalytics({ query: { start_date: "2026-02-30", end_date: "2026-03-01" } }), ValidationError);
});

test("paginated attendance reports reject ranges beyond 366 calendar days", () => {
  assert.throws(() => validateReport({ query: {
    start_date: "2025-10-01", end_date: "2026-10-02",
  } }), ValidationError);
  assert.doesNotThrow(() => validateReport({ query: {
    start_date: "2025-10-03", end_date: "2026-10-03",
  } }));
});

test("attendance CSV quotes fields and neutralizes spreadsheet formulas", () => {
  const csv = serializeAttendanceCsv([{
    business_date: "2026-10-01",
    check_in_time: "08:12:33",
    member_number: "1001",
    member_name: '=HYPERLINK("https://example.invalid")',
  }]);
  assert.match(csv, /^"Date","Check-in Time \(UTC\)","Member Number","Member Name"\r\n/);
  assert.match(csv, /"'=HYPERLINK/);
  assert.doesNotMatch(csv, /,"=HYPERLINK/);
  for (const prefix of ["+SUM(1,1)", "-2+2", "@SUM(1,1)", " =1+1"]) {
    const safe = serializeAttendanceCsv([{
      business_date: "2026-10-01", check_in_time: "08:12:33",
      member_number: "1002", member_name: prefix,
    }]);
    assert.match(safe, /,"'/);
  }
});

test("attendance export rejects record sets above the server limit", async () => {
  const getExportRecords = attendanceRepository.getExportRecords;
  attendanceRepository.getExportRecords = async () => Array.from({ length: 10001 }, () => ({}));
  try {
    await assert.rejects(attendanceService.exportAttendance({
      organizationId: "00000000-0000-4000-8000-000000000001",
      query: { start_date: "2026-10-01", end_date: "2026-10-01", search: "" },
    }), ValidationError);
  } finally {
    attendanceRepository.getExportRecords = getExportRecords;
  }
});

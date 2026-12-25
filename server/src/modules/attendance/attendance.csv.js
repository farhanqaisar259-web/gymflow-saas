const MAX_EXPORT_RECORDS = 10000;

function cell(value) {
  let text = String(value ?? "");
  if (/^[\u0000-\u0020]*[=+\-@]/.test(text)) text = `'${text}`;
  return `"${text.replace(/"/g, '""')}"`;
}

function serializeAttendanceCsv(records) {
  const rows = [["Date", "Check-in Time (UTC)", "Member Number", "Member Name"],
    ...records.map((record) => [record.business_date, record.check_in_time,
      record.member_number, record.member_name])];
  return `${rows.map((row) => row.map(cell).join(",")).join("\r\n")}\r\n`;
}

module.exports = { MAX_EXPORT_RECORDS, serializeAttendanceCsv };
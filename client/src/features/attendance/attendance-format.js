export function validBusinessDate(value) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const year = Number(value.slice(0, 4));
  if (year < 1900 || year > 9990) return false;
  const parsed = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}

export function utcToday() {
  return new Date().toISOString().slice(0, 10);
}

export function defaultReportRange() {
  const end = utcToday();
  const start = new Date(`${end}T00:00:00.000Z`);
  start.setUTCDate(start.getUTCDate() - 30);
  return { startDate: start.toISOString().slice(0, 10), endDate: end };
}

export function validateReportRange(startDate, endDate) {
  if (!validBusinessDate(startDate)) return "Enter a valid start date from 1900 onward.";
  if (!validBusinessDate(endDate)) return "Enter a valid end date from 1900 onward.";
  if (startDate > endDate) return "Start date must be on or before end date.";
  const days = (Date.parse(`${endDate}T00:00:00.000Z`)
    - Date.parse(`${startDate}T00:00:00.000Z`)) / 86400000 + 1;
  if (days > 366) return "Analytics and exports support a maximum range of 366 calendar days.";
  return "";
}

export function reportPresetRange(preset) {
  const endDate = utcToday();
  const start = new Date(`${endDate}T00:00:00.000Z`);
  if (preset === "7-days") start.setUTCDate(start.getUTCDate() - 6);
  if (preset === "30-days") start.setUTCDate(start.getUTCDate() - 29);
  if (preset === "month") start.setUTCDate(1);
  return { startDate: start.toISOString().slice(0, 10), endDate };
}

export function analyticsFilters(reportQuery) {
  return {
    start_date: reportQuery.start_date,
    end_date: reportQuery.end_date,
    search: reportQuery.search,
  };
}

export function formatBusinessDate(value) {
  return new Date(`${value}T00:00:00.000Z`).toLocaleDateString(undefined,
    { dateStyle: "medium", timeZone: "UTC" });
}

export function formatCheckInTime(value) {
  return new Date(value).toLocaleTimeString(undefined,
    { hour: "numeric", minute: "2-digit", timeZone: "UTC", timeZoneName: "short" });
}

export function eligibilityMessage(data) {
  return data?.eligible ? "Eligible to check in today." : data?.reason || "Check-in is unavailable.";
}

import { endOn, today } from "./subscription-dates.js";

export function validDate(value) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const year = Number(value.slice(0, 4));
  if (year < 1900 || year > 9990) return false;
  const parsed = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}

export function validateAssignmentStart(startOn, joinedOn, durationDays) {
  if (!validDate(startOn)) return "Enter a valid start date.";
  if (startOn < joinedOn) return "Start date cannot precede the member's joined date.";
  if (durationDays && endOn(startOn, durationDays) < today()) {
    return "A new subscription must not already be expired.";
  }
  return null;
}

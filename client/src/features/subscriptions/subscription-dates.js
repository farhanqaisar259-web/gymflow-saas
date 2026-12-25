export function today() {
  return new Date().toISOString().slice(0, 10);
}

export function addDays(value, days) {
  const date = new Date(`${value}T00:00:00.000Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

export function endOn(startOn, durationDays) {
  return addDays(startOn, durationDays - 1);
}

export function renewalStartOn(previousEndOn, currentDate = today()) {
  const nextDay = addDays(previousEndOn, 1);
  return nextDay > currentDate ? nextDay : currentDate;
}

export function formatDate(value) {
  if (!value) return "Not available";
  return new Date(`${value}T00:00:00`).toLocaleDateString(undefined, { dateStyle: "medium" });
}

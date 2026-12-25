function validDate(value) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const year = Number(value.slice(0, 4));
  if (year < 1900 || year > 9990) return false;
  const parsed = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}

function today() {
  return new Date().toISOString().slice(0, 10);
}

function addDays(value, days) {
  const date = new Date(`${value}T00:00:00.000Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

function endOn(startOn, durationDays) {
  return addDays(startOn, durationDays - 1);
}

function renewalStartOn(previousEndOn, currentDate = today()) {
  const nextDay = addDays(previousEndOn, 1);
  return nextDay > currentDate ? nextDay : currentDate;
}

module.exports = { validDate, today, addDays, endOn, renewalStartOn };

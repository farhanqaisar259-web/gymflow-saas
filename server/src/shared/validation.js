const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function normalizeEmail(value) {
  return typeof value === "string" ? value.trim().toLowerCase() : "";
}

function validEmail(value) {
  return value.length <= 320 && emailPattern.test(value);
}

function validUuid(value) {
  return typeof value === "string" && uuidPattern.test(value);
}

function validId(value) {
  return positiveInteger(value) !== null;
}

function positiveInteger(value, maximum = Number.MAX_SAFE_INTEGER) {
  const text = String(value ?? "");
  if (!/^[1-9]\d*$/.test(text)) return null;
  const number = Number(text);
  return Number.isSafeInteger(number) && number <= maximum ? number : null;
}

function validatePassword(value) {
  if (typeof value !== "string") return "Password is required.";
  if (value.length < 12) return "Password must contain at least 12 characters.";
  if (value.length > 128) return "Password must contain no more than 128 characters.";
  return null;
}

module.exports = { normalizeEmail, validEmail, validUuid, validId, positiveInteger, validatePassword };

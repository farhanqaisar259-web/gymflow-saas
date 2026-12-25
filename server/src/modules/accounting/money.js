const { ValidationError } = require("../../shared/errors");

function toCents(value, field = "amount", { allowZero = true } = {}) {
  const text = typeof value === "number" || typeof value === "string" ? String(value).trim() : "";
  if (!/^(0|[1-9]\d{0,11})(\.\d{1,2})?$/.test(text)) {
    throw new ValidationError({ [field]: ["Enter a non-negative amount with up to two decimal places."] });
  }
  const [whole, fraction = ""] = text.split(".");
  const cents = Number(whole) * 100 + Number(fraction.padEnd(2, "0"));
  if (!Number.isSafeInteger(cents) || (!allowZero && cents === 0)) {
    throw new ValidationError({ [field]: [allowZero ? "Enter a valid amount." : "Amount must be greater than zero."] });
  }
  return cents;
}

function fromCents(cents) {
  return (cents / 100).toFixed(2);
}

module.exports = { toCents, fromCents };

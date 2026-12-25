export function validatePlanForm(form) {
  const fields = {};
  const name = form.name.trim();
  const description = form.description.trim();
  const priceAmount = form.priceAmount.trim();
  const currencyCode = form.currencyCode.trim().toUpperCase();
  const durationDays = String(form.durationDays);
  if (!name) fields.name = ["Plan name is required."];
  else if (name.length > 120) fields.name = ["Plan name must be 120 characters or fewer."];
  if (description.length > 1000) fields.description = ["Description must be 1,000 characters or fewer."];
  if (!/^(0|[1-9]\d{0,9})(\.\d{1,2})?$/.test(priceAmount)) {
    fields.priceAmount = ["Enter a non-negative price with up to two decimal places."];
  }
  if (!/^[A-Z]{3}$/.test(currencyCode)) fields.currencyCode = ["Enter a three-letter currency code."];
  if (!/^[1-9]\d*$/.test(durationDays) || Number(durationDays) > 3650) {
    fields.durationDays = ["Duration must be between 1 and 3,650 days."];
  }
  return fields;
}

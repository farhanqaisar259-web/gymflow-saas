const { ValidationError } = require("../../shared/errors");
const { positiveInteger } = require("../../shared/validation");
const { validDate, today } = require("../subscriptions/subscription-dates");
const { toCents } = require("../accounting/money");

function uuid(value, field) {
  const id = positiveInteger(value);
  if (!id) throw new ValidationError({ [field]: [`${field} must be a valid ID.`] });
  return id;
}

function idempotency(req) {
  const key = req.get("idempotency-key")?.trim() || "";
  if (!/^[A-Za-z0-9_-]{8,100}$/.test(key)) {
    throw new ValidationError({ idempotencyKey: ["Provide an Idempotency-Key of 8 to 100 safe characters."] });
  }
  return key;
}

function validateCreate(req) {
  const fields = {};
  const memberId = positiveInteger(req.body?.memberId);
  const planId = positiveInteger(req.body?.planId);
  const startOn = req.body?.startOn;
  const admissionDate = req.body?.admissionDate || today();
  const discountAmount = req.body?.discountAmount ?? "0";
  const additionalAmount = req.body?.additionalAmount ?? "0";
  const paidAmount = req.body?.paidAmount ?? "0";
  const paymentLedgerId = req.body?.paymentLedgerId ? positiveInteger(req.body.paymentLedgerId) : null;
  const notes = typeof req.body?.notes === "string" ? req.body.notes.trim() : "";
  const referenceNumber = typeof req.body?.referenceNumber === "string" ? req.body.referenceNumber.trim() : "";
  if (!memberId) fields.memberId = ["Select a valid customer."];
  if (!planId) fields.planId = ["Select a valid membership plan."];
  if (!validDate(startOn)) fields.startOn = ["Enter a valid start date."];
  if (!validDate(admissionDate)) fields.admissionDate = ["Enter a valid admission date."];
  for (const [field, amount] of Object.entries({ discountAmount, additionalAmount, paidAmount })) {
    try { toCents(amount, field); } catch (error) { fields[field] = error.fields[field]; }
  }
  if (Number(paidAmount) > 0 && !paymentLedgerId) {
    fields.paymentLedgerId = ["Select a cash or bank ledger for the immediate payment."];
  }
  if (notes.length > 1000) fields.notes = ["Notes must be 1,000 characters or fewer."];
  if (referenceNumber.length > 100) fields.referenceNumber = ["Reference must be 100 characters or fewer."];
  if (Object.keys(fields).length) throw new ValidationError(fields);
  return { body: { memberId, planId, startOn, admissionDate,
    discountAmount: String(discountAmount), additionalAmount: String(additionalAmount),
    paidAmount: String(paidAmount), paymentLedgerId: paymentLedgerId || null,
    notes: notes || null, referenceNumber: referenceNumber || null },
  idempotencyKey: idempotency(req) };
}

function validateId(req) { return { params: { admissionId: uuid(req.params.admissionId, "admissionId") } }; }

function validateCancel(req) {
  const reason = typeof req.body?.reason === "string" ? req.body.reason.trim() : "";
  if (!reason || reason.length > 500) throw new ValidationError({ reason: ["Provide a cancellation reason of 500 characters or fewer."] });
  return { ...validateId(req), body: { reason }, idempotencyKey: idempotency(req) };
}

function validateList(req) {
  const startDate = req.query.startDate || "";
  const endDate = req.query.endDate || "";
  const memberId = req.query.memberId ? positiveInteger(req.query.memberId) : "";
  const fields = {};
  if (startDate && !validDate(startDate)) fields.startDate = ["Enter a valid start date."];
  if (endDate && !validDate(endDate)) fields.endDate = ["Enter a valid end date."];
  if (req.query.memberId && !memberId) fields.memberId = ["Select a valid customer."];
  if (startDate && endDate && startDate > endDate) fields.startDate = ["Start date must precede end date."];
  if (Object.keys(fields).length) throw new ValidationError(fields);
  return { query: { startDate, endDate, memberId } };
}

module.exports = { validateCreate, validateId, validateCancel, validateList, idempotency };

const { ValidationError } = require("../../shared/errors");
const { positiveInteger: parsePositiveInt } = require("../../shared/validation");

const statuses = new Set(["active", "inactive"]);
const sortFields = new Set(["name", "price_amount", "duration_days", "created_at"]);

function requirePlanId(value) {
  const id = parsePositiveInt(value);
  if (!id) throw new ValidationError({ planId: ["Plan ID must be a valid ID."] });
  return id;
}

function positiveInteger(value, maximum) {
  const text = String(value ?? "");
  if (!/^[1-9]\d*$/.test(text)) return null;
  const number = Number(text);
  return Number.isSafeInteger(number) && number <= maximum ? number : null;
}

function validateList(req) {
  const fields = {};
  const page = positiveInteger(req.query.page ?? 1, 1000000);
  const pageSize = positiveInteger(req.query.pageSize ?? 20, 100);
  const search = typeof req.query.search === "string" ? req.query.search.trim() : "";
  const status = typeof req.query.status === "string" ? req.query.status : "";
  const sort = typeof req.query.sort === "string" ? req.query.sort : "created_at";
  const order = typeof req.query.order === "string" ? req.query.order.toLowerCase() : "desc";
  if (!page) fields.page = ["Page must be between 1 and 1,000,000."];
  if (!pageSize) fields.pageSize = ["Page size must be between 1 and 100."];
  if (search.length > 100) fields.search = ["Search must be 100 characters or fewer."];
  if (status && !statuses.has(status)) fields.status = ["Select a valid plan status."];
  if (!sortFields.has(sort)) fields.sort = ["Unsupported sort field."];
  if (!["asc", "desc"].includes(order)) fields.order = ["Order must be asc or desc."];
  if (Object.keys(fields).length) throw new ValidationError(fields);
  return { query: { page, pageSize, search, status, sort, order } };
}

function validateBody(req) {
  const body = req.body;
  const fields = {};
  const name = typeof body?.name === "string" ? body.name.trim() : "";
  const description = typeof body?.description === "string" ? body.description.trim() : "";
  const priceAmount = typeof body?.priceAmount === "string" ? body.priceAmount.trim() : "";
  const currencyCode = typeof body?.currencyCode === "string" ? body.currencyCode.trim().toUpperCase() : "";
  const durationDays = positiveInteger(body?.durationDays, 3650);
  if (!name) fields.name = ["Plan name is required."];
  else if (name.length > 120) fields.name = ["Plan name must be 120 characters or fewer."];
  if (description.length > 1000) fields.description = ["Description must be 1,000 characters or fewer."];
  if (!/^(0|[1-9]\d{0,9})(\.\d{1,2})?$/.test(priceAmount)) {
    fields.priceAmount = ["Price must be a non-negative amount with up to two decimal places."];
  }
  if (!/^[A-Z]{3}$/.test(currencyCode)) {
    fields.currencyCode = ["Enter a three-letter currency code."];
  }
  if (!durationDays) fields.durationDays = ["Duration must be between 1 and 3,650 days."];
  if (Object.keys(fields).length) throw new ValidationError(fields);
  return { body: { name, description: description || null, priceAmount, currencyCode, durationDays } };
}

function validateUpdate(req) {
  return { params: { planId: requirePlanId(req.params.planId) }, ...validateBody(req) };
}

function validatePlanId(req) {
  return { params: { planId: requirePlanId(req.params.planId) } };
}

function validateStatus(req) {
  const status = typeof req.body?.status === "string" ? req.body.status : "";
  if (!statuses.has(status)) throw new ValidationError({ status: ["Status must be active or inactive."] });
  return { params: { planId: requirePlanId(req.params.planId) }, body: { status } };
}

module.exports = { validateList, validateBody, validateUpdate, validatePlanId, validateStatus };

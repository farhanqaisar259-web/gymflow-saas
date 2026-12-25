const { ValidationError } = require("../../shared/errors");
const { positiveInteger } = require("../../shared/validation");
const { validDate } = require("./subscription-dates");

function parseId(value, field, label) {
  const id = positiveInteger(value);
  if (!id) throw new ValidationError({ [field]: [`${label} must be a valid ID.`] });
  return id;
}

function params(req, includeSubscription = false) {
  return {
    memberId: parseId(req.params.memberId, "memberId", "Member ID"),
    ...(includeSubscription
      ? { subscriptionId: parseId(req.params.subscriptionId, "subscriptionId", "Subscription ID") }
      : {}),
  };
}

function validateList(req) {
  const pageText = String(req.query.page ?? "1");
  const pageSizeText = String(req.query.pageSize ?? "5");
  const page = /^[1-9]\d*$/.test(pageText) ? Number(pageText) : 0;
  const pageSize = /^[1-9]\d*$/.test(pageSizeText) ? Number(pageSizeText) : 0;
  const fields = {};
  if (!Number.isSafeInteger(page) || page > 1000000 || page < 1) {
    fields.page = ["Page must be between 1 and 1,000,000."];
  }
  if (!Number.isSafeInteger(pageSize) || pageSize > 100 || pageSize < 1) {
    fields.pageSize = ["Page size must be between 1 and 100."];
  }
  if (Object.keys(fields).length) throw new ValidationError(fields);
  return { params: params(req), query: { page, pageSize } };
}

function validateDetail(req) {
  return { params: params(req, true) };
}

function validateAssign(req) {
  const fields = {};
  const planId = positiveInteger(req.body?.planId);
  const startOn = req.body?.startOn;
  if (!planId) fields.planId = ["Select a valid plan."];
  if (!validDate(startOn)) fields.startOn = ["Enter a valid start date from 1900 onward."];
  if (Object.keys(fields).length) throw new ValidationError(fields);
  return { params: params(req), body: { planId, startOn } };
}

function validateRenew(req) {
  const planId = positiveInteger(req.body?.planId);
  if (!planId) throw new ValidationError({ planId: ["Select a valid plan."] });
  return { params: params(req, true), body: { planId } };
}

module.exports = { validateList, validateDetail, validateAssign, validateRenew };

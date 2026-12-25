const { ValidationError } = require("../../shared/errors");
const { positiveInteger } = require("../../shared/validation");

const statuses = new Set(["active", "inactive"]);
const sortFields = new Set(["name", "code", "created_at"]);

function departmentId(value) {
  const id = positiveInteger(value);
  if (!id) {
    throw new ValidationError({ departmentId: ["Department ID must be a valid ID."] });
  }
  return id;
}

function validateList(req) {
  const fields = {};
  const page = positiveInteger(req.query.page ?? 1, 1000000);
  const pageSize = positiveInteger(req.query.pageSize ?? 20, 100);
  const search = typeof req.query.search === "string" ? req.query.search.trim() : "";
  const status = typeof req.query.status === "string" ? req.query.status : "";
  const sort = typeof req.query.sort === "string" ? req.query.sort : "name";
  const order = typeof req.query.order === "string" ? req.query.order.toLowerCase() : "asc";
  if (!page) fields.page = ["Page must be between 1 and 1,000,000."];
  if (!pageSize) fields.pageSize = ["Page size must be between 1 and 100."];
  if (search.length > 100) fields.search = ["Search must be 100 characters or fewer."];
  if (status && !statuses.has(status)) fields.status = ["Select a valid department status."];
  if (!sortFields.has(sort)) fields.sort = ["Unsupported sort field."];
  if (!["asc", "desc"].includes(order)) fields.order = ["Order must be asc or desc."];
  if (Object.keys(fields).length) throw new ValidationError(fields);
  return { query: { page, pageSize, search, status, sort, order } };
}

function validateBody(req) {
  const body = req.body;
  const fields = {};
  const code = typeof body?.code === "string" ? body.code.trim().toUpperCase() : "";
  const name = typeof body?.name === "string" ? body.name.trim() : "";
  const description = typeof body?.description === "string" ? body.description.trim() : "";
  if (!code) fields.code = ["Department code is required."];
  else if (!/^[A-Z][A-Z0-9_-]{1,29}$/.test(code)) {
    fields.code = ["Use 2 to 30 uppercase letters, numbers, hyphens, or underscores, starting with a letter."];
  }
  if (!name) fields.name = ["Department name is required."];
  else if (name.length > 120) fields.name = ["Department name must be 120 characters or fewer."];
  if (description.length > 1000) {
    fields.description = ["Description must be 1,000 characters or fewer."];
  }
  if (Object.keys(fields).length) throw new ValidationError(fields);
  return { body: { code, name, description: description || null } };
}

function validateId(req) {
  return { params: { departmentId: departmentId(req.params.departmentId) } };
}

function validateUpdate(req) {
  return { params: { departmentId: departmentId(req.params.departmentId) },
    ...validateBody(req) };
}

function validateStatus(req) {
  const status = typeof req.body?.status === "string" ? req.body.status : "";
  if (!statuses.has(status)) {
    throw new ValidationError({ status: ["Status must be active or inactive."] });
  }
  return { params: { departmentId: departmentId(req.params.departmentId) }, body: { status } };
}

module.exports = { validateList, validateBody, validateId, validateUpdate, validateStatus };

const { ValidationError } = require("../../shared/errors");
const { normalizeEmail, validEmail, validId, positiveInteger, validatePassword } = require("../../shared/validation");

const statuses = new Set(["active", "suspended"]);
const parseId = (value, field) => {
  const id = positiveInteger(value);
  if (!id) throw new ValidationError({ [field]: [`${field} must be a valid ID.`] });
  return id;
};

function profile(body, { passwordRequired = false, roleRequired = false, statusRequired = false } = {}) {
  const fields = {};
  const displayName = typeof body?.displayName === "string" ? body.displayName.trim() : "";
  const fatherName = typeof body?.fatherName === "string" ? body.fatherName.trim() : "";
  const phone = typeof body?.phone === "string" ? body.phone.trim() : "";
  const email = normalizeEmail(body?.email);
  const password = typeof body?.password === "string" ? body.password : "";
  const roleId = positiveInteger(body?.roleId) ?? "";
  const status = typeof body?.status === "string" ? body.status : "";
  if (!displayName) fields.displayName = ["Full name is required."];
  else if (displayName.length > 150) fields.displayName = ["Full name must be 150 characters or fewer."];
  if (!fatherName) fields.fatherName = ["Father name is required."];
  else if (fatherName.length > 150) fields.fatherName = ["Father name must be 150 characters or fewer."];
  if (phone && (phone.length > 40 || !/^\+?[0-9 ()-]{7,40}$/.test(phone))) {
    fields.phone = ["Enter a valid phone number."];
  }
  if (!validEmail(email)) fields.email = ["Enter a valid email address."];
  if (passwordRequired || password) {
    const error = validatePassword(password);
    if (error) fields.password = [error];
  }
  if (roleRequired && !validId(roleId)) fields.roleId = ["Select a valid role."];
  if (statusRequired && !statuses.has(status)) fields.status = ["Status must be active or inactive."];
  if (Object.keys(fields).length) throw new ValidationError(fields);
  return { displayName, fatherName, phone: phone || null, email, password, roleId, status };
}

function validateList(req) {
  const fields = {};
  const page = positiveInteger(req.query.page ?? 1, 1000000);
  const pageSize = positiveInteger(req.query.pageSize ?? 20, 100);
  const search = typeof req.query.search === "string" ? req.query.search.trim() : "";
  const status = typeof req.query.status === "string" ? req.query.status : "";
  const roleIdRaw = req.query.roleId !== undefined && req.query.roleId !== "" ? positiveInteger(req.query.roleId) : "";
  if (!page) fields.page = ["Page must be between 1 and 1,000,000."];
  if (!pageSize) fields.pageSize = ["Page size must be between 1 and 100."];
  if (search.length > 100) fields.search = ["Search must be 100 characters or fewer."];
  if (status && !statuses.has(status)) fields.status = ["Unsupported account status."];
  if (req.query.roleId && !roleIdRaw) fields.roleId = ["Select a valid role."];
  if (Object.keys(fields).length) throw new ValidationError(fields);
  return { query: { page, pageSize, search, status, roleId: roleIdRaw } };
}

function validateCreate(req) {
  const data = profile(req.body, { passwordRequired: true, roleRequired: true, statusRequired: true });
  return { body: data };
}

function membership(req) {
  return { membershipId: parseId(req.params.membershipId, "membershipId") };
}

function validateUpdate(req) {
  const data = profile(req.body);
  return { params: membership(req), body: { displayName: data.displayName,
    fatherName: data.fatherName, email: data.email, phone: data.phone } };
}

function validateStatus(req) {
  const status = typeof req.body?.status === "string" ? req.body.status : "";
  if (!statuses.has(status)) throw new ValidationError({ status: ["Status must be active or suspended."] });
  return { params: membership(req), body: { status } };
}

function validateRole(req) {
  return { params: membership(req), body: { roleId: parseId(req.body?.roleId, "roleId") } };
}

function validatePasswordReset(req) {
  const password = typeof req.body?.password === "string" ? req.body.password : "";
  const error = validatePassword(password);
  if (error) throw new ValidationError({ password: [error] });
  return { params: membership(req), body: { password } };
}

module.exports = { validateList, validateCreate, validateUpdate, validateStatus,
  validateRole, validatePasswordReset, validateMembership: (req) => ({ params: membership(req) }) };

const { ValidationError } = require("../../shared/errors");
const { normalizeEmail, validEmail, positiveInteger } = require("../../shared/validation");

const statuses = new Set(["active", "inactive", "archived"]);
const sortFields = new Set(["member_number", "name", "status", "joined_on", "created_at"]);

function requireMemberId(value) {
  const id = positiveInteger(value);
  if (!id) throw new ValidationError({ memberId: ["Member ID must be a valid ID."] });
  return id;
}

function validDate(value) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  if (Number(value.slice(0, 4)) < 1900) return false;
  const parsed = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}

function today() {
  return new Date().toISOString().slice(0, 10);
}

function optionalText(body, key, maximum, fields, label) {
  const value = typeof body?.[key] === "string" ? body[key].trim() : "";
  if (value.length > maximum) fields[key] = [`${label} must be ${maximum.toLocaleString()} characters or fewer.`];
  return value || null;
}

function memberBody(body, { defaultJoinedOn = false } = {}) {
  const fields = {};
  const firstName = typeof body?.firstName === "string" ? body.firstName.trim() : "";
  const lastName = typeof body?.lastName === "string" ? body.lastName.trim() : "";
  const email = normalizeEmail(body?.email);
  const phone = optionalText(body, "phone", 40, fields, "Phone number");
  const dateOfBirth = optionalText(body, "dateOfBirth", 10, fields, "Date of birth");
  const joinedOn = typeof body?.joinedOn === "string" && body.joinedOn.trim()
    ? body.joinedOn.trim()
    : defaultJoinedOn ? today() : "";
  const emergencyContactName = optionalText(
    body, "emergencyContactName", 150, fields, "Emergency contact name"
  );
  const emergencyContactPhone = optionalText(
    body, "emergencyContactPhone", 40, fields, "Emergency contact phone"
  );
  const notes = optionalText(body, "notes", 2000, fields, "Notes");

  if (!firstName) fields.firstName = ["First name is required."];
  else if (firstName.length > 100) fields.firstName = ["First name must be 100 characters or fewer."];
  if (!lastName) fields.lastName = ["Last name is required."];
  else if (lastName.length > 100) fields.lastName = ["Last name must be 100 characters or fewer."];
  if (email && !validEmail(email)) fields.email = ["Enter a valid email address."];
  if (dateOfBirth && (!validDate(dateOfBirth) || dateOfBirth > today())) {
    fields.dateOfBirth = ["Date of birth must be a valid date that is not in the future."];
  }
  if (!validDate(joinedOn) || joinedOn > today()) {
    fields.joinedOn = ["Joined date must be a valid date that is not in the future."];
  }
  if (Object.keys(fields).length) throw new ValidationError(fields);

  return {
    firstName,
    lastName,
    email: email || null,
    phone,
    dateOfBirth,
    emergencyContactName,
    emergencyContactPhone,
    notes,
    joinedOn,
  };
}

function validateList(req) {
  const fields = {};
  const page = positiveInteger(req.query.page ?? 1, 1000000);
  const pageSize = positiveInteger(req.query.pageSize ?? 20, 100);
  const search = typeof req.query.search === "string" ? req.query.search.trim() : "";
  const status = typeof req.query.status === "string" ? req.query.status : "";
  const sort = typeof req.query.sort === "string" ? req.query.sort : "created_at";
  const order = String(req.query.order || "desc").toLowerCase();

  if (!page) fields.page = ["Page must be between 1 and 1,000,000."];
  if (!pageSize) {
    fields.pageSize = ["Page size must be between 1 and 100."];
  }
  if (search.length > 100) fields.search = ["Search must be 100 characters or fewer."];
  if (status && !statuses.has(status)) fields.status = ["Select a valid member status."];
  if (!sortFields.has(sort)) fields.sort = ["Unsupported sort field."];
  if (!new Set(["asc", "desc"]).has(order)) fields.order = ["Order must be asc or desc."];
  if (Object.keys(fields).length) throw new ValidationError(fields);
  return { query: { page, pageSize, search, status, sort, order } };
}

function validateMemberId(req) {
  return { params: { memberId: requireMemberId(req.params.memberId) } };
}

function validateCreate(req) {
  return { body: memberBody(req.body, { defaultJoinedOn: true }) };
}

function validateUpdate(req) {
  return {
    params: { memberId: requireMemberId(req.params.memberId) },
    body: memberBody(req.body),
  };
}

function validateStatus(req) {
  const status = typeof req.body?.status === "string" ? req.body.status : "";
  if (!["active", "inactive"].includes(status)) {
    throw new ValidationError({ status: ["Status must be active or inactive."] });
  }
  return { params: { memberId: requireMemberId(req.params.memberId) }, body: { status } };
}

module.exports = { validateList, validateMemberId, validateCreate, validateUpdate, validateStatus };

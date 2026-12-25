const { ValidationError } = require("../../shared/errors");
const { positiveInteger } = require("../../shared/validation");

function roleId(req) {
  const id = positiveInteger(req.params.roleId);
  if (!id) throw new ValidationError({ roleId: ["Role ID must be a valid ID."] });
  return { roleId: id };
}

function role(body) {
  const fields = {};
  const name = typeof body?.name === "string" ? body.name.trim() : "";
  const description = typeof body?.description === "string" ? body.description.trim() : "";
  if (!name) fields.name = ["Role name is required."];
  else if (name.length > 100) fields.name = ["Role name must be 100 characters or fewer."];
  else if (!/^[\p{L}\p{N}][\p{L}\p{N} _-]*$/u.test(name)) fields.name = ["Use letters, numbers, spaces, hyphens, or underscores."];
  if (description.length > 500) fields.description = ["Description must be 500 characters or fewer."];
  if (Object.keys(fields).length) throw new ValidationError(fields);
  return { name, description: description || null };
}

const validateCreate = (req) => ({ body: role(req.body) });
const validateUpdate = (req) => ({ params: roleId(req), body: role(req.body) });
const validateRoleId = (req) => ({ params: roleId(req) });

function validatePermissions(req) {
  const fields = {};
  const permissions = Array.isArray(req.body?.permissions) ? req.body.permissions : null;
  if (!permissions || permissions.length > 100 || permissions.some((key) =>
    typeof key !== "string" || key.length > 100 || !/^[a-z_]+\.[a-z_.]+$/.test(key))) {
    fields.permissions = ["Permissions must be a valid list from the permission catalog."];
  }
  if (Object.keys(fields).length) throw new ValidationError(fields);
  return { params: roleId(req), body: { permissions: [...new Set(permissions)] } };
}

module.exports = { validateCreate, validateUpdate, validateRoleId, validatePermissions };

export function validateRoleForm(form) {
  const fields = {};
  const name = form.name?.trim() || "";
  const description = form.description?.trim() || "";
  if (!name) fields.name = ["Role name is required."];
  else if (name.length > 100) fields.name = ["Role name must be 100 characters or fewer."];
  else if (!/^[\p{L}\p{N}][\p{L}\p{N} _-]*$/u.test(name)) fields.name = ["Use letters, numbers, spaces, hyphens, or underscores."];
  if (description.length > 500) fields.description = ["Description must be 500 characters or fewer."];
  return fields;
}

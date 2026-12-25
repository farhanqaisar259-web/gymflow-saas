export function validateDepartmentForm(form) {
  const fields = {};
  const code = form.code.trim().toUpperCase();
  const name = form.name.trim();
  const description = form.description.trim();
  if (!code) fields.code = ["Department code is required."];
  else if (!/^[A-Z][A-Z0-9_-]{1,29}$/.test(code)) {
    fields.code = ["Use 2 to 30 uppercase letters, numbers, hyphens, or underscores, starting with a letter."];
  }
  if (!name) fields.name = ["Department name is required."];
  else if (name.length > 120) fields.name = ["Department name must be 120 characters or fewer."];
  if (description.length > 1000) {
    fields.description = ["Description must be 1,000 characters or fewer."];
  }
  return fields;
}

const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const phonePattern = /^\+?[0-9 ()-]{7,40}$/;
export function validateUserForm(form, { creating = false, profileRequired = true } = {}) {
  const fields = {};
  const name = form.displayName?.trim() || "";
  const fatherName = form.fatherName?.trim() || "";
  if (profileRequired) {
    if (!name) fields.displayName = ["Full name is required."];
    else if (name.length > 150) fields.displayName = ["Full name must be 150 characters or fewer."];
    if (!fatherName) fields.fatherName = ["Father name is required."];
    else if (fatherName.length > 150) fields.fatherName = ["Father name must be 150 characters or fewer."];
    if (!emailPattern.test(form.email?.trim() || "")) fields.email = ["Enter a valid email address."];
    if (form.phone?.trim() && !phonePattern.test(form.phone.trim())) fields.phone = ["Enter a valid phone number."];
  }
  if (creating && !form.roleId) fields.roleId = ["Select a role."];
  if (creating && !["active", "suspended"].includes(form.status)) fields.status = ["Select a status."];
  if ((creating || form.password) && (form.password.length < 12 || form.password.length > 128)) {
    fields.password = ["Password must contain 12 to 128 characters."];
  }
  return fields;
}

export function validatePasswordReset(password) {
  if (password.length < 12 || password.length > 128) {
    return { password: ["Password must contain 12 to 128 characters."] };
  }
  return {};
}

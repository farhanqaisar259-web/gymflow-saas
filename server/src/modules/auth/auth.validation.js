const { ValidationError } = require("../../shared/errors");
const { normalizeEmail, validEmail, validatePassword } = require("../../shared/validation");

function validateLogin(req) {
  const fields = {};
  const email = normalizeEmail(req.body?.email);
  const password = typeof req.body?.password === "string" ? req.body.password : "";

  if (!validEmail(email)) {
    fields.email = ["Enter a valid email address."];
  }
  if (!password || password.length > 128) {
    fields.password = ["Enter your password."];
  }
  if (Object.keys(fields).length) throw new ValidationError(fields);
  return { body: { email, password } };
}

function validateChangePassword(req) {
  const fields = {};
  const currentPassword = typeof req.body?.currentPassword === "string" ? req.body.currentPassword : "";
  const newPassword = typeof req.body?.newPassword === "string" ? req.body.newPassword : "";
  if (!currentPassword || currentPassword.length > 128) {
    fields.currentPassword = ["Enter your current password."];
  }
  const passwordError = validatePassword(newPassword);
  if (passwordError) fields.newPassword = [passwordError];
  if (currentPassword && newPassword && currentPassword === newPassword) {
    fields.newPassword = ["The new password must be different from the current password."];
  }
  if (Object.keys(fields).length) throw new ValidationError(fields);
  return { body: { currentPassword, newPassword } };
}

function validateProfile(req) {
  const fields = {};
  const displayName = typeof req.body?.displayName === "string" ? req.body.displayName.trim() : "";
  if (!displayName) fields.displayName = ["Display name is required."];
  else if (displayName.length > 150) fields.displayName = ["Display name must be 150 characters or fewer."];
  if (Object.keys(fields).length) throw new ValidationError(fields);
  return { body: { displayName } };
}

module.exports = { validateLogin, validateChangePassword, validateProfile };

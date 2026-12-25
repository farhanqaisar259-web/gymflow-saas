export function today() {
  return new Date().toISOString().slice(0, 10);
}

export function validateMemberForm(form) {
  const fields = {};
  if (!form.firstName.trim()) fields.firstName = ["First name is required."];
  if (!form.lastName.trim()) fields.lastName = ["Last name is required."];
  if (form.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email.trim())) {
    fields.email = ["Enter a valid email address."];
  }
  if (!form.joinedOn || form.joinedOn > today()) {
    fields.joinedOn = ["Joined date must be today or earlier."];
  }
  if (form.dateOfBirth && form.dateOfBirth > today()) {
    fields.dateOfBirth = ["Date of birth must be today or earlier."];
  }
  return fields;
}

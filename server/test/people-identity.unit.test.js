const test = require("node:test");
const assert = require("node:assert/strict");

const {
  validatePersonInput,
  validateEmployeeInput,
  validateVendorInput,
  validateAddProfileInput,
} = require("../src/modules/people/people.validation");
const { ValidationError } = require("../src/shared/errors");

test("validatePersonInput normalizes valid person details", () => {
  const input = {
    firstName: "  John ",
    lastName: "  Doe ",
    email: " JOHN.DOE@EXAMPLE.COM ",
    phone: " 03001234567 ",
    fatherName: " Richard Doe ",
    dateOfBirth: "1990-05-15",
    gender: "male",
    address: " 123 Main St ",
    notes: " Regular client ",
  };

  const validated = validatePersonInput(input);
  assert.equal(validated.firstName, "John");
  assert.equal(validated.lastName, "Doe");
  assert.equal(validated.email, "john.doe@example.com");
  assert.equal(validated.phone, "03001234567");
  assert.equal(validated.fatherName, "Richard Doe");
  assert.equal(validated.dateOfBirth, "1990-05-15");
  assert.equal(validated.gender, "male");
  assert.equal(validated.address, "123 Main St");
  assert.equal(validated.notes, "Regular client");
});

test("validatePersonInput rejects missing required names and malformed emails", () => {
  assert.throws(
    () => validatePersonInput({ firstName: "", lastName: "Doe" }),
    (err) => err instanceof ValidationError && Boolean(err.fields.firstName)
  );

  assert.throws(
    () => validatePersonInput({ firstName: "John", lastName: "" }),
    (err) => err instanceof ValidationError && Boolean(err.fields.lastName)
  );

  assert.throws(
    () => validatePersonInput({ firstName: "John", lastName: "Doe", email: "not-an-email" }),
    (err) => err instanceof ValidationError && Boolean(err.fields.email)
  );

  assert.throws(
    () => validatePersonInput({ firstName: "John", lastName: "Doe", dateOfBirth: "invalid-date" }),
    (err) => err instanceof ValidationError && Boolean(err.fields.dateOfBirth)
  );
});

test("validateEmployeeInput normalizes employee details", () => {
  const validated = validateEmployeeInput({
    jobTitle: " Senior Fitness Instructor ",
    employeeCode: " EMP-101 ",
    hireDate: "2024-01-10",
    employmentType: "full_time",
    isTrainer: true,
  });

  assert.equal(validated.jobTitle, "Senior Fitness Instructor");
  assert.equal(validated.employeeCode, "EMP-101");
  assert.equal(validated.hireDate, "2024-01-10");
  assert.equal(validated.employmentType, "full_time");
  assert.equal(validated.isTrainer, true);
});

test("validateEmployeeInput rejects invalid employment types and UUIDs", () => {
  assert.throws(
    () => validateEmployeeInput({ employmentType: "ceo_owner" }),
    (err) => err instanceof ValidationError && Boolean(err.fields.employmentType)
  );

  assert.throws(
    () => validateEmployeeInput({ departmentId: "not-a-uuid" }),
    (err) => err instanceof ValidationError && Boolean(err.fields.departmentId)
  );
});

test("validateVendorInput normalizes company and individual vendor details", () => {
  const company = validateVendorInput({
    companyName: " Supp Co International ",
    vendorType: "company",
    taxId: " NTN-98765 ",
    email: " SALES@SUPPCO.COM ",
  });

  assert.equal(company.companyName, "Supp Co International");
  assert.equal(company.vendorType, "company");
  assert.equal(company.taxId, "NTN-98765");
  assert.equal(company.email, "sales@suppco.com");
});

test("validateAddProfileInput enforces allowed role types", () => {
  const validated = validateAddProfileInput({ roleType: "employee", profileData: { jobTitle: "Manager" } });
  assert.equal(validated.roleType, "employee");

  assert.throws(
    () => validateAddProfileInput({ roleType: "super_admin" }),
    (err) => err instanceof ValidationError && Boolean(err.fields.roleType)
  );
});


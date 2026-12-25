const { ValidationError } = require("../../shared/errors");
const { positiveInteger } = require("../../shared/validation");

const datePattern = /^\d{4}-\d{2}-\d{2}$/;

function validatePersonInput(data, isUpdate = false) {
  const errors = {};

  if (!data.firstName || typeof data.firstName !== "string" || !data.firstName.trim()) {
    errors.firstName = ["First name is required."];
  } else if (data.firstName.trim().length > 100) {
    errors.firstName = ["First name must not exceed 100 characters."];
  }

  if (!data.lastName || typeof data.lastName !== "string" || !data.lastName.trim()) {
    errors.lastName = ["Last name is required."];
  } else if (data.lastName.trim().length > 100) {
    errors.lastName = ["Last name must not exceed 100 characters."];
  }

  if (data.email) {
    if (typeof data.email !== "string" || data.email.trim().length > 320 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(data.email.trim())) {
      errors.email = ["A valid email address is required."];
    }
  }

  if (data.phone && (typeof data.phone !== "string" || data.phone.trim().length > 40)) {
    errors.phone = ["Phone number must not exceed 40 characters."];
  }

  if (data.fatherName && (typeof data.fatherName !== "string" || data.fatherName.trim().length > 150)) {
    errors.fatherName = ["Father name must not exceed 150 characters."];
  }

  if (data.dateOfBirth) {
    if (typeof data.dateOfBirth !== "string" || !datePattern.test(data.dateOfBirth)) {
      errors.dateOfBirth = ["Date of birth must be a valid YYYY-MM-DD date."];
    }
  }

  if (Object.keys(errors).length > 0) throw new ValidationError(errors);

  return {
    firstName: data.firstName.trim(),
    lastName: data.lastName.trim(),
    email: data.email ? data.email.trim().toLowerCase() : null,
    phone: data.phone ? data.phone.trim() : null,
    fatherName: data.fatherName ? data.fatherName.trim() : null,
    dateOfBirth: data.dateOfBirth || null,
    gender: data.gender ? String(data.gender).trim() : null,
    address: data.address ? String(data.address).trim() : null,
    notes: data.notes ? String(data.notes).trim() : null,
  };
}

function validateEmployeeInput(data) {
  const errors = {};

  if (data.personId && !positiveInteger(data.personId)) {
    errors.personId = ["Valid person ID is required."];
  }

  if (data.departmentId && !positiveInteger(data.departmentId)) {
    errors.departmentId = ["Valid department ID is required."];
  }

  if (data.employeeCode && (typeof data.employeeCode !== "string" || data.employeeCode.trim().length > 50)) {
    errors.employeeCode = ["Employee code must not exceed 50 characters."];
  }

  if (data.jobTitle && (typeof data.jobTitle !== "string" || data.jobTitle.trim().length > 100)) {
    errors.jobTitle = ["Job title must not exceed 100 characters."];
  }

  if (data.hireDate && (typeof data.hireDate !== "string" || !datePattern.test(data.hireDate))) {
    errors.hireDate = ["Hire date must be a valid YYYY-MM-DD date."];
  }

  if (data.employmentType && !["full_time", "part_time", "contract", "trainer", "temporary"].includes(data.employmentType)) {
    errors.employmentType = ["Employment type must be full_time, part_time, contract, trainer, or temporary."];
  }

  if (Object.keys(errors).length > 0) throw new ValidationError(errors);

  return {
    personId: data.personId || null,
    departmentId: data.departmentId || null,
    jobTitle: data.jobTitle ? data.jobTitle.trim() : null,
    employeeCode: data.employeeCode ? data.employeeCode.trim() : null,
    hireDate: data.hireDate || null,
    employmentType: data.employmentType || "full_time",
    isTrainer: Boolean(data.isTrainer),
  };
}

function validateVendorInput(data) {
  const errors = {};

  if (data.personId && !positiveInteger(data.personId)) {
    errors.personId = ["Valid person ID is required."];
  }

  if (!data.companyName || typeof data.companyName !== "string" || !data.companyName.trim()) {
    errors.companyName = ["Company or vendor name is required."];
  } else if (data.companyName.trim().length > 180) {
    errors.companyName = ["Company name must not exceed 180 characters."];
  }

  if (data.vendorType && !["company", "individual"].includes(data.vendorType)) {
    errors.vendorType = ["Vendor type must be company or individual."];
  }

  if (data.email) {
    if (typeof data.email !== "string" || data.email.trim().length > 320 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(data.email.trim())) {
      errors.email = ["A valid email address is required."];
    }
  }

  if (Object.keys(errors).length > 0) throw new ValidationError(errors);

  return {
    personId: data.personId || null,
    vendorType: data.vendorType || "company",
    companyName: data.companyName.trim(),
    taxId: data.taxId ? data.taxId.trim() : null,
    email: data.email ? data.email.trim().toLowerCase() : null,
    phone: data.phone ? data.phone.trim() : null,
    contactPersonName: data.contactPersonName ? data.contactPersonName.trim() : null,
    address: data.address ? data.address.trim() : null,
  };
}

function validateAddProfileInput(data) {
  const errors = {};

  if (!data.roleType || !["employee", "member", "customer", "vendor"].includes(data.roleType)) {
    errors.roleType = ["Role type must be employee, member, customer, or vendor."];
  }

  if (Object.keys(errors).length > 0) throw new ValidationError(errors);

  return {
    roleType: data.roleType,
    profileData: data.profileData || {},
  };
}

module.exports = {
  validatePersonInput,
  validateEmployeeInput,
  validateVendorInput,
  validateAddProfileInput,
};

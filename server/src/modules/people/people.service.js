const { withTransaction } = require("../../db/transaction");
const { ConflictError, NotFoundError, ValidationError } = require("../../shared/errors");
const auditRepository = require("../audit/audit.repository");
const usersRepository = require("../users/users.repository");
const membersRepository = require("../members/members.repository");
const { hashPassword } = require("../auth/password");
const repository = require("./people.repository");
const { validatePersonInput, validateEmployeeInput, validateVendorInput, validateAddProfileInput } = require("./people.validation");

async function listPeople({ organizationId, query }) {
  return repository.listPeople(organizationId, query);
}

async function getPerson({ organizationId, personId }) {
  const person = await repository.findById(organizationId, personId);
  if (!person) throw new NotFoundError("Person not found.");
  return person;
}

async function createPerson({ organizationId, actorUserId, data, requestId }) {
  const validated = validatePersonInput(data);

  return withTransaction(async (db) => {
    // Check if email or phone already belongs to a person in this organization
    if (validated.email || validated.phone) {
      const existing = await repository.findPersonByEmailOrPhone(organizationId, { email: validated.email, phone: validated.phone }, db);
      if (existing && data.linkIfExisting) {
        // Return existing person if explicit linking was requested
        return repository.findById(organizationId, existing.id, db);
      }
    }

    let userId = null;

    // Create user account if requested
    if (data.createAccount) {
      if (!data.email) {
        throw new ValidationError({ email: ["An email address is required to create a login account."] });
      }
      if (!data.password || typeof data.password !== "string" || data.password.length < 8) {
        throw new ValidationError({ password: ["Password must be at least 8 characters."] });
      }

      const existingUser = await usersRepository.findUserByEmail(data.email, db);
      if (existingUser) {
        throw new ConflictError("An account with this email already exists.");
      }

      const passwordHash = await hashPassword(data.password);
      const roleId = data.roleId || null;
      if (!roleId) {
        throw new ValidationError({ roleId: ["Select a role for the login account."] });
      }
      const role = await usersRepository.findRole(organizationId, roleId, db);
      if (!role) {
        throw new ValidationError({ roleId: ["Select a role that belongs to this organization."] });
      }
      // The people workflow must never be a shortcut for elevating a new login to
      // the tenant administrator role. Administrators are managed by the existing
      // access-management workflow, which has its own safeguards.
      if (role.is_system && role.key === "admin") {
        throw new ValidationError({ roleId: ["Administrator access cannot be provisioned from a person profile."] });
      }

      const createdUser = await usersRepository.createUser({
        organizationId,
        email: data.email,
        username: data.username || null,
        displayName: `${validated.firstName} ${validated.lastName}`,
        fatherName: validated.fatherName || null,
        phone: validated.phone || null,
        passwordHash,
        roleId: role.id,
        status: "active",
      }, db);

      userId = createdUser.user_id;
    }

    const person = await repository.createPerson(organizationId, {
      ...validated,
      userId,
    }, db);

    // Initial role creation if requested
    if (data.initialRole === "employee") {
      await repository.createEmployeeProfile(organizationId, person.id, data.employeeData || {}, db);
      const code = `EMP-${String(person.id).slice(0, 6).toUpperCase()}`;
      await repository.createLedgerForParty(organizationId, {
        personId: person.id,
        code,
        name: `Employee - ${person.full_name}`,
        ledgerType: "employee_payable",
      }, db);
    } else if (data.initialRole === "member") {
      const member = await membersRepository.create(organizationId, actorUserId, {
        firstName: person.first_name,
        lastName: person.last_name,
        email: person.email,
        phone: person.phone,
        dateOfBirth: person.date_of_birth,
        notes: person.notes,
        joinedOn: new Date().toISOString().slice(0, 10),
        status: "active",
        personId: person.id,
      }, db);
      const code = `CUST-${String(member.member_number).padStart(6, "0")}`;
      await repository.createLedgerForParty(organizationId, {
        personId: person.id,
        memberId: member.id,
        code,
        name: `${person.full_name}`,
        ledgerType: "customer_receivable",
      }, db);
    } else if (data.initialRole === "customer") {
      await repository.createRetailCustomerProfile(organizationId, person.id, data.customerData || {}, db);
      const code = `RCUST-${String(person.id).slice(0, 6).toUpperCase()}`;
      await repository.createLedgerForParty(organizationId, {
        personId: person.id,
        code,
        name: `Customer - ${person.full_name}`,
        ledgerType: "customer_receivable",
      }, db);
    } else if (data.initialRole === "vendor") {
      const vendor = await repository.createVendorProfile(organizationId, {
        personId: person.id,
        vendorType: "individual",
        companyName: data.vendorData?.companyName || person.full_name,
        email: person.email,
        phone: person.phone,
        contactPersonName: person.full_name,
      }, db);
      const code = `VEND-${String(vendor.id).slice(0, 6).toUpperCase()}`;
      await repository.createLedgerForParty(organizationId, {
        personId: person.id,
        vendorId: vendor.id,
        code,
        name: `Vendor - ${vendor.company_name}`,
        ledgerType: "vendor_payable",
      }, db);
    }

    await auditRepository.record({
      organizationId,
      actorUserId,
      eventType: "person.created",
      metadata: { personId: person.id, fullName: person.full_name, initialRole: data.initialRole || "none" },
      requestId,
    }, db);

    return repository.findById(organizationId, person.id, db);
  });
}

async function updatePerson({ organizationId, personId, actorUserId, data, requestId }) {
  const validated = validatePersonInput(data, true);

  return withTransaction(async (db) => {
    const existing = await repository.findById(organizationId, personId, db, true);
    if (!existing) throw new NotFoundError("Person not found.");

    const updated = await repository.updatePerson(organizationId, personId, validated, db);

    await auditRepository.record({
      organizationId,
      actorUserId,
      eventType: "person.updated",
      metadata: { personId, fullName: updated.full_name },
      requestId,
    }, db);

    return updated;
  });
}

async function addProfileToPerson({ organizationId, actorUserId, personId, data, requestId }) {
  const { roleType, profileData } = validateAddProfileInput(data);

  return withTransaction(async (db) => {
    const person = await repository.findById(organizationId, personId, db, true);
    if (!person) throw new NotFoundError("Person not found.");

    if (roleType === "employee") {
      if (person.employeeProfile) {
        throw new ConflictError("This person already has an employee profile in this organization.");
      }
      await repository.createEmployeeProfile(organizationId, personId, profileData, db);

      // Create employee ledger if not present
      let ledger = await repository.findLedgerForParty(organizationId, { personId, ledgerType: "employee_payable" }, db);
      if (!ledger) {
        const code = `EMP-${String(personId).slice(0, 6).toUpperCase()}`;
        await repository.createLedgerForParty(organizationId, {
          personId,
          code,
          name: `Employee - ${person.full_name}`,
          ledgerType: "employee_payable",
        }, db);
      }
    } else if (roleType === "member") {
      if (person.gymMemberProfile) {
        throw new ConflictError("This person is already a gym member in this organization.");
      }
      const member = await membersRepository.create(organizationId, actorUserId, {
        firstName: person.first_name,
        lastName: person.last_name,
        email: person.email,
        phone: person.phone,
        dateOfBirth: person.date_of_birth,
        notes: person.notes,
        joinedOn: new Date().toISOString().slice(0, 10),
        status: "active",
        personId: person.id,
      }, db);

      let ledger = await repository.findLedgerForParty(organizationId, { memberId: member.id, ledgerType: "customer_receivable" }, db);
      if (!ledger) {
        const code = `CUST-${String(member.member_number).padStart(6, "0")}`;
        await repository.createLedgerForParty(organizationId, {
          personId: person.id,
          memberId: member.id,
          code,
          name: `${person.full_name}`,
          ledgerType: "customer_receivable",
        }, db);
      }
    } else if (roleType === "customer") {
      if (person.customerProfile) {
        throw new ConflictError("This person already has a retail customer profile in this organization.");
      }
      await repository.createRetailCustomerProfile(organizationId, personId, profileData, db);

      let ledger = await repository.findLedgerForParty(organizationId, { personId, ledgerType: "customer_receivable" }, db);
      if (!ledger) {
        const code = `RCUST-${String(personId).slice(0, 6).toUpperCase()}`;
        await repository.createLedgerForParty(organizationId, {
          personId,
          code,
          name: `Customer - ${person.full_name}`,
          ledgerType: "customer_receivable",
        }, db);
      }
    } else if (roleType === "vendor") {
      if (person.vendorProfile) {
        throw new ConflictError("This person already has a vendor profile in this organization.");
      }
      const vendor = await repository.createVendorProfile(organizationId, {
        personId,
        vendorType: "individual",
        companyName: profileData.companyName || person.full_name,
        email: person.email,
        phone: person.phone,
        contactPersonName: person.full_name,
        ...profileData,
      }, db);

      let ledger = await repository.findLedgerForParty(organizationId, { vendorId: vendor.id, ledgerType: "vendor_payable" }, db);
      if (!ledger) {
        const code = `VEND-${String(vendor.id).slice(0, 6).toUpperCase()}`;
        await repository.createLedgerForParty(organizationId, {
          personId,
          vendorId: vendor.id,
          code,
          name: `Vendor - ${vendor.company_name}`,
          ledgerType: "vendor_payable",
        }, db);
      }
    }

    await auditRepository.record({
      organizationId,
      actorUserId,
      eventType: "person.profile_added",
      metadata: { personId, roleType },
      requestId,
    }, db);

    return repository.findById(organizationId, personId, db);
  });
}

async function createEmployee({ organizationId, actorUserId, data, requestId }) {
  const validatedEmp = validateEmployeeInput(data);

  return withTransaction(async (db) => {
    let person;
    if (validatedEmp.personId) {
      person = await repository.findById(organizationId, validatedEmp.personId, db, true);
      if (!person) throw new NotFoundError("Person not found.");
      if (person.employeeProfile) throw new ConflictError("This person is already registered as an employee.");
    } else {
      const validatedPerson = validatePersonInput(data);
      person = await repository.createPerson(organizationId, validatedPerson, db);
    }

    // Provision user account if requested and person has no user account yet
    if (data.createAccount && !person.user_id) {
      if (!person.email && !data.email) {
        throw new ValidationError({ email: ["An email address is required to create a login account."] });
      }
      if (!data.password || typeof data.password !== "string" || data.password.length < 8) {
        throw new ValidationError({ password: ["Password must be at least 8 characters."] });
      }
      const email = data.email ? data.email.trim().toLowerCase() : person.email;
      const passwordHash = await hashPassword(data.password);
      const role = data.roleId ? await usersRepository.findRole(organizationId, data.roleId, db) : null;

      const createdUser = await usersRepository.createUser({
        organizationId,
        email,
        username: data.username || null,
        displayName: person.full_name,
        phone: person.phone,
        passwordHash,
        roleId: role ? role.id : null,
      }, db);

      await repository.linkUserAccount(organizationId, person.id, createdUser.user_id, db);
    }

    const employeeProfile = await repository.createEmployeeProfile(organizationId, person.id, validatedEmp, db);

    // Create employee payable ledger relationship
    let ledger = await repository.findLedgerForParty(organizationId, { personId: person.id, ledgerType: "employee_payable" }, db);
    if (!ledger) {
      const code = `EMP-${String(person.id).slice(0, 6).toUpperCase()}`;
      await repository.createLedgerForParty(organizationId, {
        personId: person.id,
        code,
        name: `Employee - ${person.full_name}`,
        ledgerType: "employee_payable",
      }, db);
    }

    await auditRepository.record({
      organizationId,
      actorUserId,
      eventType: "employee.created",
      metadata: { personId: person.id, employeeProfileId: employeeProfile.id },
      requestId,
    }, db);

    return repository.findById(organizationId, person.id, db);
  });
}

async function listEmployees({ organizationId, query }) {
  return repository.listEmployees(organizationId, query);
}

async function createRetailCustomer({ organizationId, actorUserId, data, requestId }) {
  return withTransaction(async (db) => {
    let person;
    if (data.personId) {
      person = await repository.findById(organizationId, data.personId, db, true);
      if (!person) throw new NotFoundError("Person not found.");
      if (person.customerProfile) throw new ConflictError("This person already has a retail customer profile.");
    } else {
      const validatedPerson = validatePersonInput(data);
      person = await repository.createPerson(organizationId, validatedPerson, db);
    }

    const customerProfile = await repository.createRetailCustomerProfile(organizationId, person.id, {
      customerCode: data.customerCode,
      notes: data.notes,
    }, db);

    let ledger = await repository.findLedgerForParty(organizationId, { personId: person.id, ledgerType: "customer_receivable" }, db);
    if (!ledger) {
      const code = `RCUST-${String(person.id).slice(0, 6).toUpperCase()}`;
      await repository.createLedgerForParty(organizationId, {
        personId: person.id,
        code,
        name: `Customer - ${person.full_name}`,
        ledgerType: "customer_receivable",
      }, db);
    }

    await auditRepository.record({
      organizationId,
      actorUserId,
      eventType: "retail_customer.created",
      metadata: { personId: person.id, customerProfileId: customerProfile.id },
      requestId,
    }, db);

    return repository.findById(organizationId, person.id, db);
  });
}

async function listRetailCustomers({ organizationId, query }) {
  return repository.listRetailCustomers(organizationId, query);
}

async function createVendor({ organizationId, actorUserId, data, requestId }) {
  const validated = validateVendorInput(data);

  return withTransaction(async (db) => {
    let personId = validated.personId || null;
    if (validated.vendorType === "individual" && !personId && (data.firstName || data.lastName)) {
      const validatedPerson = validatePersonInput(data);
      const person = await repository.createPerson(organizationId, validatedPerson, db);
      personId = person.id;
    }

    const vendorProfile = await repository.createVendorProfile(organizationId, {
      ...validated,
      personId,
    }, db);

    let ledger = await repository.findLedgerForParty(organizationId, { vendorId: vendorProfile.id, ledgerType: "vendor_payable" }, db);
    if (!ledger) {
      const code = `VEND-${String(vendorProfile.id).slice(0, 6).toUpperCase()}`;
      await repository.createLedgerForParty(organizationId, {
        personId,
        vendorId: vendorProfile.id,
        code,
        name: `Vendor - ${vendorProfile.company_name}`,
        ledgerType: "vendor_payable",
      }, db);
    }

    await auditRepository.record({
      organizationId,
      actorUserId,
      eventType: "vendor.created",
      metadata: { vendorId: vendorProfile.id, companyName: vendorProfile.company_name },
      requestId,
    }, db);

    return vendorProfile;
  });
}

async function listVendors({ organizationId, query }) {
  return repository.listVendors(organizationId, query);
}

module.exports = {
  listPeople,
  getPerson,
  createPerson,
  updatePerson,
  addProfileToPerson,
  createEmployee,
  listEmployees,
  createRetailCustomer,
  listRetailCustomers,
  createVendor,
  listVendors,
};

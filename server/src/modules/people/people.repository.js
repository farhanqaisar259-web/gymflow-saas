const pool = require("../../db/pool");

async function listPeople(organizationId, { page = 1, pageSize = 20, search = "", status = "active", roleFilter = "" }, db = pool) {
  const pattern = `%${search.trim()}%`;
  const hasSearch = Boolean(search.trim());
  let where = "p.organization_id = ? AND (? = '' OR p.status = ?)";
  const args = [organizationId, status, status];

  if (hasSearch) {
    where += " AND (CONCAT(p.first_name, ' ', p.last_name) LIKE ? OR p.email LIKE ? OR p.phone LIKE ? OR p.father_name LIKE ?)";
    args.push(pattern, pattern, pattern, pattern);
  }

  if (roleFilter === "employee") {
    where += " AND EXISTS (SELECT 1 FROM employee_profiles ep WHERE ep.organization_id = p.organization_id AND ep.person_id = p.id AND ep.status = 'active')";
  } else if (roleFilter === "member") {
    where += " AND EXISTS (SELECT 1 FROM gym_members gm WHERE gm.organization_id = p.organization_id AND gm.person_id = p.id AND gm.status != 'archived')";
  } else if (roleFilter === "customer") {
    where += " AND EXISTS (SELECT 1 FROM retail_customer_profiles rcp WHERE rcp.organization_id = p.organization_id AND rcp.person_id = p.id AND rcp.status = 'active')";
  } else if (roleFilter === "vendor") {
    where += " AND EXISTS (SELECT 1 FROM vendor_profiles vp WHERE vp.organization_id = p.organization_id AND vp.person_id = p.id AND vp.status = 'active')";
  } else if (roleFilter === "user") {
    where += " AND p.user_id IS NOT NULL";
  }

  const itemsQuery = `
    SELECT p.id, p.organization_id, p.user_id, p.first_name, p.last_name,
           CONCAT(p.first_name, ' ', p.last_name) AS full_name,
           p.email, p.phone, p.father_name, p.date_of_birth, p.gender, p.address,
           p.notes, p.status, p.created_at, p.updated_at,
           u.username, u.display_name AS user_display_name,
           (SELECT COUNT(*) FROM employee_profiles ep WHERE ep.organization_id = p.organization_id AND ep.person_id = p.id) > 0 AS is_employee,
           (SELECT COUNT(*) FROM gym_members gm WHERE gm.organization_id = p.organization_id AND gm.person_id = p.id AND gm.status != 'archived') > 0 AS is_member,
           (SELECT COUNT(*) FROM retail_customer_profiles rcp WHERE rcp.organization_id = p.organization_id AND rcp.person_id = p.id) > 0 AS is_customer,
           (SELECT COUNT(*) FROM vendor_profiles vp WHERE vp.organization_id = p.organization_id AND vp.person_id = p.id) > 0 AS is_vendor
    FROM people p
    LEFT JOIN users u ON u.id = p.user_id
    WHERE ${where}
    ORDER BY p.first_name, p.last_name, p.id
    LIMIT ? OFFSET ?
  `;

  const countQuery = `SELECT COUNT(*) AS total FROM people p WHERE ${where}`;

  const items = await db.query(itemsQuery, [...args, Number(pageSize), (Number(page) - 1) * Number(pageSize)]);
  const count = await db.query(countQuery, args);

  return { items: items.rows, total: Number(count.rows[0].total) };
}

async function findById(organizationId, personId, db = pool, lock = false) {
  const personResult = await db.query(`
    SELECT p.id, p.organization_id, p.user_id, p.first_name, p.last_name,
           CONCAT(p.first_name, ' ', p.last_name) AS full_name,
           p.email, p.phone, p.father_name, p.date_of_birth, p.gender, p.address,
           p.notes, p.status, p.created_at, p.updated_at,
           u.username, u.email AS user_email, u.display_name AS user_display_name
    FROM people p
    LEFT JOIN users u ON u.id = p.user_id
    WHERE p.organization_id = ? AND p.id = ? ${lock ? "FOR UPDATE" : ""}
  `, [organizationId, personId]);

  const person = personResult.rows[0];
  if (!person) return null;

  // Fetch linked role profiles
  const employeeResult = await db.query(`
    SELECT ep.id, ep.department_id, ep.job_title, ep.employee_code, ep.hire_date,
           ep.employment_type, ep.is_trainer, ep.status, ep.created_at,
           d.name AS department_name
    FROM employee_profiles ep
    LEFT JOIN hr_departments d ON d.organization_id = ep.organization_id AND d.id = ep.department_id
    WHERE ep.organization_id = ? AND ep.person_id = ?
  `, [organizationId, personId]);

  const memberResult = await db.query(`
    SELECT gm.id, gm.member_number, gm.status, gm.joined_on, gm.created_at
    FROM gym_members gm
    WHERE gm.organization_id = ? AND gm.person_id = ?
  `, [organizationId, personId]);

  const customerResult = await db.query(`
    SELECT rcp.id, rcp.customer_code, rcp.notes, rcp.status, rcp.created_at
    FROM retail_customer_profiles rcp
    WHERE rcp.organization_id = ? AND rcp.person_id = ?
  `, [organizationId, personId]);

  const vendorResult = await db.query(`
    SELECT vp.id, vp.vendor_type, vp.company_name, vp.tax_id, vp.status, vp.created_at
    FROM vendor_profiles vp
    WHERE vp.organization_id = ? AND vp.person_id = ?
  `, [organizationId, personId]);

  const ledgersResult = await db.query(`
    SELECT al.id, al.code, al.name, al.ledger_type, al.status
    FROM accounting_ledgers al
    WHERE al.organization_id = ? AND (al.person_id = ? OR al.member_id = (SELECT gm.id FROM gym_members gm WHERE gm.organization_id = ? AND gm.person_id = ? LIMIT 1))
  `, [organizationId, personId, organizationId, personId]);

  return {
    ...person,
    employeeProfile: employeeResult.rows[0] || null,
    gymMemberProfile: memberResult.rows[0] || null,
    customerProfile: customerResult.rows[0] || null,
    vendorProfile: vendorResult.rows[0] || null,
    ledgers: ledgersResult.rows,
  };
}

async function findPersonByEmailOrPhone(organizationId, { email, phone }, db = pool) {
  if (!email && !phone) return null;
  const conditions = [];
  const args = [organizationId];

  if (email) {
    conditions.push("LOWER(email) = LOWER(?)");
    args.push(email);
  }
  if (phone) {
    conditions.push("phone = ?");
    args.push(phone);
  }

  const result = await db.query(`
    SELECT id, organization_id, user_id, first_name, last_name, email, phone, status
    FROM people
    WHERE organization_id = ? AND (${conditions.join(" OR ")})
    LIMIT 1
  `, args);

  return result.rows[0] || null;
}

async function createPerson(organizationId, data, db = pool) {
  const result = await db.query(`
    INSERT INTO people
      (organization_id, user_id, first_name, last_name, email, phone, father_name, date_of_birth, gender, address, notes, status)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `, [
    organizationId,
    data.userId || null,
    data.firstName.trim(),
    data.lastName.trim(),
    data.email ? data.email.trim().toLowerCase() : null,
    data.phone ? data.phone.trim() : null,
    data.fatherName ? data.fatherName.trim() : null,
    data.dateOfBirth || null,
    data.gender || null,
    data.address ? data.address.trim() : null,
    data.notes ? data.notes.trim() : null,
    data.status || "active",
  ]);

  return findById(organizationId, result.insertId, db);
}

async function updatePerson(organizationId, personId, data, db = pool) {
  await db.query(`
    UPDATE people
    SET first_name = ?, last_name = ?, email = ?, phone = ?, father_name = ?,
        date_of_birth = ?, gender = ?, address = ?, notes = ?
    WHERE organization_id = ? AND id = ?
  `, [
    data.firstName.trim(),
    data.lastName.trim(),
    data.email ? data.email.trim().toLowerCase() : null,
    data.phone ? data.phone.trim() : null,
    data.fatherName ? data.fatherName.trim() : null,
    data.dateOfBirth || null,
    data.gender || null,
    data.address ? data.address.trim() : null,
    data.notes ? data.notes.trim() : null,
    organizationId,
    personId,
  ]);

  return findById(organizationId, personId, db);
}

async function linkUserAccount(organizationId, personId, userId, db = pool) {
  await db.query(`
    UPDATE people SET user_id = ? WHERE organization_id = ? AND id = ?
  `, [userId, organizationId, personId]);
}

async function createEmployeeProfile(organizationId, personId, data, db = pool) {
  const insertRes = await db.query(`
    INSERT INTO employee_profiles
      (organization_id, person_id, department_id, job_title, employee_code, hire_date, employment_type, is_trainer, status)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `, [
    organizationId,
    personId,
    data.departmentId || null,
    data.jobTitle ? data.jobTitle.trim() : null,
    data.employeeCode ? data.employeeCode.trim() : null,
    data.hireDate || null,
    data.employmentType || "full_time",
    Boolean(data.isTrainer),
    data.status || "active",
  ]);

  const result = await db.query(`
    SELECT ep.id, ep.organization_id, ep.person_id, ep.department_id, ep.job_title,
           ep.employee_code, ep.hire_date, ep.employment_type, ep.is_trainer, ep.status,
           ep.created_at, d.name AS department_name
    FROM employee_profiles ep
    LEFT JOIN hr_departments d ON d.organization_id = ep.organization_id AND d.id = ep.department_id
    WHERE ep.organization_id = ? AND ep.id = ?
  `, [organizationId, insertRes.insertId]);

  return result.rows[0];
}

async function listEmployees(organizationId, { page = 1, pageSize = 20, search = "", status = "active", departmentId = "" }, db = pool) {
  const pattern = `%${search.trim()}%`;
  const hasSearch = Boolean(search.trim());
  let where = "ep.organization_id = ? AND (? = '' OR ep.status = ?) AND (? = '' OR ep.department_id = ?)";
  const args = [organizationId, status, status, departmentId, departmentId];

  if (hasSearch) {
    where += " AND (CONCAT(p.first_name, ' ', p.last_name) LIKE ? OR ep.employee_code LIKE ? OR ep.job_title LIKE ?)";
    args.push(pattern, pattern, pattern);
  }

  const items = await db.query(`
    SELECT ep.id, ep.organization_id, ep.person_id, ep.department_id, ep.job_title,
           ep.employee_code, ep.hire_date, ep.employment_type, ep.is_trainer, ep.status,
           ep.created_at, CONCAT(p.first_name, ' ', p.last_name) AS full_name,
           p.email, p.phone, d.name AS department_name
    FROM employee_profiles ep
    JOIN people p ON p.organization_id = ep.organization_id AND p.id = ep.person_id
    LEFT JOIN hr_departments d ON d.organization_id = ep.organization_id AND d.id = ep.department_id
    WHERE ${where}
    ORDER BY p.first_name, p.last_name, ep.id
    LIMIT ? OFFSET ?
  `, [...args, Number(pageSize), (Number(page) - 1) * Number(pageSize)]);

  const count = await db.query(`
    SELECT COUNT(*) AS total
    FROM employee_profiles ep
    JOIN people p ON p.organization_id = ep.organization_id AND p.id = ep.person_id
    WHERE ${where}
  `, args);

  return { items: items.rows, total: Number(count.rows[0].total) };
}

async function createRetailCustomerProfile(organizationId, personId, data = {}, db = pool) {
  const insertRes = await db.query(`
    INSERT INTO retail_customer_profiles
      (organization_id, person_id, customer_code, notes, status)
    VALUES (?, ?, ?, ?, ?)
  `, [
    organizationId,
    personId,
    data.customerCode ? data.customerCode.trim() : null,
    data.notes ? data.notes.trim() : null,
    data.status || "active",
  ]);

  const result = await db.query(`
    SELECT id, organization_id, person_id, customer_code, notes, status, created_at
    FROM retail_customer_profiles
    WHERE organization_id = ? AND id = ?
  `, [organizationId, insertRes.insertId]);

  return result.rows[0];
}

async function listRetailCustomers(organizationId, { page = 1, pageSize = 20, search = "", status = "active" }, db = pool) {
  const pattern = `%${search.trim()}%`;
  const hasSearch = Boolean(search.trim());
  let where = "rcp.organization_id = ? AND (? = '' OR rcp.status = ?)";
  const args = [organizationId, status, status];

  if (hasSearch) {
    where += " AND (CONCAT(p.first_name, ' ', p.last_name) LIKE ? OR rcp.customer_code LIKE ? OR p.email LIKE ? OR p.phone LIKE ?)";
    args.push(pattern, pattern, pattern, pattern);
  }

  const items = await db.query(`
    SELECT rcp.id, rcp.organization_id, rcp.person_id, rcp.customer_code, rcp.notes,
           rcp.status, rcp.created_at, CONCAT(p.first_name, ' ', p.last_name) AS full_name,
           p.email, p.phone
    FROM retail_customer_profiles rcp
    JOIN people p ON p.organization_id = rcp.organization_id AND p.id = rcp.person_id
    WHERE ${where}
    ORDER BY p.first_name, p.last_name, rcp.id
    LIMIT ? OFFSET ?
  `, [...args, Number(pageSize), (Number(page) - 1) * Number(pageSize)]);

  const count = await db.query(`
    SELECT COUNT(*) AS total
    FROM retail_customer_profiles rcp
    JOIN people p ON p.organization_id = rcp.organization_id AND p.id = rcp.person_id
    WHERE ${where}
  `, args);

  return { items: items.rows, total: Number(count.rows[0].total) };
}

async function createVendorProfile(organizationId, data, db = pool) {
  const insertRes = await db.query(`
    INSERT INTO vendor_profiles
      (organization_id, person_id, vendor_type, company_name, tax_id, email, phone, contact_person_name, address, status)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `, [
    organizationId,
    data.personId || null,
    data.vendorType || "company",
    data.companyName.trim(),
    data.taxId ? data.taxId.trim() : null,
    data.email ? data.email.trim().toLowerCase() : null,
    data.phone ? data.phone.trim() : null,
    data.contactPersonName ? data.contactPersonName.trim() : null,
    data.address ? data.address.trim() : null,
    data.status || "active",
  ]);

  const result = await db.query(`
    SELECT id, organization_id, person_id, vendor_type, company_name, tax_id, email, phone,
           contact_person_name, address, status, created_at
    FROM vendor_profiles
    WHERE organization_id = ? AND id = ?
  `, [organizationId, insertRes.insertId]);

  return result.rows[0];
}

async function listVendors(organizationId, { page = 1, pageSize = 20, search = "", vendorType = "", status = "active" }, db = pool) {
  const pattern = `%${search.trim()}%`;
  const hasSearch = Boolean(search.trim());
  let where = "vp.organization_id = ? AND (? = '' OR vp.status = ?) AND (? = '' OR vp.vendor_type = ?)";
  const args = [organizationId, status, status, vendorType, vendorType];

  if (hasSearch) {
    where += " AND (vp.company_name LIKE ? OR vp.contact_person_name LIKE ? OR vp.email LIKE ? OR vp.phone LIKE ?)";
    args.push(pattern, pattern, pattern, pattern);
  }

  const items = await db.query(`
    SELECT vp.id, vp.organization_id, vp.person_id, vp.vendor_type, vp.company_name,
           vp.tax_id, vp.email, vp.phone, vp.contact_person_name, vp.address,
           vp.status, vp.created_at,
           CONCAT(p.first_name, ' ', p.last_name) AS person_name
    FROM vendor_profiles vp
    LEFT JOIN people p ON p.organization_id = vp.organization_id AND p.id = vp.person_id
    WHERE ${where}
    ORDER BY vp.company_name, vp.id
    LIMIT ? OFFSET ?
  `, [...args, Number(pageSize), (Number(page) - 1) * Number(pageSize)]);

  const count = await db.query(`
    SELECT COUNT(*) AS total
    FROM vendor_profiles vp
    WHERE ${where}
  `, args);

  return { items: items.rows, total: Number(count.rows[0].total) };
}

async function createLedgerForParty(organizationId, { personId, memberId, vendorId, code, name, ledgerType }, db = pool) {
  const controls = {
    customer_receivable: ["AR-CONTROL", "Accounts Receivable", "accounts_receivable", "asset"],
    vendor_payable: ["AP-CONTROL", "Accounts Payable", "accounts_payable", "liability"],
    employee_payable: ["EMP-PAY-CONTROL", "Employee Payables", "employee_payables", "liability"],
  };
  const control = controls[ledgerType];
  if (!control) throw new Error("Party ledger requires a supported control account.");
  await db.query(`INSERT IGNORE INTO accounting_ledgers
    (organization_id,code,name,ledger_type,account_category,system_key,is_system,is_control_account)
    VALUES (?,?,?,'other',?,?,TRUE,TRUE)`,
  [organizationId, control[0], control[1], control[3], control[2]]);
  const controlResult = await db.query(`SELECT id FROM accounting_ledgers
    WHERE organization_id=? AND system_key=?`, [organizationId, control[2]]);
  const insertRes = await db.query(`
    INSERT INTO accounting_ledgers
      (organization_id, member_id, person_id, vendor_id, code, name, ledger_type,
       account_category, control_account_id, is_system)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, FALSE)
  `, [
    organizationId,
    memberId || null,
    personId || null,
    vendorId || null,
    code.trim(),
    name.trim(),
    ledgerType,
    control[3],
    controlResult.rows[0].id,
  ]);

  const result = await db.query(`
    SELECT id, organization_id, member_id, person_id, vendor_id, code, name, ledger_type,
           account_category, control_account_id, status, is_system
    FROM accounting_ledgers
    WHERE organization_id = ? AND id = ?
  `, [organizationId, insertRes.insertId]);

  return result.rows[0];
}

async function findLedgerForParty(organizationId, { personId, memberId, vendorId, ledgerType }, db = pool) {
  const conditions = ["organization_id = ?", "ledger_type = ?"];
  const args = [organizationId, ledgerType];

  if (personId) {
    conditions.push("person_id = ?");
    args.push(personId);
  } else if (memberId) {
    conditions.push("member_id = ?");
    args.push(memberId);
  } else if (vendorId) {
    conditions.push("vendor_id = ?");
    args.push(vendorId);
  } else {
    return null;
  }

  const result = await db.query(`
    SELECT id, organization_id, member_id, person_id, vendor_id, code, name, ledger_type, status, is_system
    FROM accounting_ledgers
    WHERE ${conditions.join(" AND ")}
    LIMIT 1
  `, args);

  return result.rows[0] || null;
}

module.exports = {
  listPeople,
  findById,
  findPersonByEmailOrPhone,
  createPerson,
  updatePerson,
  linkUserAccount,
  createEmployeeProfile,
  listEmployees,
  createRetailCustomerProfile,
  listRetailCustomers,
  createVendorProfile,
  listVendors,
  createLedgerForParty,
  findLedgerForParty,
};

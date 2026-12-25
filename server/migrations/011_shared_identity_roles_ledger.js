const permissions = [
  ["people.read", "View person profiles"],
  ["people.create", "Create person profiles"],
  ["people.update", "Edit person profiles"],
  ["employees.read", "View employee profiles"],
  ["employees.create", "Create employee profiles"],
  ["employees.update", "Edit employee profiles"],
  ["customers.read", "View retail customer profiles"],
  ["customers.create", "Create retail customer profiles"],
  ["customers.update", "Edit retail customer profiles"],
  ["vendors.read", "View vendor profiles"],
  ["vendors.create", "Create vendor profiles"],
  ["vendors.update", "Edit vendor profiles"],
];

async function up(client) {
  // 1. Create people table
  await client.query(`
    CREATE TABLE IF NOT EXISTS people (
      id CHAR(36) CHARACTER SET ascii PRIMARY KEY,
      organization_id CHAR(36) CHARACTER SET ascii NOT NULL,
      user_id CHAR(36) CHARACTER SET ascii NULL,
      first_name VARCHAR(100) NOT NULL,
      last_name VARCHAR(100) NOT NULL,
      email VARCHAR(320) NULL,
      phone VARCHAR(40) NULL,
      father_name VARCHAR(150) NULL,
      date_of_birth DATE NULL,
      gender VARCHAR(20) NULL,
      address TEXT NULL,
      notes TEXT NULL,
      status VARCHAR(20) CHARACTER SET ascii NOT NULL DEFAULT 'active',
      created_at TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
      updated_at TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
      CONSTRAINT people_org_id_uq UNIQUE (organization_id, id),
      CONSTRAINT people_org_user_uq UNIQUE (organization_id, user_id),
      CONSTRAINT people_org_fk FOREIGN KEY (organization_id) REFERENCES organizations(id) ON DELETE RESTRICT,
      CONSTRAINT people_user_fk FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE SET NULL,
      CONSTRAINT people_status_chk CHECK (status IN ('active', 'inactive', 'archived')),
      INDEX people_org_status_name_idx (organization_id, status, last_name, first_name),
      INDEX people_org_email_idx (organization_id, email),
      INDEX people_org_phone_idx (organization_id, phone)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `);

  // 2. Create employee_profiles table
  await client.query(`
    CREATE TABLE IF NOT EXISTS employee_profiles (
      id CHAR(36) CHARACTER SET ascii PRIMARY KEY,
      organization_id CHAR(36) CHARACTER SET ascii NOT NULL,
      person_id CHAR(36) CHARACTER SET ascii NOT NULL,
      department_id CHAR(36) CHARACTER SET ascii NULL,
      job_title VARCHAR(100) NULL,
      employee_code VARCHAR(50) CHARACTER SET ascii NULL,
      hire_date DATE NULL,
      employment_type VARCHAR(30) CHARACTER SET ascii NOT NULL DEFAULT 'full_time',
      is_trainer BOOLEAN NOT NULL DEFAULT FALSE,
      status VARCHAR(20) CHARACTER SET ascii NOT NULL DEFAULT 'active',
      created_at TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
      updated_at TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
      CONSTRAINT employee_profiles_org_id_uq UNIQUE (organization_id, id),
      CONSTRAINT employee_profiles_org_person_uq UNIQUE (organization_id, person_id),
      CONSTRAINT employee_profiles_org_fk FOREIGN KEY (organization_id) REFERENCES organizations(id) ON DELETE RESTRICT,
      CONSTRAINT employee_profiles_person_fk FOREIGN KEY (organization_id, person_id) REFERENCES people(organization_id, id) ON DELETE RESTRICT,
      CONSTRAINT employee_profiles_dept_fk FOREIGN KEY (organization_id, department_id) REFERENCES hr_departments(organization_id, id) ON DELETE RESTRICT,
      CONSTRAINT employee_profiles_status_chk CHECK (status IN ('active', 'inactive', 'terminated')),
      INDEX employee_profiles_org_status_idx (organization_id, status, created_at)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `);

  // 3. Create retail_customer_profiles table
  await client.query(`
    CREATE TABLE IF NOT EXISTS retail_customer_profiles (
      id CHAR(36) CHARACTER SET ascii PRIMARY KEY,
      organization_id CHAR(36) CHARACTER SET ascii NOT NULL,
      person_id CHAR(36) CHARACTER SET ascii NOT NULL,
      customer_code VARCHAR(50) CHARACTER SET ascii NULL,
      notes TEXT NULL,
      status VARCHAR(20) CHARACTER SET ascii NOT NULL DEFAULT 'active',
      created_at TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
      updated_at TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
      CONSTRAINT customer_profiles_org_id_uq UNIQUE (organization_id, id),
      CONSTRAINT customer_profiles_org_person_uq UNIQUE (organization_id, person_id),
      CONSTRAINT customer_profiles_org_fk FOREIGN KEY (organization_id) REFERENCES organizations(id) ON DELETE RESTRICT,
      CONSTRAINT customer_profiles_person_fk FOREIGN KEY (organization_id, person_id) REFERENCES people(organization_id, id) ON DELETE RESTRICT,
      CONSTRAINT customer_profiles_status_chk CHECK (status IN ('active', 'inactive')),
      INDEX customer_profiles_org_status_idx (organization_id, status, created_at)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `);

  // 4. Create vendor_profiles table
  await client.query(`
    CREATE TABLE IF NOT EXISTS vendor_profiles (
      id CHAR(36) CHARACTER SET ascii PRIMARY KEY,
      organization_id CHAR(36) CHARACTER SET ascii NOT NULL,
      person_id CHAR(36) CHARACTER SET ascii NULL,
      vendor_type VARCHAR(20) CHARACTER SET ascii NOT NULL DEFAULT 'company',
      company_name VARCHAR(180) NOT NULL,
      tax_id VARCHAR(50) CHARACTER SET ascii NULL,
      email VARCHAR(320) NULL,
      phone VARCHAR(40) NULL,
      contact_person_name VARCHAR(150) NULL,
      address TEXT NULL,
      status VARCHAR(20) CHARACTER SET ascii NOT NULL DEFAULT 'active',
      created_at TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
      updated_at TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
      CONSTRAINT vendor_profiles_org_id_uq UNIQUE (organization_id, id),
      CONSTRAINT vendor_profiles_org_fk FOREIGN KEY (organization_id) REFERENCES organizations(id) ON DELETE RESTRICT,
      CONSTRAINT vendor_profiles_person_fk FOREIGN KEY (organization_id, person_id) REFERENCES people(organization_id, id) ON DELETE RESTRICT,
      CONSTRAINT vendor_profiles_type_chk CHECK (vendor_type IN ('company', 'individual')),
      CONSTRAINT vendor_profiles_status_chk CHECK (status IN ('active', 'inactive')),
      INDEX vendor_profiles_org_status_idx (organization_id, status, created_at)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `);

  // 5. Add person_id to gym_members if not present
  const gymMembersCols = await client.query("SHOW COLUMNS FROM gym_members LIKE 'person_id'");
  if (gymMembersCols.rows.length === 0) {
    await client.query(`
      ALTER TABLE gym_members
      ADD COLUMN person_id CHAR(36) CHARACTER SET ascii NULL AFTER organization_id,
      ADD CONSTRAINT gym_members_person_fk FOREIGN KEY (organization_id, person_id) REFERENCES people(organization_id, id) ON DELETE RESTRICT,
      ADD INDEX gym_members_org_person_idx (organization_id, person_id)
    `);
  }

  // 6. Add person_id and vendor_id to accounting_ledgers if not present
  const personLedgerCols = await client.query("SHOW COLUMNS FROM accounting_ledgers LIKE 'person_id'");
  if (personLedgerCols.rows.length === 0) {
    try { await client.query("ALTER TABLE accounting_ledgers DROP CHECK accounting_ledgers_type_chk"); } catch {}
    try { await client.query("ALTER TABLE accounting_ledgers DROP CHECK accounting_ledgers_customer_chk"); } catch {}
    await client.query(`
      ALTER TABLE accounting_ledgers
      ADD COLUMN person_id CHAR(36) CHARACTER SET ascii NULL AFTER member_id,
      ADD COLUMN vendor_id CHAR(36) CHARACTER SET ascii NULL AFTER person_id,
      ADD CONSTRAINT accounting_ledgers_person_fk FOREIGN KEY (organization_id, person_id) REFERENCES people(organization_id, id) ON DELETE RESTRICT,
      ADD CONSTRAINT accounting_ledgers_vendor_fk FOREIGN KEY (organization_id, vendor_id) REFERENCES vendor_profiles(organization_id, id) ON DELETE RESTRICT,
      ADD CONSTRAINT accounting_ledgers_type_chk CHECK (ledger_type IN ('customer_receivable','vendor_payable','employee_payable','revenue','cash','bank','expense','liability','equity','other')),
      ADD INDEX accounting_ledgers_org_person_idx (organization_id, person_id),
      ADD INDEX accounting_ledgers_org_vendor_idx (organization_id, vendor_id)
    `);
  }

  // 7. Backfill people records for existing gym_members
  const membersToBackfill = await client.query(
    "SELECT id, organization_id, first_name, last_name, email, phone, date_of_birth, notes, status FROM gym_members WHERE person_id IS NULL"
  );
  for (const member of membersToBackfill.rows) {
    const personId = member.id; // reuse member id for 1:1 backfill mapping safely
    await client.query(`
      INSERT IGNORE INTO people
        (id, organization_id, first_name, last_name, email, phone, date_of_birth, notes, status)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `, [
      personId,
      member.organization_id,
      member.first_name,
      member.last_name,
      member.email || null,
      member.phone || null,
      member.date_of_birth || null,
      member.notes || null,
      member.status === 'archived' ? 'archived' : 'active',
    ]);
    await client.query(
      "UPDATE gym_members SET person_id = ? WHERE id = ? AND organization_id = ?",
      [personId, member.id, member.organization_id]
    );
  }

  // 8. Backfill people records for existing staff users / organization_memberships
  const membershipsToBackfill = await client.query(`
    SELECT om.id AS membership_id, om.organization_id, om.user_id,
           u.display_name, u.father_name, u.phone, u.email, om.display_name_override, om.phone_override
    FROM organization_memberships om
    JOIN users u ON u.id = om.user_id
    LEFT JOIN people p ON p.organization_id = om.organization_id AND p.user_id = om.user_id
    WHERE p.id IS NULL
  `);
  for (const om of membershipsToBackfill.rows) {
    const personId = om.membership_id; // reuse membership id for initial backfill
    const displayName = om.display_name_override || om.display_name;
    const parts = displayName.trim().split(/\s+/);
    const firstName = parts[0] || "Staff";
    const lastName = parts.slice(1).join(" ") || "Member";
    const phone = om.phone_override || om.phone || null;
    await client.query(`
      INSERT IGNORE INTO people
        (id, organization_id, user_id, first_name, last_name, email, phone, father_name, status)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'active')
    `, [personId, om.organization_id, om.user_id, firstName, lastName, om.email, phone, om.father_name || null]);
  }

  // 9. Insert permissions and assign to Admin roles
  for (const [key, description] of permissions) {
    await client.query(
      "INSERT IGNORE INTO permissions (`key`, description) VALUES (?, ?)",
      [key, description]
    );
  }

  await client.query(`
    INSERT IGNORE INTO role_permissions (role_id, permission_id)
    SELECT roles.id, permissions.id FROM roles CROSS JOIN permissions
    WHERE roles.key = 'admin' AND roles.is_system = TRUE
      AND permissions.key IN (${permissions.map(() => "?").join(",")})
  `, permissions.map(([key]) => key));
}

async function down(client) {
  // 1. Drop FK and indexes from accounting_ledgers if present
  const personLedgerCols = await client.query("SHOW COLUMNS FROM accounting_ledgers LIKE 'person_id'");
  if (personLedgerCols.rows.length > 0) {
    await client.query("ALTER TABLE accounting_ledgers DROP FOREIGN KEY accounting_ledgers_person_fk");
    await client.query("ALTER TABLE accounting_ledgers DROP FOREIGN KEY accounting_ledgers_vendor_fk");
    await client.query("ALTER TABLE accounting_ledgers DROP INDEX accounting_ledgers_org_person_idx");
    await client.query("ALTER TABLE accounting_ledgers DROP INDEX accounting_ledgers_org_vendor_idx");
    await client.query("ALTER TABLE accounting_ledgers DROP COLUMN person_id, DROP COLUMN vendor_id");
  }

  // 2. Drop FK and index from gym_members if present
  const gymMembersCols = await client.query("SHOW COLUMNS FROM gym_members LIKE 'person_id'");
  if (gymMembersCols.rows.length > 0) {
    await client.query("ALTER TABLE gym_members DROP FOREIGN KEY gym_members_person_fk");
    await client.query("ALTER TABLE gym_members DROP INDEX gym_members_org_person_idx");
    await client.query("ALTER TABLE gym_members DROP COLUMN person_id");
  }

  // 3. Drop child role profile tables
  await client.query("DROP TABLE IF EXISTS vendor_profiles");
  await client.query("DROP TABLE IF EXISTS retail_customer_profiles");
  await client.query("DROP TABLE IF EXISTS employee_profiles");

  // 4. Drop people parent table
  await client.query("DROP TABLE IF EXISTS people");

  // 5. Delete permissions
  await client.query(
    `DELETE FROM permissions WHERE \`key\` IN (${permissions.map(() => "?").join(",")})`,
    permissions.map(([key]) => key)
  );
}

module.exports = { up, down, permissions };

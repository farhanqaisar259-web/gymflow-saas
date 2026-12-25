const statement = `CREATE TABLE IF NOT EXISTS hr_departments (
  id CHAR(36) CHARACTER SET ascii PRIMARY KEY,
  organization_id CHAR(36) CHARACTER SET ascii NOT NULL,
  code VARCHAR(30) CHARACTER SET ascii NOT NULL,
  name VARCHAR(120) NOT NULL,
  description VARCHAR(1000) NULL,
  status VARCHAR(20) CHARACTER SET ascii NOT NULL DEFAULT 'active',
  created_by_user_id CHAR(36) CHARACTER SET ascii NULL,
  updated_by_user_id CHAR(36) CHARACTER SET ascii NULL,
  created_at TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  updated_at TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  CONSTRAINT hr_departments_org_code_uq UNIQUE (organization_id, code),
  CONSTRAINT hr_departments_org_name_uq UNIQUE (organization_id, name),
  CONSTRAINT hr_departments_org_id_uq UNIQUE (organization_id, id),
  CONSTRAINT hr_departments_org_fk FOREIGN KEY (organization_id) REFERENCES organizations(id) ON DELETE RESTRICT,
  CONSTRAINT hr_departments_created_by_fk FOREIGN KEY (created_by_user_id) REFERENCES users(id) ON DELETE SET NULL,
  CONSTRAINT hr_departments_updated_by_fk FOREIGN KEY (updated_by_user_id) REFERENCES users(id) ON DELETE SET NULL,
  CONSTRAINT hr_departments_status_chk CHECK (status IN ('active','inactive')),
  INDEX hr_departments_org_status_name_idx (organization_id, status, name)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`;

const permissions = [
  ["hr.departments.read", "View gym staff departments"],
  ["hr.departments.create", "Create gym staff departments"],
  ["hr.departments.update", "Edit gym staff departments"],
  ["hr.departments.status.manage", "Activate or deactivate gym staff departments"],
];

async function up(client) {
  await client.query(statement);
  for (const [key, description] of permissions) {
    await client.query("INSERT IGNORE INTO permissions (`key`, description) VALUES (?, ?)",
      [key, description]);
  }
  await client.query(`INSERT IGNORE INTO role_permissions (role_id, permission_id)
    SELECT roles.id, permissions.id FROM roles CROSS JOIN permissions
    WHERE roles.key = 'admin' AND roles.is_system = TRUE
      AND permissions.key IN (${permissions.map(() => "?").join(",")})`,
  permissions.map(([key]) => key));
}

async function down(client) {
  await client.query("DROP TABLE IF EXISTS hr_departments");
  await client.query(`DELETE FROM permissions WHERE \`key\` IN (${permissions.map(() => "?").join(",")})`,
    permissions.map(([key]) => key));
}

module.exports = { up, down, statement, permissions };

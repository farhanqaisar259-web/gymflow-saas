const permission = ["settings.appearance.manage", "Manage organization appearance settings"];

async function up(db) {
  await db.query(`CREATE TABLE organization_appearance_settings (
    organization_id CHAR(36) CHARACTER SET ascii PRIMARY KEY,
    settings_json JSON NOT NULL,
    updated_by_user_id CHAR(36) CHARACTER SET ascii NULL,
    updated_at TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
    FOREIGN KEY(organization_id) REFERENCES organizations(id) ON DELETE CASCADE,
    FOREIGN KEY(updated_by_user_id) REFERENCES users(id) ON DELETE SET NULL
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`);
  await db.query("INSERT IGNORE INTO permissions(`key`,description) VALUES(?,?)", permission);
  await db.query(`INSERT IGNORE INTO role_permissions(role_id,permission_id)
    SELECT r.id,p.id FROM roles r JOIN permissions p ON p.key=?
    WHERE (r.key='admin' AND r.is_system=TRUE) OR LOWER(r.name)='manager' OR r.key='manager'`,
    [permission[0]]);
}

async function down() {
  throw new Error("Appearance settings require a supervised rollback so active organization presentation is not silently lost.");
}

module.exports = { up, down, permission };

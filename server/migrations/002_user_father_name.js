async function hasColumn(client, tableName, columnName) {
  const result = await client.query(
    `SELECT COUNT(*) AS count
       FROM information_schema.columns
      WHERE table_schema = DATABASE() AND table_name = ? AND column_name = ?`,
    [tableName, columnName]
  );
  return Number(result.rows[0].count) > 0;
}

async function up(client) {
  if (!(await hasColumn(client, "users", "father_name"))) {
    await client.query("ALTER TABLE users ADD COLUMN father_name VARCHAR(150) NULL AFTER display_name");
  }
  if (!(await hasColumn(client, "organization_memberships", "father_name_override"))) {
    await client.query(`ALTER TABLE organization_memberships
      ADD COLUMN father_name_override VARCHAR(150) NULL AFTER display_name_override`);
  }
}

async function down(client) {
  if (await hasColumn(client, "organization_memberships", "father_name_override")) {
    await client.query("ALTER TABLE organization_memberships DROP COLUMN father_name_override");
  }
  if (await hasColumn(client, "users", "father_name")) {
    await client.query("ALTER TABLE users DROP COLUMN father_name");
  }
}

module.exports = { up, down };

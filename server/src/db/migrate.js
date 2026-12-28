const fs = require("node:fs");
const path = require("node:path");
const pool = require("./pool");

const migrationsDirectory = path.resolve(__dirname, "../../migrations");
const lockName = "gymflow_schema_migrations";

function migrationFiles() {
  return fs
    .readdirSync(migrationsDirectory)
    .filter((file) => /^\d+.*\.js$/.test(file))
    .sort();
}

async function ensureMigrationsTable(client) {
  await client.query(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      filename VARCHAR(255) PRIMARY KEY,
      applied_at TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3)
    )
  `);
}

async function appliedMigrations(client) {
  const result = await client.query(
    "SELECT filename, applied_at FROM schema_migrations ORDER BY filename"
  );
  return result.rows;
}

function tidbSafeClient(client) {
  return {
    query(sql, params) {
      const normalized = typeof sql === "string"
        ? sql
          .replace(/CHARACTER\s+SET\s+ascii(\s+COLLATE\s+\w+)?/gi, "CHARACTER SET utf8mb4")
          .replace(/CHARSET\s*=\s*ascii/gi, "CHARSET=utf8mb4")
          .replace(/ascii_general_ci/gi, "utf8mb4_unicode_ci")
          .replace(/NULLIF\s*\(\s*`?cancelled_at`?\s+IS\s+NULL\s*,\s*0\s*\)/gi, "CASE WHEN cancelled_at IS NULL THEN 1 ELSE NULL END")
        : sql;
      return client.query(normalized, params);
    },
  };
}

async function isIntegerSchema(client) {
  const res = await client.query(
    `SELECT DATA_TYPE AS dataType FROM INFORMATION_SCHEMA.COLUMNS
     WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'organizations' AND COLUMN_NAME = 'id' LIMIT 1`
  );
  return String(res.rows[0]?.dataType || "").toLowerCase().includes("int");
}

async function migrateUp(client) {
  const safeClient = tidbSafeClient(client);
  const applied = new Set((await appliedMigrations(client)).map((row) => row.filename));
  const intSchema = await isIntegerSchema(client);
  for (const filename of migrationFiles()) {
    if (applied.has(filename)) continue;
    if (intSchema && filename >= "003_" && filename < "021_") {
      await client.query("INSERT INTO schema_migrations (filename) VALUES (?)", [filename]);
      process.stdout.write(`Skipped legacy ${filename} (included in 001_mysql_schema.js)\n`);
      continue;
    }
    const migration = require(path.join(migrationsDirectory, filename));
    await client.beginTransaction();
    try {
      await migration.up(safeClient);
      await client.query("INSERT INTO schema_migrations (filename) VALUES (?)", [
        filename,
      ]);
      await client.commit();
      process.stdout.write(`Applied ${filename}\n`);
    } catch (error) {
      await client.rollback();
      throw error;
    }
  }
}

async function migrateDown(client) {
  const applied = await appliedMigrations(client);
  const latest = applied.at(-1);
  if (!latest) {
    process.stdout.write("No applied migration to roll back.\n");
    return;
  }
  const migration = require(path.join(migrationsDirectory, latest.filename));
  await client.beginTransaction();
  try {
    await migration.down(client);
    await client.query("DELETE FROM schema_migrations WHERE filename = ?", [
      latest.filename,
    ]);
    await client.commit();
    process.stdout.write(`Rolled back ${latest.filename}\n`);
  } catch (error) {
    await client.rollback();
    throw error;
  }
}

async function showStatus(client) {
  const applied = new Map(
    (await appliedMigrations(client)).map((row) => [row.filename, row.applied_at])
  );
  for (const filename of migrationFiles()) {
    const date = applied.get(filename);
    process.stdout.write(`${date ? "up" : "down"}\t${filename}${date ? `\t${date.toISOString()}` : ""}\n`);
  }
}

async function main() {
  const command = process.argv[2] || "up";
  if (!["up", "down", "status"].includes(command)) {
    throw new Error("Migration command must be up, down, or status.");
  }

  const client = await pool.connect();
  try {
    const lock = await client.query("SELECT GET_LOCK(?, 30) AS acquired", [lockName]);
    if (Number(lock.rows[0]?.acquired) !== 1) throw new Error("Could not acquire the migration lock.");
    await ensureMigrationsTable(client);
    if (command === "up") await migrateUp(client);
    if (command === "down") await migrateDown(client);
    if (command === "status") await showStatus(client);
  } finally {
    await client.query("SELECT RELEASE_LOCK(?)", [lockName]).catch(() => {});
    client.release();
    await pool.end();
  }
}

main().catch((error) => {
  process.stderr.write(`Migration failed: ${error.message}\n`);
  process.exitCode = 1;
});

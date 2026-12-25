const { randomUUID } = require("node:crypto");
const { spawn } = require("node:child_process");
const path = require("node:path");
const { readFileSync } = require("node:fs");
const mysql = require("mysql2/promise");
const config = require("../config/env");

function run(args, env) {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, args, { cwd: path.resolve(__dirname, "../.."), env, stdio: "inherit", windowsHide: true });
    child.on("error", reject); child.on("exit", (code) => code === 0 ? resolve() : reject(new Error(`Test command exited ${code}`)));
  });
}
async function main() {
  if (config.isProduction || !["127.0.0.1", "localhost", "::1"].includes(config.database.host)) {
    throw new Error("Automatic test-database provisioning is allowed only on a local non-production MySQL server.");
  }
  const databaseName = `gymflow_test_${randomUUID().replaceAll("-", "")}`;
  if (!/^gymflow_test_[a-f0-9]{32}$/.test(databaseName) || databaseName === config.database.database) throw new Error("Unsafe test database target");
  const { database: _unused, ...connectionOptions } = config.database;
  const connection = await mysql.createConnection({ ...connectionOptions,
    ...(config.databaseTls.enabled ? { ssl: { rejectUnauthorized: true, verifyIdentity: true,
      ...(config.databaseTls.caFile ? { ca: readFileSync(config.databaseTls.caFile) } : {}) } } : {}),
  });
  let created = false;
  try {
    await connection.query(`CREATE DATABASE \`${databaseName}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`);
    created = true;
    console.log("Created isolated test database; the configured application database is not used.");
    const env = { ...process.env, NODE_ENV: "test", DB_NAME: databaseName, TEST_DB_NAME: databaseName,
      RUN_DB_TESTS: "true", OPENAI_API_KEY: "test-mock-key", GEMINI_API_KEY: "test-mock-key", google_gemini_api: "test-mock-key" };
    await run(["src/db/migrate.js", "up"], env);
    await run(["src/db/migrate.js", "status"], env);
    const target = process.argv[2] || "test/*.test.js";
    await run(["--test", "--test-concurrency=1", target], env);
  } finally {
    if (created) {
      // Exact generated identifier, never a supplied database, wildcard or default.
      await connection.query(`DROP DATABASE \`${databaseName}\``);
      console.log("Removed only the newly created isolated test database and its disposable fixtures.");
    }
    await connection.end();
  }
}
main().catch((error) => { console.error(error.code || error.message); process.exitCode = 1; });

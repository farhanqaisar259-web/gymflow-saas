const pool = require("./pool");

async function main() {
  const connection = await pool.connect();
  try {
    const result = await connection.query("SELECT VERSION() AS version, DATABASE() AS database_name");
    const row = result.rows[0];
    await connection.beginTransaction();
    await connection.query("SELECT 1 AS transaction_check");
    await connection.rollback();
    process.stdout.write(JSON.stringify({
      connected: true,
      database: row.database_name,
      mysqlVersion: row.version,
      transaction: "rollback-ok",
    }) + "\n");
  } finally {
    connection.release();
    await pool.end();
  }
}

main().catch((error) => {
  process.stderr.write(`Database check failed: ${error.code || "DB_ERROR"}\n`);
  process.exitCode = 1;
});

const mysql = require("mysql2/promise");
const config = require("../config/env");
const { readFileSync } = require("node:fs");

const ssl = config.databaseTls.enabled ? { rejectUnauthorized: true, verifyIdentity: true,
  ...(config.databaseTls.caFile ? { ca: readFileSync(config.databaseTls.caFile) } : {}) } : undefined;

const mysqlPool = mysql.createPool({
  ...config.database,
  ...(ssl ? { ssl } : {}),
  connectionLimit: 10,
  connectTimeout: 5000,
  timezone: "Z",
  dateStrings: ["DATE"],
  decimalNumbers: true,
  namedPlaceholders: false,
});

// timezone: 'Z' controls JS serialization, not MySQL CURRENT_TIMESTAMP/DATE.
// Initialize every physical connection before queued application statements.
mysqlPool.on("connection", (connection) => {
  connection.query("SET time_zone = '+00:00'", (error) => {
    if (error) {
      process.stderr.write('{"level":"error","event":"database_timezone_initialization_failed"}\n');
      connection.destroy();
    }
  });
});

function wrap(executor) {
  return {
    async query(sql, parameters = []) {
      const [rows] = await executor.query(sql, parameters);
      if (Array.isArray(rows)) return { rows, rowCount: rows.length };
      return {
        rows: [],
        rowCount: rows.affectedRows,
        affectedRows: rows.affectedRows,
        insertId: rows.insertId,
      };
    },
  };
}

module.exports = {
  ...wrap(mysqlPool),
  async connect() {
    const connection = await mysqlPool.getConnection();
    return {
      ...wrap(connection),
      beginTransaction: () => connection.beginTransaction(),
      commit: () => connection.commit(),
      rollback: () => connection.rollback(),
      release: () => connection.release(),
    };
  },
  end: () => mysqlPool.end(),
};

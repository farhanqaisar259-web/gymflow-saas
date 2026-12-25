const test = require("node:test");
const assert = require("node:assert/strict");
const { randomUUID } = require("node:crypto");
const mysql = require("mysql2/promise");
const config = require("../src/config/env");
const migration001 = require("../migrations/001_mysql_schema");
const migration002 = require("../migrations/002_user_father_name");
const migration003 = require("../migrations/003_accounting_admissions");
const migration004 = require("../migrations/004_hr_departments");
const migration005 = require("../migrations/005_game_results");
const migration006 = require("../migrations/006_gym_runner");
const migration007 = require("../migrations/007_emoji_bounce");

const enabled = require("./helpers/test-database").databaseTestsEnabled();

function clientFor(connection) {
  return {
    async query(sql, parameters = []) {
      const [rows] = await connection.query(sql, parameters);
      return Array.isArray(rows)
        ? { rows, rowCount: rows.length }
        : { rows: [], rowCount: rows.affectedRows, affectedRows: rows.affectedRows };
    },
  };
}

test("fresh 001-007 chain and standalone Emoji Bounce upgrade create the same game schema",
  { skip: !enabled }, async () => {
    const databaseName = `gymflow_games_audit_${randomUUID().replaceAll("-", "")}`;
    assert.match(databaseName, /^gymflow_games_audit_[a-f0-9]{32}$/);
    const connection = await mysql.createConnection({
      host: config.database.host,
      port: config.database.port,
      user: config.database.user,
      password: config.database.password,
    });

    try {
      await connection.query(`CREATE DATABASE \`${databaseName}\`
        CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`);
      await connection.changeUser({ database: databaseName });
      const client = clientFor(connection);

      for (const migration of [migration001, migration002, migration003, migration004,
        migration005, migration006, migration007]) {
        await migration.up(client);
      }

      const table = await client.query(`SELECT COUNT(*) AS total
        FROM information_schema.tables
        WHERE table_schema = DATABASE() AND table_name = 'game_results'`);
      assert.equal(Number(table.rows[0].total), 1);

      const constraints = await client.query(`SELECT constraint_name, constraint_type
        FROM information_schema.table_constraints
        WHERE table_schema = DATABASE() AND table_name = 'game_results'`);
      const constraintNames = new Set(constraints.rows.map((row) => row.constraint_name));
      for (const name of ["game_results_org_user_run_uq", "game_results_org_fk",
        "game_results_user_fk", "game_results_game_chk", "game_results_difficulty_chk",
        "game_results_score_chk", "game_results_duration_chk"]) {
        assert.ok(constraintNames.has(name), `Missing constraint ${name}`);
      }

      const indexes = await client.query(`SELECT DISTINCT index_name
        FROM information_schema.statistics
        WHERE table_schema = DATABASE() AND table_name = 'game_results'`);
      const indexNames = new Set(indexes.rows.map((row) => row.index_name));
      for (const name of ["game_results_org_user_run_uq", "game_results_leaderboard_idx",
        "game_results_org_completed_idx", "game_results_org_user_game_idx"]) {
        assert.ok(indexNames.has(name), `Missing index ${name}`);
      }

      await migration007.down(client);
      await migration007.up(client);
      const upgraded = await client.query(`SELECT COUNT(*) AS total
        FROM information_schema.tables
        WHERE table_schema = DATABASE() AND table_name = 'game_results'`);
      assert.equal(Number(upgraded.rows[0].total), 1);
      const createTable = await client.query("SHOW CREATE TABLE game_results");
      assert.match(Object.values(createTable.rows[0]).join(" "), /runner/);
      assert.match(Object.values(createTable.rows[0]).join(" "), /emoji-bounce/);
    } finally {
      await connection.changeUser({ database: config.database.database }).catch(() => {});
      await connection.query(`DROP DATABASE IF EXISTS \`${databaseName}\``);
      await connection.end();
    }
  });

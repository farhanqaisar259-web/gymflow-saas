const test = require("node:test");
const assert = require("node:assert/strict");
const { randomUUID } = require("node:crypto");
const mysql = require("mysql2/promise");
const config = require("../src/config/env");
const migrations = [
  require("../migrations/001_mysql_schema"),
  require("../migrations/002_user_father_name"),
  require("../migrations/003_accounting_admissions"),
  require("../migrations/004_hr_departments"),
  require("../migrations/005_game_results"),
  require("../migrations/006_gym_runner"),
  require("../migrations/007_emoji_bounce"),
  require("../migrations/008_personal_ai"),
];
const approvalMigration = require("../migrations/010_ai_action_approvals");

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

test("fresh 001-008 migration chain creates reversible Personal AI tenant storage",
  { skip: !enabled }, async () => {
    const databaseName = `gymflow_ai_audit_${randomUUID().replaceAll("-", "")}`;
    assert.match(databaseName, /^gymflow_ai_audit_[a-f0-9]{32}$/);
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
      for (const migration of migrations) await migration.up(client);

      const tables = await client.query(`SELECT table_name
        FROM information_schema.tables WHERE table_schema=DATABASE()
          AND table_name IN ('ai_conversations','ai_messages')`);
      assert.deepEqual(new Set(tables.rows.map((row) => row.TABLE_NAME || row.table_name)),
        new Set(["ai_conversations", "ai_messages"]));

      const constraints = await client.query(`SELECT table_name, constraint_name
        FROM information_schema.table_constraints WHERE table_schema=DATABASE()
          AND table_name IN ('ai_conversations','ai_messages')`);
      const names = new Set(constraints.rows.map((row) => row.CONSTRAINT_NAME || row.constraint_name));
      for (const name of [
        "ai_conversations_org_fk", "ai_conversations_user_fk", "ai_conversations_mode_chk",
        "ai_messages_org_user_request_uq", "ai_messages_conversation_fk",
        "ai_messages_user_fk", "ai_messages_reply_fk", "ai_messages_role_chk",
        "ai_messages_shape_chk",
      ]) assert.ok(names.has(name), `Missing constraint ${name}`);

      const indexes = await client.query(`SELECT DISTINCT index_name
        FROM information_schema.statistics WHERE table_schema=DATABASE()
          AND table_name IN ('ai_conversations','ai_messages')`);
      const indexNames = new Set(indexes.rows.map((row) => row.INDEX_NAME || row.index_name));
      for (const name of [
        "ai_conversations_org_user_updated_idx", "ai_conversations_org_user_created_idx",
        "ai_messages_org_user_created_idx", "ai_messages_org_conversation_created_idx",
        "ai_messages_conversation_created_idx",
      ]) assert.ok(indexNames.has(name), `Missing index ${name}`);

      const references = await client.query(`SELECT constraint_name, delete_rule
        FROM information_schema.referential_constraints WHERE constraint_schema=DATABASE()
          AND table_name='ai_messages'`);
      const deleteRules = Object.fromEntries(references.rows.map((row) => [
        row.CONSTRAINT_NAME || row.constraint_name,
        row.DELETE_RULE || row.delete_rule,
      ]));
      assert.equal(deleteRules.ai_messages_conversation_fk, "CASCADE");
      assert.equal(deleteRules.ai_messages_reply_fk, "CASCADE");
      assert.equal(deleteRules.ai_messages_user_fk, "RESTRICT");

      const identifiers = await client.query(`SELECT table_name, column_name,
          data_type, character_maximum_length
        FROM information_schema.columns WHERE table_schema=DATABASE()
          AND table_name IN ('ai_conversations','ai_messages') AND column_name='id'`);
      assert.equal(identifiers.rows.length, 2);
      assert.ok(identifiers.rows.every((row) =>
        (row.DATA_TYPE || row.data_type) === "char" &&
        Number(row.CHARACTER_MAXIMUM_LENGTH || row.character_maximum_length) === 36));

      // Migration 001 loads the current authoritative schema, which already includes
      // ai_action_approvals and its FK to ai_conversations. Roll that dependent schema
      // back before exercising migration 008, then restore it in dependency order.
      const laterAiTables = await client.query(`SELECT COUNT(*) AS total
        FROM information_schema.tables WHERE table_schema=DATABASE()
          AND table_name IN ('ai_memories','ai_action_approvals')`);
      assert.equal(Number(laterAiTables.rows[0].total), 1);
      await approvalMigration.down(client);
      await migrations.at(-1).down(client);
      const removed = await client.query(`SELECT COUNT(*) AS total
        FROM information_schema.tables WHERE table_schema=DATABASE()
          AND table_name IN ('ai_conversations','ai_messages')`);
      assert.equal(Number(removed.rows[0].total), 0);
      await migrations.at(-1).up(client);
      const restored = await client.query(`SELECT COUNT(*) AS total
        FROM information_schema.tables WHERE table_schema=DATABASE()
          AND table_name IN ('ai_conversations','ai_messages')`);
      assert.equal(Number(restored.rows[0].total), 2);
      await approvalMigration.up(client);
    } finally {
      await connection.changeUser({ database: config.database.database }).catch(() => {});
      await connection.query(`DROP DATABASE IF EXISTS \`${databaseName}\``);
      await connection.end();
    }
  });

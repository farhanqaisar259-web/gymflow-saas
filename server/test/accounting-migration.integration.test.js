const { after, test } = require("node:test");
const assert = require("node:assert/strict");
const { randomUUID } = require("node:crypto");
const pool = require("../src/db/pool");
const migration = require("../migrations/012_core_accounting_engine");
const enabled = require("./helpers/test-database").databaseTestsEnabled();
after(async()=>pool.end());

test("migration 012 rolls back safely and upgrades a representative 011 schema",{skip:!enabled},async()=>{
  const db=await pool.connect();
  try{
    await migration.down(db);
    const columnsAfterDown=await db.query("SHOW COLUMNS FROM accounting_ledgers LIKE 'account_category'");
    assert.equal(columnsAfterDown.rowCount,0);
    const organizationId=randomUUID(), memberId=randomUUID();
    await db.query("INSERT INTO organizations(id,name,slug) VALUES (?,?,?)",[organizationId,"Upgrade Gym",`upgrade-${randomUUID().slice(0,8)}`]);
    await db.query("INSERT INTO gym_members(id,organization_id,first_name,last_name,joined_on) VALUES (?,?,?,?,UTC_DATE())",
      [memberId,organizationId,"Existing","Member"]);
    await db.query(`INSERT INTO accounting_ledgers(id,organization_id,member_id,code,name,ledger_type)
      VALUES (?,?,?,?,?,'customer_receivable')`,[randomUUID(),organizationId,memberId,"CUST-LEGACY","Existing Member"]);
    await migration.up(db);
    const upgraded=await db.query(`SELECT p.account_category,p.control_account_id,c.system_key
      FROM accounting_ledgers p JOIN accounting_ledgers c ON c.id=p.control_account_id AND c.organization_id=p.organization_id
      WHERE p.organization_id=? AND p.member_id=?`,[organizationId,memberId]);
    assert.equal(upgraded.rows[0].account_category,"asset");
    assert.equal(upgraded.rows[0].system_key,"accounts_receivable");
  }finally{db.release();}
});

const { after, test } = require("node:test");
const assert = require("node:assert/strict");
const { randomUUID } = require("node:crypto");
const { readFileSync } = require("node:fs");
const path = require("node:path");
const pool = require("../src/db/pool");
const commerce = require("../src/modules/commerce/commerce.service");
const { databaseTestsEnabled } = require("./helpers/test-database");

const enabled = databaseTestsEnabled();
after(async () => pool.end());

test("simultaneous transfers serialize one shared stock balance without partial writes",
  { skip: !enabled }, async () => {
    const organizationId = randomUUID();
    const otherOrganizationId = randomUUID();
    const actorUserId = randomUUID();
    const suffix = randomUUID().slice(0, 8);
    await pool.query("INSERT INTO organizations(id,name,slug) VALUES(?,?,?),(?,?,?)", [
      organizationId, "Transfer Race Gym", `transfer-race-${suffix}`,
      otherOrganizationId, "Other Transfer Gym", `other-transfer-${suffix}`,
    ]);
    await pool.query("INSERT INTO users(id,email,display_name) VALUES(?,?,?)", [
      actorUserId, `transfer-${suffix}@example.test`, "Transfer Operator",
    ]);
    const productId = (await pool.query(
      "INSERT INTO products(organization_id,name,description,price,sku,purchase_cost) VALUES(?,?,?,?,?,?)",
      [organizationId, "Shared Stock", "Concurrency fixture", "5.00", `RACE-${suffix}`, "2.00"],
    )).insertId;
    const source = await commerce.createLocation({organizationId,data:{code:"SOURCE",name:"Source"}});
    const destinationA = await commerce.createLocation({organizationId,data:{code:"DEST-A",name:"Destination A"}});
    const destinationB = await commerce.createLocation({organizationId,data:{code:"DEST-B",name:"Destination B"}});
    const foreignDestination = await commerce.createLocation({organizationId:otherOrganizationId,data:{code:"FOREIGN",name:"Foreign"}});
    await pool.query(
      "INSERT INTO inventory_balances(organization_id,location_id,product_id,quantity,average_cost) VALUES(?,?,?,?,?)",
      [organizationId,source.id,productId,10,2],
    );

    const beforeTransactions = await pool.query(
      "SELECT COUNT(*) count FROM accounting_transactions WHERE organization_id=?", [organizationId]);
    const transfer = (toLocationId, key) => commerce.transfer({
      organizationId, actorUserId,
      data:{fromLocationId:source.id,toLocationId,reason:"Concurrent replenishment",
        idempotencyKey:key,lines:[{productId,quantity:7}]},
    });
    const outcomes = await Promise.allSettled([
      transfer(destinationA.id, `race-a-${suffix}`),
      transfer(destinationB.id, `race-b-${suffix}`),
    ]);
    assert.equal(outcomes.filter((outcome) => outcome.status === "fulfilled").length, 1);
    const rejected = outcomes.find((outcome) => outcome.status === "rejected");
    assert.equal(rejected.reason.code, "CONFLICT");
    assert.match(rejected.reason.message, /Insufficient stock for transfer/);

    const balances = await pool.query(
      "SELECT location_id,quantity,average_cost FROM inventory_balances WHERE organization_id=? AND product_id=?",
      [organizationId,productId]);
    const byLocation = new Map(balances.rows.map((row) => [row.location_id, row]));
    assert.equal(Number(byLocation.get(source.id).quantity), 3);
    assert.equal(Number(byLocation.get(destinationA.id)?.quantity || 0) +
      Number(byLocation.get(destinationB.id)?.quantity || 0), 7);
    assert.equal(balances.rows.reduce((sum, row) => sum + Number(row.quantity), 0), 10);
    assert.equal(balances.rows.reduce((sum, row) =>
      sum + Number(row.quantity) * Number(row.average_cost), 0), 20);

    const persisted = await pool.query(
      "SELECT COUNT(*) count FROM inventory_transfers WHERE organization_id=?", [organizationId]);
    const lines = await pool.query(
      "SELECT COUNT(*) count FROM inventory_transfer_lines WHERE organization_id=?", [organizationId]);
    const movements = await pool.query(
      "SELECT COUNT(*) count,SUM(quantity_delta) net_quantity FROM inventory_movements WHERE organization_id=? AND movement_type='transfer'",
      [organizationId]);
    const audits = await pool.query(
      "SELECT COUNT(*) count FROM security_audit_logs WHERE organization_id=? AND event_type='inventory.transferred'",
      [organizationId]);
    assert.equal(Number(persisted.rows[0].count), 1);
    assert.equal(Number(lines.rows[0].count), 1);
    assert.equal(Number(movements.rows[0].count), 2);
    assert.equal(Number(movements.rows[0].net_quantity), 0);
    assert.equal(Number(audits.rows[0].count), 1);

    await assert.rejects(transfer(foreignDestination.id, `foreign-${suffix}`),
      (error) => error.code === "VALIDATION_ERROR" && error.status === 422);
    assert.equal(Number((await pool.query(
      "SELECT COUNT(*) count FROM inventory_transfers WHERE organization_id=?", [organizationId])).rows[0].count), 1);
    assert.equal(Number((await pool.query(
      "SELECT COUNT(*) count FROM inventory_balances WHERE organization_id=?", [otherOrganizationId])).rows[0].count), 0);

    const afterTransactions = await pool.query(
      "SELECT COUNT(*) count FROM accounting_transactions WHERE organization_id=?", [organizationId]);
    assert.equal(Number(afterTransactions.rows[0].count), Number(beforeTransactions.rows[0].count));
    const imbalanced = await pool.query(`SELECT transaction_id FROM accounting_transaction_entries
      GROUP BY transaction_id HAVING SUM(debit_amount)<>SUM(credit_amount)`);
    assert.equal(imbalanced.rowCount, 0);

    const routes = readFileSync(path.resolve(__dirname,
      "../src/modules/commerce/commerce.routes.js"), "utf8");
    assert.match(routes, /r\.use\(auth\)/);
    assert.match(routes, /r\.post\("\/transfers",csrf,permit\("inventory\.transfer"\)/);
  });

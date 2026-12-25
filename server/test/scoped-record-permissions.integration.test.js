const { after, test } = require("node:test");
const assert = require("node:assert/strict");
const { randomUUID } = require("node:crypto");
const pool = require("../src/db/pool");
const { createApp } = require("../src/app");
const { hashPassword } = require("../src/modules/auth/password");
const { databaseTestsEnabled } = require("./helpers/test-database");

const enabled = databaseTestsEnabled();
after(async () => pool.end());

test("polymorphic HR and commerce reads enforce their domain-specific permission", { skip: !enabled }, async () => {
  const organizationId = randomUUID();
  const userId = randomUUID();
  const membershipId = randomUUID();
  const roleId = randomUUID();
  const suffix = randomUUID().slice(0, 8);
  const password = "Scoped permission test 123!";

  await pool.query("INSERT INTO organizations(id,name,slug) VALUES(?,?,?)", [organizationId, "Scoped Reads Gym", `scoped-reads-${suffix}`]);
  await pool.query("INSERT INTO users(id,email,display_name) VALUES(?,?,?)", [userId, `scoped-${suffix}@example.test`, "Scoped Reader"]);
  await pool.query("INSERT INTO user_credentials(user_id,password_hash) VALUES(?,?)", [userId, await hashPassword(password)]);
  await pool.query("INSERT INTO organization_memberships(id,organization_id,user_id) VALUES(?,?,?)", [membershipId, organizationId, userId]);
  await pool.query("INSERT INTO roles(id,organization_id,`key`,name) VALUES(?,?,?,?)", [roleId, organizationId, `scoped-${suffix}`, "Scoped reader"]);
  await pool.query("INSERT INTO membership_roles(organization_membership_id,role_id,organization_id) VALUES(?,?,?)", [membershipId, roleId, organizationId]);

  const server = createApp().listen(0);
  await new Promise((resolve) => server.once("listening", resolve));
  const base = `http://127.0.0.1:${server.address().port}/api/v1`;
  try {
    const login = await fetch(`${base}/auth/login`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email: `scoped-${suffix}@example.test`, password }) });
    assert.equal(login.status, 200);
    const cookie = (login.headers.getSetCookie?.() || [login.headers.get("set-cookie")].filter(Boolean)).map((value) => value.split(";", 1)[0]).join("; ");
    const headers = { Cookie: cookie, "X-Organization-Id": organizationId };
    const grantOnly = async (permission) => {
      await pool.query("DELETE FROM role_permissions WHERE role_id=?", [roleId]);
      await pool.query("INSERT INTO role_permissions(role_id,permission_id) SELECT ?,id FROM permissions WHERE `key`=?", [roleId, permission]);
    };
    const expectStatuses = async (paths, status) => {
      for (const path of paths) assert.equal((await fetch(`${base}${path}`, { headers })).status, status, path);
    };

    await grantOnly("purchasing.read");
    await expectStatuses(["/commerce/orders", "/commerce/receipts", "/commerce/bills"], 200);
    await expectStatuses(["/commerce/sales", "/commerce/movements"], 403);
    await grantOnly("retail.read");
    await expectStatuses(["/commerce/sales"], 200);
    await expectStatuses(["/commerce/orders", "/commerce/movements"], 403);
    await grantOnly("inventory.read");
    await expectStatuses(["/commerce/movements"], 200);
    await expectStatuses(["/commerce/orders", "/commerce/sales"], 403);
    assert.equal((await fetch(`${base}/commerce/unknown`, { headers })).status, 404);

    const hrCases = [
      ["attendance", "hr.attendance.read"],
      ["leave", "hr.leave.read"],
      ["tasks", "hr.tasks.read"],
      ["payroll", "hr.payroll.read"],
      ["loans", "hr.loans.read"],
    ];
    for (const [type, permission] of hrCases) {
      await grantOnly(permission);
      await expectStatuses([`/hr/records/${type}`], 200);
      const otherType = type === "attendance" ? "payroll" : "attendance";
      await expectStatuses([`/hr/records/${otherType}`], 403);
    }
    await grantOnly("hr.employees.manage");
    await expectStatuses(hrCases.map(([type]) => `/hr/records/${type}`), 403);
    assert.equal((await fetch(`${base}/hr/records/unknown`, { headers })).status, 404);
  } finally {
    server.closeAllConnections?.();
    await new Promise((resolve) => server.close(resolve));
  }
});

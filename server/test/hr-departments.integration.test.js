const { after, test } = require("node:test");
const assert = require("node:assert/strict");
const { randomUUID } = require("node:crypto");
const pool = require("../src/db/pool");
const { createApp } = require("../src/app");
const { hashPassword } = require("../src/modules/auth/password");

const enabled = require("./helpers/test-database").databaseTestsEnabled();
const password = "HR department integration 123!";
after(async () => pool.end());

function cookies(response) {
  const values = response.headers.getSetCookie?.() ||
    [response.headers.get("set-cookie")].filter(Boolean);
  const jar = values.map((value) => value.split(";", 1)[0]).join("; ");
  const csrf = /(?:^|; )gym_csrf=([^;]+)/.exec(jar)?.[1];
  return { jar, csrf: csrf && decodeURIComponent(csrf) };
}

test("HR departments enforce CRUD rules, permissions, tenant scope and audit",
  { skip: !enabled }, async () => {
    const suffix = randomUUID().slice(0, 8);
    const ids = { organization: randomUUID(), otherOrganization: randomUUID(),
      admin: randomUUID(), membership: randomUUID(), adminRole: randomUUID(),
      otherDepartment: randomUUID() };
    const server = createApp().listen(0);
    await new Promise((resolve) => server.once("listening", resolve));
    const base = `http://127.0.0.1:${server.address().port}/api/v1`;
    const request = (path, options = {}) => fetch(`${base}${path}`, options);
    try {
      await pool.query("INSERT INTO organizations (id,name,slug) VALUES (?,?,?),(?,?,?)",
        [ids.organization, "HR Integration Gym", `hr-${suffix}`,
          ids.otherOrganization, "Other HR Gym", `hr-other-${suffix}`]);
      await pool.query("INSERT INTO users (id,email,display_name) VALUES (?,?,?)",
        [ids.admin, `hr-${suffix}@example.com`, "HR Administrator"]);
      await pool.query("INSERT INTO user_credentials (user_id,password_hash) VALUES (?,?)",
        [ids.admin, await hashPassword(password)]);
      await pool.query(`INSERT INTO organization_memberships
        (id,organization_id,user_id) VALUES (?,?,?)`,
      [ids.membership, ids.organization, ids.admin]);
      await pool.query(`INSERT INTO roles (id,organization_id,\`key\`,name,is_system)
        VALUES (?,?,'admin','Administrator',TRUE)`, [ids.adminRole, ids.organization]);
      await pool.query("INSERT INTO role_permissions (role_id,permission_id) SELECT ?,id FROM permissions",
        [ids.adminRole]);
      await pool.query(`INSERT INTO membership_roles
        (organization_membership_id,role_id,organization_id) VALUES (?,?,?)`,
      [ids.membership, ids.adminRole, ids.organization]);
      await pool.query(`INSERT INTO hr_departments
        (id,organization_id,code,name) VALUES (?,?,?,?)`,
      [ids.otherDepartment, ids.otherOrganization, "OTHER", "Other Department"]);

      const login = await request("/auth/login", { method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: `hr-${suffix}@example.com`, password }) });
      assert.equal(login.status, 200);
      const session = cookies(login);
      const headers = { "Content-Type": "application/json", Cookie: session.jar,
        "X-CSRF-Token": session.csrf, "X-Organization-Id": ids.organization };

      const createdResponse = await request("/hr/departments", { method: "POST", headers,
        body: JSON.stringify({ code: "fitness_ops", name: "Fitness Operations",
          description: "Trainers and gym floor operations", organizationId: ids.otherOrganization }) });
      assert.equal(createdResponse.status, 201);
      const created = (await createdResponse.json()).data;
      assert.equal(created.code, "FITNESS_OPS");
      assert.equal(created.status, "active");
      const stored = await pool.query("SELECT organization_id FROM hr_departments WHERE id=?",
        [created.id]);
      assert.equal(stored.rows[0].organization_id, ids.organization);

      assert.equal((await request("/hr/departments", { method: "POST", headers,
        body: JSON.stringify({ code: "FITNESS_OPS", name: "Different Name" }) })).status, 409);
      assert.equal((await request("/hr/departments", { method: "POST", headers,
        body: JSON.stringify({ code: "FRONT_DESK", name: "fitness operations" }) })).status, 409);
      assert.equal((await request("/hr/departments", { method: "POST", headers,
        body: JSON.stringify({ code: "1 invalid", name: "" }) })).status, 422);

      const detail = await request(`/hr/departments/${created.id}`, { headers });
      assert.equal(detail.status, 200);
      assert.equal((await detail.json()).data.name, "Fitness Operations");
      const list = await request("/hr/departments?page=1&pageSize=10&search=fitness&status=active&sort=code&order=asc",
        { headers });
      const listBody = await list.json();
      assert.equal(list.status, 200);
      assert.equal(listBody.meta.total, 1);
      assert.equal(listBody.data[0].id, created.id);

      const updated = await request(`/hr/departments/${created.id}`, { method: "PUT", headers,
        body: JSON.stringify({ code: "FITNESS", name: "Fitness and Coaching",
          description: "Gym trainers and coaching operations" }) });
      assert.equal(updated.status, 200);
      assert.equal((await updated.json()).data.code, "FITNESS");
      const deactivated = await request(`/hr/departments/${created.id}/status`, {
        method: "PATCH", headers, body: JSON.stringify({ status: "inactive" }),
      });
      assert.equal(deactivated.status, 200);
      assert.equal((await deactivated.json()).data.status, "inactive");
      assert.equal((await request("/hr/departments?status=inactive", { headers })).status, 200);
      assert.equal((await request(`/hr/departments/${ids.otherDepartment}`, { headers })).status, 404);
      assert.equal((await request(`/hr/departments/${created.id}`, { method: "DELETE", headers })).status, 404);
      assert.equal((await request("/hr/departments", { headers: {
        ...headers, "X-Organization-Id": ids.otherOrganization,
      } })).status, 403);

      await pool.query(`DELETE role_permissions FROM role_permissions JOIN permissions
        ON permissions.id=role_permissions.permission_id
        WHERE role_permissions.role_id=? AND permissions.key='hr.departments.update'`,
      [ids.adminRole]);
      assert.equal((await request(`/hr/departments/${created.id}`, { method: "PUT", headers,
        body: JSON.stringify({ code: "DENIED", name: "Denied" }) })).status, 403);

      const audit = await pool.query(`SELECT event_type FROM security_audit_logs
        WHERE organization_id=? AND event_type LIKE 'hr.department.%'`, [ids.organization]);
      for (const event of ["hr.department.created", "hr.department.updated",
        "hr.department.status_changed"]) {
        assert.ok(audit.rows.some((row) => row.event_type === event), event);
      }
    } finally {
      await pool.query("DELETE FROM hr_departments WHERE organization_id IN (?,?)",
        [ids.organization, ids.otherOrganization]);
      await pool.query("DELETE FROM security_audit_logs WHERE organization_id IN (?,?)",
        [ids.organization, ids.otherOrganization]);
      await pool.query("DELETE FROM user_sessions WHERE user_id=?", [ids.admin]);
      await pool.query("DELETE FROM organization_memberships WHERE organization_id IN (?,?)",
        [ids.organization, ids.otherOrganization]);
      await pool.query("DELETE FROM roles WHERE organization_id IN (?,?)",
        [ids.organization, ids.otherOrganization]);
      await pool.query("DELETE FROM users WHERE id=?", [ids.admin]);
      await pool.query("DELETE FROM organizations WHERE id IN (?,?)",
        [ids.organization, ids.otherOrganization]);
      await new Promise((resolve) => { server.close(resolve); server.closeAllConnections?.(); });
    }
  });

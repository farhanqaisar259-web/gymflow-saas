const { after, test } = require("node:test");
const assert = require("node:assert/strict");
const { randomUUID } = require("node:crypto");
const pool = require("../src/db/pool");
const { createApp } = require("../src/app");
const { hashPassword } = require("../src/modules/auth/password");
const peopleService = require("../src/modules/people/people.service");

const enabled = require("./helpers/test-database").databaseTestsEnabled();
const password = "Shared identity integration 123!";
after(async () => pool.end());

function cookies(response) {
  const values = response.headers.getSetCookie?.() ||
    [response.headers.get("set-cookie")].filter(Boolean);
  const jar = values.map((value) => value.split(";", 1)[0]).join("; ");
  const csrf = /(?:^|; )gym_csrf=([^;]+)/.exec(jar)?.[1];
  return { jar, csrf: csrf && decodeURIComponent(csrf) };
}

test("Shared identity and multi-role architecture integration suite",
  { skip: !enabled }, async () => {
    const suffix = randomUUID().slice(0, 8);
    const ids = {
      organization: randomUUID(),
      otherOrganization: randomUUID(),
      admin: randomUUID(),
      membership: randomUUID(),
      adminRole: randomUUID(),
      staffRole: randomUUID(),
    };

    const server = createApp().listen(0);
    await new Promise((resolve) => server.once("listening", resolve));
    const base = `http://127.0.0.1:${server.address().port}/api/v1`;
    const request = (path, options = {}) => fetch(`${base}${path}`, options);

    try {
      await pool.query("INSERT INTO organizations (id,name,slug) VALUES (?,?,?),(?,?,?)",
        [ids.organization, "Identity Integration Gym", `id-${suffix}`,
          ids.otherOrganization, "Other Identity Gym", `id-other-${suffix}`]);
      await pool.query("INSERT INTO users (id,email,display_name) VALUES (?,?,?)",
        [ids.admin, `identity-${suffix}@example.com`, "Identity Administrator"]);
      await pool.query("INSERT INTO user_credentials (user_id,password_hash) VALUES (?,?)",
        [ids.admin, await hashPassword(password)]);
      await pool.query(`INSERT INTO organization_memberships
        (id,organization_id,user_id) VALUES (?,?,?)`,
      [ids.membership, ids.organization, ids.admin]);
      await pool.query(`INSERT INTO roles (id,organization_id,\`key\`,name,is_system)
        VALUES (?,?,'admin','Administrator',TRUE),(?,?,'staff','Staff',TRUE)`,
      [ids.adminRole, ids.organization, ids.staffRole, ids.organization]);
      await pool.query("INSERT INTO role_permissions (role_id,permission_id) SELECT ?,id FROM permissions",
        [ids.adminRole]);
      await pool.query(`INSERT INTO membership_roles
        (organization_membership_id,role_id,organization_id) VALUES (?,?,?)`,
      [ids.membership, ids.adminRole, ids.organization]);

      const login = await request("/auth/login", { method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: `identity-${suffix}@example.com`, password }) });
      assert.equal(login.status, 200);
      const session = cookies(login);
      const headers = { "Content-Type": "application/json", Cookie: session.jar,
        "X-CSRF-Token": session.csrf, "X-Organization-Id": ids.organization };

      // 1. Create person and employee profile works
      const person1Res = await request("/people", {
        method: "POST",
        headers,
        body: JSON.stringify({
          firstName: "Alex",
          lastName: "Morgan",
          email: `alex-${suffix}@example.com`,
          phone: "03001112233",
          initialRole: "employee",
          employeeData: { jobTitle: "Head Trainer", employmentType: "full_time", isTrainer: true },
        }),
      });
      assert.equal(person1Res.status, 201);
      const person1 = (await person1Res.json()).data;
      assert.equal(person1.full_name, "Alex Morgan");
      assert.ok(person1.employeeProfile);
      assert.equal(person1.employeeProfile.job_title, "Head Trainer");

      // 2. Create person and membership profile works
      const memberRes = await request("/members", {
        method: "POST",
        headers,
        body: JSON.stringify({
          firstName: "Samantha",
          lastName: "Ray",
          email: `sam-${suffix}@example.com`,
          phone: "03004445566",
          joinedOn: new Date().toISOString().slice(0, 10),
        }),
      });
      assert.equal(memberRes.status, 201);
      const memberData = (await memberRes.json()).data;
      assert.ok(memberData.id);

      // 3. Create retail customer works
      const customerRes = await request("/retail-customers", {
        method: "POST",
        headers,
        body: JSON.stringify({
          firstName: "David",
          lastName: "Miller",
          email: `david-${suffix}@example.com`,
          customerCode: `CUST-${suffix}`,
        }),
      });
      assert.equal(customerRes.status, 201);

      // 4. Create vendor works
      const vendorRes = await request("/vendors", {
        method: "POST",
        headers,
        body: JSON.stringify({
          companyName: `Fitness Nutrition Ltd ${suffix}`,
          vendorType: "company",
          email: `vendor-${suffix}@example.com`,
        }),
      });
      assert.equal(vendorRes.status, 201);

      // 5. Existing employee can become a member without creating a duplicate person
      const addMemberRoleRes = await request(`/people/${person1.id}/profiles`, {
        method: "POST",
        headers,
        body: JSON.stringify({ roleType: "member" }),
      });
      assert.equal(addMemberRoleRes.status, 201);
      const updatedPerson1 = (await addMemberRoleRes.json()).data;
      assert.ok(updatedPerson1.employeeProfile);
      assert.ok(updatedPerson1.gymMemberProfile);

      // 6. Existing member can become a retail customer without creating a duplicate person
      const addCustRoleRes = await request(`/people/${person1.id}/profiles`, {
        method: "POST",
        headers,
        body: JSON.stringify({ roleType: "customer" }),
      });
      assert.equal(addCustRoleRes.status, 201);
      const multiRolePerson = (await addCustRoleRes.json()).data;
      assert.ok(multiRolePerson.customerProfile);

      // 7. A person can hold multiple roles simultaneously
      assert.ok(multiRolePerson.employeeProfile);
      assert.ok(multiRolePerson.gymMemberProfile);
      assert.ok(multiRolePerson.customerProfile);

      // 8. Person does not need login account unless required
      assert.equal(multiRolePerson.user_id, null);

      // 9. Optional login provisioning uses a tenant role but cannot mint admins.
      const loginPersonRes = await request("/people", { method: "POST", headers,
        body: JSON.stringify({ firstName: "Login", lastName: "Staff",
          email: `staff-${suffix}@example.com`, password, createAccount: true,
          roleId: ids.staffRole }), });
      assert.equal(loginPersonRes.status, 201);
      const loginPerson = (await loginPersonRes.json()).data;
      assert.ok(loginPerson.user_id);
      const roleRows = await pool.query(`SELECT r.\`key\` FROM people p
        JOIN organization_memberships om ON om.organization_id=p.organization_id AND om.user_id=p.user_id
        JOIN membership_roles mr ON mr.organization_membership_id=om.id
        JOIN roles r ON r.id=mr.role_id
        WHERE p.organization_id=? AND p.id=?`, [ids.organization, loginPerson.id]);
      assert.deepEqual(roleRows.rows.map((row) => row.key), ["staff"]);

      const adminProvisionRes = await request("/people", { method: "POST", headers,
        body: JSON.stringify({ firstName: "Illegal", lastName: "Admin",
          email: `illegal-admin-${suffix}@example.com`, password, createAccount: true,
          roleId: ids.adminRole }), });
      assert.equal(adminProvisionRes.status, 422);
      const rolledBack = await pool.query("SELECT COUNT(*) AS count FROM people WHERE organization_id=? AND email=?",
        [ids.organization, `illegal-admin-${suffix}@example.com`]);
      assert.equal(Number(rolledBack.rows[0].count), 0);

      // 10. Duplicate profiles and database uniqueness constraints are enforced.
      const duplicateProfileRes = await request(`/people/${person1.id}/profiles`, { method: "POST", headers,
        body: JSON.stringify({ roleType: "member" }) });
      assert.equal(duplicateProfileRes.status, 409);
      await assert.rejects(pool.query(`INSERT INTO employee_profiles
        (id,organization_id,person_id) VALUES (?,?,?)`,
      [randomUUID(), ids.organization, person1.id]), (error) => error.code === "ER_DUP_ENTRY");

      // Existing member/subscription relationships remain linked after identity roles are added.
      const memberLink = await pool.query("SELECT person_id FROM gym_members WHERE organization_id=? AND id=?",
        [ids.organization, memberData.id]);
      assert.ok(memberLink.rows[0].person_id);

      // 11. Cross-tenant linking and permission/context protection.
      const crossTenantRes = await request(`/people/${person1.id}/profiles`, {
        method: "POST",
        headers: { ...headers, "X-Organization-Id": ids.otherOrganization },
        body: JSON.stringify({ roleType: "employee" }),
      });
      assert.equal(crossTenantRes.status, 403);
    } finally {
      await pool.query("DELETE FROM accounting_ledgers WHERE organization_id IN (?,?) AND control_account_id IS NOT NULL", [ids.organization, ids.otherOrganization]);
      await pool.query("DELETE FROM accounting_ledgers WHERE organization_id IN (?,?)", [ids.organization, ids.otherOrganization]);
      await pool.query("DELETE FROM vendor_profiles WHERE organization_id IN (?,?)", [ids.organization, ids.otherOrganization]);
      await pool.query("DELETE FROM retail_customer_profiles WHERE organization_id IN (?,?)", [ids.organization, ids.otherOrganization]);
      await pool.query("DELETE FROM employee_profiles WHERE organization_id IN (?,?)", [ids.organization, ids.otherOrganization]);
      await pool.query("DELETE FROM gym_members WHERE organization_id IN (?,?)", [ids.organization, ids.otherOrganization]);
      await pool.query("DELETE FROM people WHERE organization_id IN (?,?)", [ids.organization, ids.otherOrganization]);
      await pool.query("DELETE FROM security_audit_logs WHERE organization_id IN (?,?)", [ids.organization, ids.otherOrganization]);
      await pool.query("DELETE FROM user_sessions WHERE user_id=?", [ids.admin]);
      await pool.query("DELETE FROM organization_memberships WHERE organization_id IN (?,?)", [ids.organization, ids.otherOrganization]);
      await pool.query("DELETE FROM roles WHERE organization_id IN (?,?)", [ids.organization, ids.otherOrganization]);
      await pool.query("DELETE FROM users WHERE id=?", [ids.admin]);
      await pool.query("DELETE FROM organizations WHERE id IN (?,?)", [ids.organization, ids.otherOrganization]);
      await new Promise((resolve) => { server.close(resolve); server.closeAllConnections?.(); });
    }
  });

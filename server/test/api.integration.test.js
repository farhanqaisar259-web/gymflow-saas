const { after, test } = require("node:test");
const assert = require("node:assert/strict");
const { randomUUID } = require("node:crypto");
const pool = require("../src/db/pool");
const { createApp } = require("../src/app");
const { hashPassword } = require("../src/modules/auth/password");

const enabled = require("./helpers/test-database").databaseTestsEnabled();
const password = "Integration password 123!";
const isoDate = (offset = 0) => new Date(Date.now() + offset * 86400000).toISOString().slice(0, 10);

after(async () => pool.end());

function cookies(response) {
  const values = response.headers.getSetCookie?.() || [response.headers.get("set-cookie")].filter(Boolean);
  const jar = values.map((value) => value.split(";", 1)[0]).join("; ");
  const csrf = /(?:^|; )gym_csrf=([^;]+)/.exec(jar)?.[1];
  return { jar, csrf: csrf && decodeURIComponent(csrf) };
}

test("MySQL RBAC flow enforces tenant scope and live role permissions", { skip: !enabled }, async () => {
  const suffix = randomUUID().slice(0, 8);
  const ids = { organization: randomUUID(), otherOrganization: randomUUID(), admin: randomUUID(),
    membership: randomUUID(), adminRole: randomUUID(), otherRole: randomUUID() };
  let createdMembership, createdUser;
  const server = createApp().listen(0);
  await new Promise((resolve) => server.once("listening", resolve));
  const base = `http://127.0.0.1:${server.address().port}/api/v1`;
  const request = (path, options = {}) => fetch(`${base}${path}`, options);
  try {
    await pool.query("INSERT INTO organizations (id, name, slug) VALUES (?, ?, ?), (?, ?, ?)",
      [ids.organization, "Integration Gym", `integration-${suffix}`, ids.otherOrganization,
        "Other Gym", `other-${suffix}`]);
    await pool.query("INSERT INTO users (id, email, display_name) VALUES (?, ?, ?)",
      [ids.admin, `admin-${suffix}@example.com`, "Admin"]);
    await pool.query("INSERT INTO user_credentials (user_id, password_hash) VALUES (?, ?)",
      [ids.admin, await hashPassword(password)]);
    await pool.query(`INSERT INTO organization_memberships
      (id, organization_id, user_id) VALUES (?, ?, ?)`,
      [ids.membership, ids.organization, ids.admin]);
    await pool.query(`INSERT INTO roles (id, organization_id, \`key\`, name, is_system)
      VALUES (?, ?, 'admin', 'Administrator', TRUE), (?, ?, 'other', 'Other', FALSE)`,
      [ids.adminRole, ids.organization, ids.otherRole, ids.otherOrganization]);
    await pool.query("INSERT INTO role_permissions (role_id, permission_id) SELECT ?, id FROM permissions",
      [ids.adminRole]);
    await pool.query("INSERT INTO membership_roles (organization_membership_id, role_id, organization_id) VALUES (?, ?, ?)",
      [ids.membership, ids.adminRole, ids.organization]);

    const login = await request("/auth/login", { method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: `admin-${suffix}@example.com`, password }) });
    assert.equal(login.status, 200);
    const adminCookies = cookies(login);
    const headers = { "Content-Type": "application/json", Cookie: adminCookies.jar,
      "X-CSRF-Token": adminCookies.csrf, "X-Organization-Id": ids.organization };

    assert.equal((await request("/auth/register", { method: "POST", headers,
      body: JSON.stringify({}) })).status, 404);
    const roleResponse = await request("/roles", { method: "POST", headers,
      body: JSON.stringify({ name: "Receptionist", description: "Front desk" }) });
    assert.equal(roleResponse.status, 201);
    const roleId = (await roleResponse.json()).data.id;
    assert.equal((await request("/roles", { method: "POST", headers,
      body: JSON.stringify({ name: "Receptionist", description: "Duplicate" }) })).status, 409);
    assert.equal((await request(`/roles/${roleId}/permissions`, { method: "PUT", headers,
      body: JSON.stringify({ permissions: ["members.read"] }) })).status, 204);

    const userResponse = await request("/users", { method: "POST", headers,
      body: JSON.stringify({ displayName: "Ahmed", fatherName: "Test Father",
        email: `ahmed-${suffix}@example.com`, phone: "+92 300 1234567", password, roleId,
        organizationId: ids.otherOrganization, status: "active", isSystem: true }) });
    assert.equal(userResponse.status, 201);
    const created = (await userResponse.json()).data;
    createdMembership = created.id; createdUser = created.userId;
    assert.equal(Object.hasOwn(created, "password"), false);
    assert.equal(Object.hasOwn(created, "passwordHash"), false);
    assert.equal(created.fatherName, "Test Father");
    assert.equal(created.status, "active");
    assert.equal((await pool.query("SELECT organization_id FROM organization_memberships WHERE id = ?",
      [createdMembership])).rows[0].organization_id, ids.organization);
    assert.equal((await request("/users", { method: "POST", headers,
      body: JSON.stringify({ displayName: "Duplicate", fatherName: "Test Father",
        email: `ahmed-${suffix}@example.com`, password, roleId, status: "active" }) })).status, 409);
    const shown = await request(`/users/${createdMembership}`, { headers });
    assert.equal(shown.status, 200);
    assert.equal((await shown.json()).data.fatherName, "Test Father");

    assert.equal((await request(`/users/${createdMembership}`, { method: "PATCH", headers,
      body: JSON.stringify({ displayName: "Ahmed Updated", fatherName: "Updated Father",
        email: `ahmed-${suffix}@example.com`, phone: "+92 300 7654321" }) })).status, 204);
    const updatedUser = await request(`/users/${createdMembership}`, { headers });
    assert.equal((await updatedUser.json()).data.displayName, "Ahmed Updated");
    const rolesCatalog = await request("/roles/catalog", { headers });
    assert.equal(rolesCatalog.status, 200);
    assert.ok((await rolesCatalog.json()).data.some((permission) => permission.key === "attendance.check_in"));
    const rolePermissions = await request(`/roles/${roleId}/permissions`, { headers });
    assert.deepEqual((await rolePermissions.json()).data.permissions, ["members.read"]);
    assert.equal((await request(`/roles/${roleId}`, { method: "PATCH", headers,
      body: JSON.stringify({ name: "Front Desk", description: "Front desk access" }) })).status, 204);
    const roleList = await request("/roles", { headers });
    assert.ok((await roleList.json()).data.some((role) => role.id === roleId && role.user_count === 1));
    assert.equal((await request(`/roles/${roleId}`, { method: "DELETE", headers })).status, 409);
    const temporaryRoleResponse = await request("/roles", { method: "POST", headers,
      body: JSON.stringify({ name: "Temporary Role", description: "Deletion coverage" }) });
    const temporaryRoleId = (await temporaryRoleResponse.json()).data.id;
    assert.equal((await request(`/roles/${temporaryRoleId}`, { method: "DELETE", headers })).status, 204);

    const ahmedLogin = await request("/auth/login", { method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: `ahmed-${suffix}@example.com`, password }) });
    assert.equal(ahmedLogin.status, 200);
    const ahmedCookies = cookies(ahmedLogin);
    const ahmedHeaders = { "Content-Type": "application/json", Cookie: ahmedCookies.jar,
      "X-CSRF-Token": ahmedCookies.csrf, "X-Organization-Id": ids.organization };
    assert.equal((await request("/members", { headers: ahmedHeaders })).status, 200);
    assert.equal((await request("/users", { headers: ahmedHeaders })).status, 403);
    assert.equal((await request("/roles", { headers: ahmedHeaders })).status, 403);
    assert.equal((await request("/members", { method: "POST", headers: ahmedHeaders,
      body: JSON.stringify({ firstName: "Blocked", lastName: "Create" }) })).status, 403);
    assert.equal((await request(`/users/${createdMembership}/role`, { method: "PATCH", headers,
      body: JSON.stringify({ roleId: ids.otherRole }) })).status, 404);
    assert.equal((await request(`/users/${ids.membership}/status`, { method: "PATCH", headers,
      body: JSON.stringify({ status: "suspended" }) })).status, 409);

    assert.equal((await request(`/roles/${roleId}/permissions`, { method: "PUT", headers,
      body: JSON.stringify({ permissions: [] }) })).status, 204);
    const refreshed = await request("/auth/me", { headers: ahmedHeaders });
    assert.deepEqual((await refreshed.json()).data.organizations[0].permissions, []);
    assert.equal((await request("/members", { headers: ahmedHeaders })).status, 403);

    const memberWithoutSubscriptionResponse = await request("/members", { method: "POST", headers,
      body: JSON.stringify({ firstName: "No", lastName: "Subscription", joinedOn: isoDate() }) });
    assert.equal(memberWithoutSubscriptionResponse.status, 201);
    const memberWithoutSubscription = (await memberWithoutSubscriptionResponse.json()).data;
    const ineligible = await request(`/attendance/members/${memberWithoutSubscription.id}/eligibility`,
      { headers });
    assert.equal((await ineligible.json()).data.reasonCode, "no_subscription");
    assert.equal((await request("/attendance/check-ins", { method: "POST", headers,
      body: JSON.stringify({ memberId: memberWithoutSubscription.id }) })).status, 409);

    const memberResponse = await request("/members", { method: "POST", headers,
      body: JSON.stringify({ firstName: "Ali", lastName: "Integration",
        email: `member-${suffix}@example.com`, phone: "+92 311 1234567",
        dateOfBirth: "1995-05-10", emergencyContactName: "Emergency Contact",
        emergencyContactPhone: "+92 322 7654321", notes: "Initial note", joinedOn: isoDate() }) });
    assert.equal(memberResponse.status, 201);
    const member = (await memberResponse.json()).data;
    assert.equal((await request(`/members/${member.id}`, { headers })).status, 200);
    const memberUpdate = await request(`/members/${member.id}`, { method: "PUT", headers,
      body: JSON.stringify({ firstName: "Ali", lastName: "Updated",
        email: `member-${suffix}@example.com`, phone: "+92 311 1234567",
        dateOfBirth: "1995-05-10", emergencyContactName: "Emergency Contact",
        emergencyContactPhone: "+92 322 7654321", notes: "Updated note", joinedOn: isoDate() }) });
    assert.equal(memberUpdate.status, 200);
    assert.equal((await memberUpdate.json()).data.lastName, "Updated");
    const memberSearch = await request("/members?search=Ali%20Updated", { headers });
    assert.equal((await memberSearch.json()).meta.total, 1);

    const planResponse = await request("/membership-plans", { method: "POST", headers,
      body: JSON.stringify({ name: `Monthly ${suffix}`, description: "Integration plan",
        priceAmount: "2500.00", currencyCode: "PKR", durationDays: 30 }) });
    assert.equal(planResponse.status, 201);
    const plan = (await planResponse.json()).data;
    assert.equal((await request(`/membership-plans/${plan.id}`, { headers })).status, 200);
    const planUpdate = await request(`/membership-plans/${plan.id}`, { method: "PUT", headers,
      body: JSON.stringify({ name: `Monthly Updated ${suffix}`, description: "Updated plan",
        priceAmount: "2750.00", currencyCode: "PKR", durationDays: 30 }) });
    assert.equal(planUpdate.status, 200);
    assert.equal((await planUpdate.json()).data.priceAmount, 2750);
    const planList = await request(`/membership-plans?search=${suffix}`, { headers });
    assert.equal((await planList.json()).meta.total, 1);

    const assignment = await request(`/members/${member.id}/subscriptions`, { method: "POST", headers,
      body: JSON.stringify({ planId: plan.id, startOn: isoDate() }) });
    assert.equal(assignment.status, 201);
    const subscription = (await assignment.json()).data;
    assert.equal(subscription.lifecycle, "active");
    const subscriptionList = await request(`/members/${member.id}/subscriptions`, { headers });
    assert.equal((await subscriptionList.json()).data.current.id, subscription.id);
    const subscriptionDetail = await request(`/members/${member.id}/subscriptions/${subscription.id}`,
      { headers });
    assert.equal((await subscriptionDetail.json()).data.lifecycle, "active");
    const renewal = await request(`/members/${member.id}/subscriptions/${subscription.id}/renew`,
      { method: "POST", headers, body: JSON.stringify({ planId: plan.id }) });
    assert.equal(renewal.status, 201);
    const renewedSubscription = (await renewal.json()).data;
    assert.equal(renewedSubscription.lifecycle, "upcoming");
    assert.equal((await request(`/members/${member.id}/subscriptions/${renewedSubscription.id}/cancel`,
      { method: "POST", headers })).status, 200);

    const expiredSubscriptionId = randomUUID();
    await pool.query(`INSERT INTO member_subscriptions (id, organization_id, member_id, plan_id,
      plan_name_snapshot, price_amount_snapshot, currency_code_snapshot, duration_days_snapshot,
      start_on, end_on, created_by_user_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [expiredSubscriptionId, ids.organization, memberWithoutSubscription.id, plan.id,
      "Expired snapshot", "2750.00", "PKR", 30, isoDate(-40), isoDate(-11), ids.admin]);
    const expiredDetail = await request(
      `/members/${memberWithoutSubscription.id}/subscriptions/${expiredSubscriptionId}`, { headers });
    assert.equal((await expiredDetail.json()).data.lifecycle, "expired");

    const eligible = await request(`/attendance/members/${member.id}/eligibility`, { headers });
    assert.equal((await eligible.json()).data.eligible, true);
    const checkInResponse = await request("/attendance/check-ins", { method: "POST", headers,
      body: JSON.stringify({ memberId: member.id }) });
    assert.equal(checkInResponse.status, 201);
    const checkIn = (await checkInResponse.json()).data;
    assert.equal((await request("/attendance/check-ins", { method: "POST", headers,
      body: JSON.stringify({ memberId: member.id }) })).status, 409);
    assert.equal((await request(`/attendance/check-ins/${checkIn.id}`, { headers })).status, 200);
    const attendanceList = await request(`/attendance/check-ins?date=${isoDate()}&search=Ali`, { headers });
    assert.equal((await attendanceList.json()).meta.total, 1);
    const attendanceHistory = await request(`/attendance/members/${member.id}/history`, { headers });
    assert.equal((await attendanceHistory.json()).meta.total, 1);
    const report = await request(
      `/attendance/reports?start_date=${isoDate()}&end_date=${isoDate()}&search=Ali`, { headers });
    assert.equal((await report.json()).data.summary.totalCheckIns, 1);
    const analytics = await request(
      `/attendance/analytics?start_date=${isoDate()}&end_date=${isoDate()}&search=Ali`, { headers });
    const analyticsData = (await analytics.json()).data;
    assert.equal(analyticsData.summary.totalCheckIns, 1);
    assert.ok(analyticsData.summary.activeMembers >= 2);
    assert.ok(analyticsData.summary.activeSubscriptions >= 1);
    const csv = await request(
      `/attendance/reports/export.csv?start_date=${isoDate()}&end_date=${isoDate()}&search=Ali`,
      { headers });
    assert.equal(csv.status, 200);
    assert.match(csv.headers.get("content-type"), /text\/csv/);
    assert.match(await csv.text(), /Ali Updated/);

    const productResponse = await request("/products", { method: "POST", headers,
      body: JSON.stringify({ name: `Protein ${suffix}`, description: "Integration product",
        price: "3499.50" }) });
    assert.equal(productResponse.status, 201);
    const product = (await productResponse.json()).data;
    const productList = await request(`/products?search=${suffix}`, { headers });
    assert.equal((await productList.json()).meta.total, 1);
    const productUpdate = await request(`/products/${product.id}`, { method: "PUT", headers,
      body: JSON.stringify({ name: `Protein Updated ${suffix}`, description: "Updated product",
        price: "3599.00" }) });
    assert.equal(productUpdate.status, 200);
    assert.equal((await productUpdate.json()).data.price, 3599);
    assert.equal((await request(`/products/${product.id}`, { method: "DELETE", headers })).status, 200);

    const dashboard = await request("/dashboard", { headers });
    const dashboardData = (await dashboard.json()).data;
    assert.ok(dashboardData.members.active >= 2);
    assert.ok(dashboardData.subscriptions.active >= 1);
    assert.ok(dashboardData.attendance.today >= 1);
    const auditEvents = await pool.query(`SELECT event_type FROM security_audit_logs
      WHERE organization_id = ?`, [ids.organization]);
    for (const eventType of ["user.created", "role.created", "member.created",
      "membership_plan.created", "subscription.assigned", "subscription.renewed",
      "subscription.cancelled", "attendance.checked_in", "product.created"]) {
      assert.ok(auditEvents.rows.some((row) => row.event_type === eventType), eventType);
    }

    assert.equal((await request(`/users/${createdMembership}/status`, { method: "PATCH", headers,
      body: JSON.stringify({ status: "suspended" }) })).status, 204);
    assert.equal((await request("/auth/login", { method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: `ahmed-${suffix}@example.com`, password }) })).status, 401);
    assert.equal((await request("/auth/logout", { method: "POST", headers })).status, 204);
    assert.equal((await request("/auth/me", { headers })).status, 401);
  } finally {
    await pool.query("DELETE FROM attendance_check_ins WHERE organization_id IN (?, ?)",
      [ids.organization, ids.otherOrganization]);
    await pool.query(`DELETE FROM member_subscriptions
      WHERE organization_id IN (?, ?) AND renewed_from_id IS NOT NULL`,
      [ids.organization, ids.otherOrganization]);
    await pool.query("DELETE FROM member_subscriptions WHERE organization_id IN (?, ?)",
      [ids.organization, ids.otherOrganization]);
    await pool.query("DELETE FROM membership_plans WHERE organization_id IN (?, ?)",
      [ids.organization, ids.otherOrganization]);
    await pool.query("DELETE FROM gym_members WHERE organization_id IN (?, ?)",
      [ids.organization, ids.otherOrganization]);
    await pool.query("DELETE FROM employee_profiles WHERE organization_id IN (?, ?)",
      [ids.organization, ids.otherOrganization]);
    await pool.query("DELETE FROM retail_customer_profiles WHERE organization_id IN (?, ?)",
      [ids.organization, ids.otherOrganization]);
    await pool.query("DELETE FROM vendor_profiles WHERE organization_id IN (?, ?)",
      [ids.organization, ids.otherOrganization]);
    await pool.query("DELETE FROM people WHERE organization_id IN (?, ?)",
      [ids.organization, ids.otherOrganization]);
    await pool.query("DELETE FROM products WHERE organization_id IN (?, ?)",
      [ids.organization, ids.otherOrganization]);
    await pool.query("DELETE FROM security_audit_logs WHERE organization_id IN (?, ?)",
      [ids.organization, ids.otherOrganization]);
    await pool.query("DELETE FROM user_sessions WHERE user_id IN (?, ?)",
      [ids.admin, createdUser || ids.admin]);
    await pool.query("DELETE FROM organization_memberships WHERE organization_id IN (?, ?)",
      [ids.organization, ids.otherOrganization]);
    await pool.query("DELETE FROM roles WHERE organization_id IN (?, ?)",
      [ids.organization, ids.otherOrganization]);
    if (createdUser) await pool.query("DELETE FROM users WHERE id = ?", [createdUser]);
    await pool.query("DELETE FROM users WHERE id = ?", [ids.admin]);
    await pool.query("DELETE FROM organizations WHERE id IN (?, ?)",
      [ids.organization, ids.otherOrganization]);
    await new Promise((resolve) => {
      server.close(resolve);
      server.closeAllConnections?.();
    });
  }
});

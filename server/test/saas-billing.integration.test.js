const { after, test } = require("node:test");
const assert = require("node:assert/strict");
const { randomUUID } = require("node:crypto");
const pool = require("../src/db/pool");
const saas = require("../src/modules/saas/saas.service");
const { loadOrganizationAccess } = require("../src/middleware/require-organization");
const signupLimit = require("../src/middleware/persistent-rate-limit");
const members = require("../src/modules/members/members.service");
const enabled = require("./helpers/test-database").databaseTestsEnabled();

after(async () => pool.end());

test("public signup provisions the current UUID schema and trial-backed workspace", { skip: !enabled }, async () => {
  const suffix = randomUUID().slice(0, 8);
  const created = await saas.signupGym({
    gymName: `SaaS Test ${suffix}`,
    ownerName: "Test Owner",
    email: `owner-${suffix}@example.test`,
    password: "SaaS test password 123!",
    plan: "starter",
  });
  assert.match(created.organization.id, /^[0-9a-f-]{36}$/i);
  assert.match(created.user.id, /^[0-9a-f-]{36}$/i);
  const account = await saas.getSaasPlan(created.organization.id);
  assert.equal(account.current.plan, "starter");
  assert.equal(account.current.status, "trial");
  assert.equal(account.current.memberCount, 0);
  const alerts = await saas.getAlerts(created.organization.id);
  assert.deepEqual(alerts.cleaningSummary, { total: 3, completed: 0 });
  const member = await members.createMember({
    organizationId: created.organization.id,
    actorUserId: created.user.id,
    data: { firstName: "Trial", lastName: "Member", email: `member-${suffix}@example.test`, joinedOn: new Date().toISOString().slice(0, 10) },
  });
  assert.match(member.id, /^[0-9a-f-]{36}$/i);
  const portalAccount = await saas.createMemberPortalAccount({
    organizationId: created.organization.id,
    actorUserId: created.user.id,
    data: { memberId: member.id, email: `portal-${suffix}@example.test`, password: "Portal test password 123!" },
  });
  const portal = await saas.getMemberPortal(created.organization.id, portalAccount.userId);
  assert.equal(portal.linked, true);
  assert.equal(portal.member.id, member.id);
  const organization = await pool.query("SELECT id FROM organizations WHERE id=?", [created.organization.id]);
  assert.equal(organization.rowCount, 1);
});

test("signup throttling allows five requests per IP and rejects the sixth across middleware instances", { skip: !enabled }, async () => {
  const ip = `test-${randomUUID()}`;
  const invoke = async () => {
    let error;
    const response = { headers: {}, set(name, value) { this.headers[name] = value; } };
    await signupLimit({ windowMs: 60 * 60 * 1000, limit: 5 })(
      { ip, socket: {} }, response, (nextError) => { error = nextError; }
    );
    return { error, response };
  };
  for (let index = 0; index < 5; index += 1) assert.equal((await invoke()).error, undefined);
  const blocked = await invoke();
  assert.equal(blocked.error?.status, 429);
  assert.equal(blocked.response.headers["Retry-After"] > 0, true);
});

test("expired trials are gated while owners can still access billing routes", { skip: !enabled }, async () => {
  const organizationId = randomUUID();
  const userId = randomUUID();
  const suffix = randomUUID().slice(0, 8);
  await pool.query("INSERT INTO organizations(id,name,slug) VALUES(?,?,?)", [organizationId, "Trial Gate", `trial-${suffix}`]);
  await pool.query("INSERT INTO users(id,email,display_name) VALUES(?,?,?)", [userId, `trial-${suffix}@example.test`, "Trial Owner"]);
  await pool.query("INSERT INTO organization_memberships(id,organization_id,user_id) VALUES(?,?,?)", [randomUUID(), organizationId, userId]);
  await pool.query(`INSERT INTO organization_saas_billing(organization_id,plan_id,status,trial_ends_at)
    VALUES(?, 'starter', 'trial', UTC_TIMESTAMP(3)-INTERVAL 1 DAY)`, [organizationId]);
  const request = (baseUrl, path) => ({ user: { id: userId }, get: () => organizationId, baseUrl, path });
  await assert.rejects(loadOrganizationAccess(request("/api/v1/members", "/")), (error) => error.status === 402 && error.code === "SUBSCRIPTION_REQUIRED");
  assert.equal((await loadOrganizationAccess(request("/api/v1/saas", "/plan"))).id, organizationId);
});

test("Starter member cap is enforced inside the creation transaction", { skip: !enabled }, async () => {
  const organizationId = randomUUID();
  const suffix = randomUUID().slice(0, 8);
  await pool.query("INSERT INTO organizations(id,name,slug) VALUES(?,?,?)", [organizationId, "Starter Limit", `limit-${suffix}`]);
  await pool.query("INSERT INTO organization_saas_billing(organization_id,plan_id,status,trial_ends_at) VALUES(?, 'starter', 'trial', UTC_TIMESTAMP(3)+INTERVAL 1 DAY)", [organizationId]);
  for (let offset = 0; offset < 150; offset += 25) {
    const values = [];
    const parameters = [];
    for (let index = offset; index < offset + 25; index += 1) {
      values.push("(?,?,?,?,'2026-01-01')");
      parameters.push(randomUUID(), organizationId, `Member${index}`, "Test");
    }
    await pool.query(`INSERT INTO gym_members(id,organization_id,first_name,last_name,joined_on) VALUES ${values.join(",")}`, parameters);
  }
  await assert.rejects(members.createMember({
    organizationId,
    actorUserId: randomUUID(),
    data: { firstName: "Over", lastName: "Limit" },
  }), (error) => error.code === "CONFLICT");
});

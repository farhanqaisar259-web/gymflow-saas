const { after, test } = require("node:test");
const assert = require("node:assert/strict");
const { randomUUID } = require("node:crypto");
const pool = require("../src/db/pool");
const appearance = require("../src/modules/settings/appearance.service");
const { databaseTestsEnabled } = require("./helpers/test-database");
const { createApp } = require("../src/app");
const { hashPassword } = require("../src/modules/auth/password");

const enabled = databaseTestsEnabled();
after(async () => pool.end());

test("appearance settings validate, persist per tenant, audit and reset", { skip: !enabled }, async () => {
  const organizationId = randomUUID(), otherOrganizationId = randomUUID(), userId = randomUUID();
  const suffix = randomUUID().slice(0, 8);
  await pool.query("INSERT INTO organizations(id,name,slug) VALUES(?,?,?),(?,?,?)", [organizationId,"Appearance Gym",`appearance-${suffix}`,otherOrganizationId,"Other Appearance Gym",`other-appearance-${suffix}`]);
  await pool.query("INSERT INTO users(id,email,display_name) VALUES(?,?,?)", [userId,`appearance-${suffix}@example.test`,"Appearance Manager"]);
  await pool.query("INSERT INTO organization_memberships(id,organization_id,user_id) VALUES(?,?,?)", [randomUUID(),organizationId,userId]);
  const original = await appearance.get({ organizationId });
  assert.equal(original.customized, false); assert.equal(original.settings.primary, "#2563eb");
  const settings = { ...appearance.defaults, primary: "#38bdf8", surfaceStyle: "glass", radius: 18, motion: "expressive" };
  const saved = await appearance.update({ organizationId, actorUserId: userId, data: settings, requestId: "appearance-test" });
  assert.equal(saved.settings.primary, "#38bdf8");
  assert.equal((await appearance.get({ organizationId })).settings.radius, 18);
  assert.equal((await appearance.get({ organizationId: otherOrganizationId })).customized, false);
  await assert.rejects(() => appearance.update({ organizationId, actorUserId: userId, data: { ...settings, primary: "red" } }), error => error.code === "VALIDATION_ERROR");
  const audits = await pool.query("SELECT event_type FROM security_audit_logs WHERE organization_id=? AND event_type='settings.appearance_updated'", [organizationId]);
  assert.equal(audits.rowCount, 1);
  assert.equal((await appearance.reset({ organizationId, actorUserId: userId })).customized, false);
});

test("appearance API is readable by staff but writable only with manager permission and CSRF", { skip: !enabled }, async () => {
  const organizationId=randomUUID(), manager=randomUUID(), staff=randomUUID(), managerMembership=randomUUID(), staffMembership=randomUUID(), roleId=randomUUID(), suffix=randomUUID().slice(0,8), password="Appearance test 123!";
  await pool.query("INSERT INTO organizations(id,name,slug) VALUES(?,?,?)",[organizationId,"Permission Appearance Gym",`permission-appearance-${suffix}`]);
  for (const [id,name] of [[manager,"Manager"],[staff,"Staff"]]) {
    await pool.query("INSERT INTO users(id,email,display_name) VALUES(?,?,?)",[id,`${id}@example.test`,name]);
    await pool.query("INSERT INTO user_credentials(user_id,password_hash) VALUES(?,?)",[id,await hashPassword(password)]);
  }
  await pool.query("INSERT INTO organization_memberships(id,organization_id,user_id) VALUES(?,?,?),(?,?,?)",[managerMembership,organizationId,manager,staffMembership,organizationId,staff]);
  await pool.query("INSERT INTO roles(id,organization_id,`key`,name,is_system) VALUES(?,?,?,?,FALSE)",[roleId,organizationId,`manager-${suffix}`,"Manager"]);
  await pool.query("INSERT INTO membership_roles(organization_membership_id,role_id,organization_id) VALUES(?,?,?)",[managerMembership,roleId,organizationId]);
  await pool.query("INSERT INTO role_permissions(role_id,permission_id) SELECT ?,id FROM permissions WHERE `key`='settings.appearance.manage'",[roleId]);
  const server=createApp().listen(0); await new Promise(resolve=>server.once("listening",resolve)); const base=`http://127.0.0.1:${server.address().port}/api/v1`;
  async function session(userId) { const response=await fetch(`${base}/auth/login`,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({email:`${userId}@example.test`,password})}); assert.equal(response.status,200); const cookies=response.headers.getSetCookie?.()||[response.headers.get("set-cookie")].filter(Boolean),cookie=cookies.map(value=>value.split(";",1)[0]).join("; "),csrf=decodeURIComponent(/(?:^|; )gym_csrf=([^;]+)/.exec(cookie)[1]); return {cookie,csrf}; }
  try {
    const managerSession=await session(manager), staffSession=await session(staff), headers={"Content-Type":"application/json","X-Organization-Id":organizationId};
    assert.equal((await fetch(`${base}/settings/appearance`,{headers:{...headers,cookie:staffSession.cookie}})).status,200);
    assert.equal((await fetch(`${base}/settings/appearance`,{method:"PUT",headers:{...headers,cookie:staffSession.cookie,"X-CSRF-Token":staffSession.csrf},body:JSON.stringify(appearance.defaults)})).status,403);
    assert.equal((await fetch(`${base}/settings/appearance`,{method:"PUT",headers:{...headers,cookie:managerSession.cookie},body:JSON.stringify(appearance.defaults)})).status,403);
    assert.equal((await fetch(`${base}/settings/appearance`,{method:"PUT",headers:{...headers,cookie:managerSession.cookie,"X-CSRF-Token":managerSession.csrf},body:JSON.stringify(appearance.defaults)})).status,200);
  } finally { await new Promise(resolve=>server.close(resolve)); }
});

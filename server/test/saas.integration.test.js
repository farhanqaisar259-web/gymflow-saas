const test = require("node:test");
const assert = require("node:assert/strict");
const request = require("node:http");
const { createApp } = require("../src/app");
const pool = require("../src/db/pool");

function httpCall(server, { method = "GET", path, body, headers = {}, cookie = "" }) {
  return new Promise((resolve, reject) => {
    const addr = server.address();
    const payload = body === undefined ? null : JSON.stringify(body);
    const req = request.request(
      {
        hostname: "127.0.0.1",
        port: addr.port,
        path,
        method,
        headers: {
          ...(payload ? { "Content-Type": "application/json", "Content-Length": Buffer.byteLength(payload) } : {}),
          ...(cookie ? { Cookie: cookie } : {}),
          ...headers,
        },
      },
      (res) => {
        const chunks = [];
        res.on("data", (c) => chunks.push(c));
        res.on("end", () => {
          const text = Buffer.concat(chunks).toString("utf8");
          let json = null;
          try { json = JSON.parse(text); } catch { /* ignore */ }
          resolve({ status: res.statusCode, headers: res.headers, json, text });
        });
      }
    );
    req.on("error", reject);
    if (payload) req.write(payload);
    req.end();
  });
}

test("SaaS signup, billing invoices, and trial/limit enforcement", async (t) => {
  const app = createApp();
  const server = app.listen(0);
  t.after(async () => {
    await new Promise((resolve) => server.close(resolve));
    await pool.end();
  });

  const suffix = Date.now().toString(36);
  const email = `saas_test_${suffix}@example.com`;
  const password = "SaasTestPassword123!";

  // 1. Public SaaS signup
  const signup = await httpCall(server, {
    method: "POST",
    path: "/api/v1/saas/signup",
    body: {
      gymName: `Regression Gym ${suffix}`,
      ownerName: "Test Owner",
      email,
      password,
      plan: "starter",
    },
  });
  assert.equal(signup.status, 201);
  const orgId = signup.json.data.organization.id;
  assert.ok(Number.isInteger(orgId) && orgId > 0);
  assert.equal(signup.json.data.organization.status, "trial");

  // 2. Login
  const login = await httpCall(server, {
    method: "POST",
    path: "/api/v1/auth/login",
    body: { email, password },
  });
  assert.equal(login.status, 200);
  const setCookies = login.headers["set-cookie"] || [];
  const cookieHeader = setCookies.map((c) => c.split(";")[0]).join("; ");
  const csrfCookie = setCookies.find((c) => c.startsWith("gym_csrf="));
  const csrfToken = csrfCookie ? decodeURIComponent(csrfCookie.split("=")[1].split(";")[0]) : "";
  const authHeaders = { "x-organization-id": String(orgId), "x-csrf-token": csrfToken };

  // 3. Check plan & trial expiry enforcement
  const planRes = await httpCall(server, { path: "/api/v1/saas/plan", headers: authHeaders, cookie: cookieHeader });
  assert.equal(planRes.status, 200);
  assert.equal(planRes.json.data.current.plan, "starter");

  // Expire trial and verify member creation is blocked with 409/402
  await pool.query(
    "UPDATE organization_saas_billing SET trial_ends_at = DATE_SUB(UTC_TIMESTAMP(3), INTERVAL 1 DAY) WHERE organization_id = ?",
    [orgId]
  );
  const blockedMember = await httpCall(server, {
    method: "POST",
    path: "/api/v1/members",
    headers: authHeaders,
    cookie: cookieHeader,
    body: { firstName: "Ali", lastName: "Khan", joinedOn: "2026-12-20" },
  });
  assert.ok([402, 409].includes(blockedMember.status), `Expected 402/409 when trial expired, got ${blockedMember.status}`);

  // 4. Upgrade to Pro -> generates paid invoice and reactivates account
  const upgrade = await httpCall(server, {
    method: "POST",
    path: "/api/v1/saas/upgrade",
    headers: authHeaders,
    cookie: cookieHeader,
    body: { plan: "pro" },
  });
  assert.equal(upgrade.status, 200);
  assert.equal(upgrade.json.data.current.plan, "pro");
  assert.equal(upgrade.json.data.current.status, "active");
  assert.ok(upgrade.json.data.invoices.length >= 1);

  // 5. Member creation now succeeds
  const createdMember = await httpCall(server, {
    method: "POST",
    path: "/api/v1/members",
    headers: authHeaders,
    cookie: cookieHeader,
    body: { firstName: "Ali", lastName: "Khan", joinedOn: "2026-12-20" },
  });
  assert.equal(createdMember.status, 201);

  // 6. Renew & Cancel
  const renew = await httpCall(server, {
    method: "POST",
    path: "/api/v1/saas/renew",
    headers: authHeaders,
    cookie: cookieHeader,
  });
  assert.equal(renew.status, 200);
  assert.ok(renew.json.data.invoices.length >= 2);

  const cancel = await httpCall(server, {
    method: "POST",
    path: "/api/v1/saas/cancel",
    headers: authHeaders,
    cookie: cookieHeader,
  });
  assert.equal(cancel.status, 200);
  assert.equal(cancel.json.data.current.status, "cancelled");
});

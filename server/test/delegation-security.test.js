const { test } = require("node:test");
const assert = require("node:assert/strict");
const { assertDelegation } = require("../src/modules/auth/delegation");
const auth = require("../src/modules/auth/auth.repository");
const users = require("../src/modules/users/users.repository");
const service = require("../src/modules/users/users.service");
const pool = require("../src/db/pool");

test("delegated administration cannot grant or take over higher-privilege roles", async (t) => {
  t.mock.method(auth, "getOrganizationAccess", async () => ({ permissions: ["users.create", "members.read"] }));
  const calls = [];
  const db = { query: async (sql, args) => { calls.push({ sql, args }); return { rows: [{ key: "users.password_reset" }] }; } };
  await assert.rejects(() => assertDelegation({ organizationId: "gym-a", actorUserId: "staff", roleIds: ["admin"] }, db), { code: "FORBIDDEN" });
  assert.deepEqual(calls[0].args, ["gym-a", "admin"]);
  assert.match(calls[0].sql, /roles.organization_id = \?/);
  await assert.rejects(() => assertDelegation({ organizationId: "gym-a", actorUserId: "staff", permissions: ["roles.permissions_manage"] }, db), { code: "FORBIDDEN" });
  await assertDelegation({ organizationId: "gym-a", actorUserId: "staff", permissions: ["members.read"] }, db);
});
test("shared global credentials cannot be reset by an organization administrator", async (t) => {
  let rolledBack = false;
  t.mock.method(pool, "connect", async () => ({ beginTransaction: async () => {},
    commit: async () => assert.fail("must not commit"), rollback: async () => { rolledBack = true; }, release: () => {} }));
  t.mock.method(users, "lockOrganization", async () => {});
  t.mock.method(users, "findMembership", async () => ({ user_id: "shared-user", role_records: [] }));
  t.mock.method(users, "countMembershipsForUser", async () => 2);
  t.mock.method(auth, "updatePassword", () => assert.fail("must not modify shared credentials"));
  t.mock.method(auth, "revokeAllSessions", () => assert.fail("must not revoke other gyms' sessions"));
  await assert.rejects(() => service.resetPassword({ organizationId: "gym-a", actorUserId: "gym-a-admin", membershipId: "member", password: "Test password 123!" }), { code: "CONFLICT" });
  assert.equal(rolledBack, true);
});

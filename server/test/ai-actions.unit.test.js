const test = require("node:test");
const assert = require("node:assert/strict");
const { randomUUID } = require("node:crypto");
const { ConflictError } = require("../src/shared/errors");
const { createAiActionService, hash } = require("../src/modules/ai/ai.actions");
const subscriptionDates = require("../src/modules/subscriptions/subscription-dates");

function fixture({ now = () => new Date("2026-10-09T12:00:00.000Z"), domainOverrides = {} } = {}) {
  const organizationId = randomUUID();
  const user = { id: randomUUID(), displayName: "Action Tester" };
  const conversationId = randomUUID();
  const userMessageId = randomUUID();
  const memberId = randomUUID();
  const planId = randomUUID();
  const subscriptionId = randomUUID();
  const member = {
    id: memberId, memberNumber: 23, firstName: "Ada", lastName: "Lovelace",
    fullName: "Ada Lovelace", email: null, phone: null, dateOfBirth: null,
    joinedOn: "2026-01-01", emergencyContactName: null,
    emergencyContactPhone: null, notes: null, status: "active",
  };
  const plan = { id: planId, name: "Standard", priceAmount: 50,
    currencyCode: "USD", durationDays: 30, status: "active" };
  const source = { id: subscriptionId, memberId, planId, planName: "Standard",
    startOn: "2026-09-10", endOn: "2026-10-09", lifecycle: "active" };
  const state = { approvals: [], calls: [], member, plan, source };
  const approvalRepository = {
    async create(input) {
      const row = { ...input, id: randomUUID(), status: "pending", result: null };
      state.approvals.push(row);
      return row;
    },
    async findProposal(input) {
      return state.approvals.find((row) => row.organizationId === input.organizationId
        && row.userId === input.userId && row.userMessageId === input.userMessageId
        && row.actionKey === input.actionKey && row.argumentsHash === input.argumentsHash) || null;
    },
    async rotateToken({ organizationId: org, userId, approvalId, approvalTokenHash }) {
      const row = state.approvals.find((item) => item.id === approvalId
        && item.organizationId === org && item.userId === userId && item.status === "pending");
      if (!row) return false;
      row.approvalTokenHash = approvalTokenHash;
      return true;
    },
    async findForOwner({ organizationId: org, userId, approvalId }) {
      return state.approvals.find((row) => row.organizationId === org
        && row.userId === userId && row.id === approvalId) || null;
    },
    async claim({ organizationId: org, userId, approvalId }) {
      const row = state.approvals.find((item) => item.organizationId === org
        && item.userId === userId && item.id === approvalId && item.status === "pending"
        && new Date(item.expiresAt) > now());
      if (!row) return false;
      row.status = "executing";
      return true;
    },
    async markExpired({ approvalId }) {
      const row = state.approvals.find((item) => item.id === approvalId);
      if (row?.status === "pending") row.status = "expired";
    },
    async finish({ approvalId, status, result, errorCode }) {
      const row = state.approvals.find((item) => item.id === approvalId);
      if (row?.status === "executing") Object.assign(row, { status, result, errorCode });
    },
    async reject({ organizationId: org, userId, approvalId }) {
      const row = state.approvals.find((item) => item.organizationId === org
        && item.userId === userId && item.id === approvalId && item.status === "pending"
        && new Date(item.expiresAt) > now());
      if (!row) return false;
      row.status = "rejected";
      return true;
    },
    async listForMessage({ organizationId: org, userId, conversationId: conversation,
      userMessageIds }) {
      return state.approvals.filter((row) => row.organizationId === org && row.userId === userId
        && row.conversationId === conversation && userMessageIds.includes(row.userMessageId));
    },
  };
  const services = {
    members: {
      async getMember({ organizationId: org, memberId: target }) {
        if (org !== organizationId || target !== memberId) throw Object.assign(new Error("Member not found."), { code: "NOT_FOUND", status: 404 });
        return state.member;
      },
      async createMember(input) {
        state.calls.push({ type: "create_member", ...input });
        return { id: randomUUID(), fullName: `${input.data.firstName} ${input.data.lastName}`,
          memberNumber: 24, status: "active" };
      },
      async updateMember(input) {
        state.calls.push({ type: "update_member", ...input });
        return { id: memberId, fullName: `${input.data.firstName} ${input.data.lastName}`,
          memberNumber: 23, status: "active" };
      },
    },
    attendance: {
      async eligibility({ organizationId: org, memberId: target }) {
        if (org !== organizationId || target !== memberId) throw new Error("wrong scope");
        return { eligible: true, member: { ...state.member }, businessDate: "2026-10-09",
          subscription: { planName: "Standard" } };
      },
      async checkIn(input) {
        state.calls.push({ type: "check_in", ...input });
        return { id: randomUUID(), memberId, memberName: "Ada Lovelace",
          businessDate: "2026-10-09", checkedInAt: "2026-10-09T12:01:00.000Z" };
      },
    },
    subscriptions: {
      async listForMember() {
        return { current: null, upcoming: null, renewableSource: state.source };
      },
      async getSubscription({ organizationId: org, memberId: target, subscriptionId: targetId }) {
        if (org !== organizationId || target !== memberId || targetId !== subscriptionId) throw new Error("wrong scope");
        return state.source;
      },
      async assign(input) {
        state.calls.push({ type: "assign_subscription", ...input });
        return { id: randomUUID(), memberId, planName: state.plan.name,
          startOn: input.startOn, endOn: subscriptionDates.endOn(input.startOn, state.plan.durationDays),
          lifecycle: "active" };
      },
      async renew(input) {
        state.calls.push({ type: "renew_subscription", ...input });
        return { id: randomUUID(), memberId, planName: state.plan.name,
          startOn: "2026-10-10", endOn: "2026-11-08", lifecycle: "upcoming" };
      },
    },
    plans: {
      async getPlan({ organizationId: org, planId: target }) {
        if (org !== organizationId || target !== planId) throw new Error("wrong scope");
        return state.plan;
      },
    },
  };
  Object.assign(services.members, domainOverrides.members);
  Object.assign(services.attendance, domainOverrides.attendance);
  Object.assign(services.subscriptions, domainOverrides.subscriptions);
  Object.assign(services.plans, domainOverrides.plans);
  const service = createAiActionService({ repository: approvalRepository, ...services,
    now, executeGymFlowTool: async () => ({}) });
  const context = { organizationId, user, conversationId, userMessageId };
  return { service, state, context, memberId, planId, subscriptionId, user };
}

async function propose(service, context, toolName, args, permissions) {
  return service.executeTool({ ...context, userId: context.user.id, permissions,
    toolName, args });
}

test("all enabled write tools create exact pending proposals and execute existing domain services only after confirmation", async () => {
  const cases = [
    { tool: "create_member", permissions: ["members.create"], args: {
      firstName: "Grace", lastName: "Hopper", email: null, phone: null,
      dateOfBirth: null, joinedOn: null, emergencyContactName: null,
      emergencyContactPhone: null, notes: null,
    }, expected: "create_member" },
    { tool: "update_member", permissions: ["members.update", "members.read"], args: {
      memberId: "MEMBER_ID", phone: "+1 555 0100", firstName: null, lastName: null,
      email: null, dateOfBirth: null, emergencyContactName: null,
      emergencyContactPhone: null, notes: null,
    }, expected: "update_member" },
    { tool: "check_in_member", permissions: ["attendance.check_in", "attendance.read"], args: {
      memberId: "MEMBER_ID",
    }, expected: "check_in" },
    { tool: "assign_subscription", permissions: ["subscriptions.create", "subscriptions.read",
      "members.read", "membership_plans.read"], args: {
      memberId: "MEMBER_ID", planId: "PLAN_ID", startOn: "2026-10-09",
    }, expected: "assign_subscription" },
    { tool: "renew_subscription", permissions: ["subscriptions.renew", "subscriptions.read",
      "members.read", "membership_plans.read"], args: {
      memberId: "MEMBER_ID", subscriptionId: "SUBSCRIPTION_ID", planId: "PLAN_ID",
    }, expected: "renew_subscription" },
  ];

  for (const item of cases) {
    const testFixture = fixture();
    const args = JSON.parse(JSON.stringify(item.args)
      .replaceAll("MEMBER_ID", testFixture.memberId)
      .replaceAll("PLAN_ID", testFixture.planId)
      .replaceAll("SUBSCRIPTION_ID", testFixture.subscriptionId));
    const pending = await propose(testFixture.service, testFixture.context, item.tool,
      args, item.permissions);
    assert.equal(testFixture.state.approvals.length, 1);
    assert.equal(testFixture.state.calls.length, 0, "proposal must not mutate GymFlow data");
    assert.equal(pending.modelOutput.status, "awaiting_user_confirmation");
    assert.equal(pending.approval.actionKey, item.expected);

    const confirmed = await testFixture.service.confirm({ ...testFixture.context,
      permissions: item.permissions, approvalId: pending.approval.id,
      token: pending.approval.token, requestId: randomUUID() });
    assert.equal(confirmed.status, "completed");
    assert.equal(testFixture.state.calls[0].type, item.expected);
    await assert.rejects(() => testFixture.service.confirm({ ...testFixture.context,
      permissions: item.permissions, approvalId: pending.approval.id,
      token: pending.approval.token, requestId: randomUUID() }), { code: "CONFLICT" });
  }
});

test("missing details and invalid arguments never create proposals", async () => {
  const testFixture = fixture();
  await assert.rejects(() => propose(testFixture.service, testFixture.context,
    "create_member", { lastName: "Lovelace" }, ["members.create"]), { code: "VALIDATION_ERROR" });
  await assert.rejects(() => propose(testFixture.service, testFixture.context,
    "update_member", { memberId: testFixture.memberId, status: "archived" },
    ["members.update", "members.read"]), { code: "VALIDATION_ERROR" });
  await assert.rejects(() => propose(testFixture.service, testFixture.context,
    "assign_subscription", { memberId: testFixture.memberId, planId: "bad", startOn: "2026-10-09" },
    ["subscriptions.create", "subscriptions.read", "members.read", "membership_plans.read"]),
  { code: "VALIDATION_ERROR" });
  assert.equal(testFixture.state.approvals.length, 0);
});

test("permissions are checked before proposal reads and again at confirmation", async () => {
  let reads = 0;
  const denied = fixture({ domainOverrides: { members: {
    getMember: async () => { reads += 1; throw new Error("must not read"); },
  } } });
  await assert.rejects(() => propose(denied.service, denied.context, "update_member", {
    memberId: denied.memberId, phone: "123",
  }, ["members.read"]), { code: "AI_ACTION_PERMISSION_REQUIRED" });
  assert.equal(reads, 0);
  assert.equal(denied.state.calls.length, 0);
});

test("approvals reject altered, cross-tenant, expired, and replayed confirmations", async () => {
  const testFixture = fixture();
  const pending = await propose(testFixture.service, testFixture.context, "create_member", {
    firstName: "Katherine", lastName: "Johnson", email: null, phone: null,
    dateOfBirth: null, joinedOn: null, emergencyContactName: null,
    emergencyContactPhone: null, notes: null,
  }, ["members.create"]);
  testFixture.state.approvals[0].arguments.firstName = "Tampered";
  await assert.rejects(() => testFixture.service.confirm({ ...testFixture.context,
    permissions: ["members.create"], approvalId: pending.approval.id,
    token: pending.approval.token, requestId: randomUUID() }), { code: "AI_ACTION_APPROVAL_TAMPERED" });
  assert.equal(testFixture.state.calls.length, 0);

  const other = fixture();
  const otherProposal = await propose(other.service, other.context, "create_member", {
    firstName: "Katherine", lastName: "Johnson", email: null, phone: null,
    dateOfBirth: null, joinedOn: null, emergencyContactName: null,
    emergencyContactPhone: null, notes: null,
  }, ["members.create"]);
  await assert.rejects(() => other.service.confirm({
    organizationId: randomUUID(), user: other.context.user, permissions: ["members.create"],
    approvalId: otherProposal.approval.id, token: otherProposal.approval.token,
    requestId: randomUUID(),
  }), { code: "NOT_FOUND" });

  let current = new Date("2026-10-09T12:00:00.000Z");
  const expired = fixture({ now: () => current });
  const expiredProposal = await propose(expired.service, expired.context, "create_member", {
    firstName: "Katherine", lastName: "Johnson", email: null, phone: null,
    dateOfBirth: null, joinedOn: null, emergencyContactName: null,
    emergencyContactPhone: null, notes: null,
  }, ["members.create"]);
  current = new Date(current.getTime() + 11 * 60 * 1000);
  await assert.rejects(() => expired.service.confirm({ ...expired.context,
    permissions: ["members.create"], approvalId: expiredProposal.approval.id,
    token: expiredProposal.approval.token, requestId: randomUUID() }),
  { code: "AI_ACTION_APPROVAL_EXPIRED" });
  assert.equal(expired.state.calls.length, 0);
});

test("declined and failed domain actions cannot be replayed", async () => {
  const declined = fixture();
  const declinedProposal = await propose(declined.service, declined.context, "create_member", {
    firstName: "Katherine", lastName: "Johnson", email: null, phone: null,
    dateOfBirth: null, joinedOn: null, emergencyContactName: null,
    emergencyContactPhone: null, notes: null,
  }, ["members.create"]);
  assert.equal((await declined.service.reject({ ...declined.context,
    approvalId: declinedProposal.approval.id, token: declinedProposal.approval.token })).status,
  "rejected");
  await assert.rejects(() => declined.service.confirm({ ...declined.context,
    permissions: ["members.create"], approvalId: declinedProposal.approval.id,
    token: declinedProposal.approval.token, requestId: randomUUID() }), { code: "CONFLICT" });

  const failed = fixture({ domainOverrides: { members: {
    createMember: async () => { throw new Error("database internal detail"); },
  } } });
  const failedProposal = await propose(failed.service, failed.context, "create_member", {
    firstName: "Katherine", lastName: "Johnson", email: null, phone: null,
    dateOfBirth: null, joinedOn: null, emergencyContactName: null,
    emergencyContactPhone: null, notes: null,
  }, ["members.create"]);
  await assert.rejects(() => failed.service.confirm({ ...failed.context,
    permissions: ["members.create"], approvalId: failedProposal.approval.id,
    token: failedProposal.approval.token, requestId: randomUUID() }),
  { code: "AI_ACTION_EXECUTION_FAILED" });
  assert.equal(failed.state.approvals[0].status, "failed");
  await assert.rejects(() => failed.service.confirm({ ...failed.context,
    permissions: ["members.create"], approvalId: failedProposal.approval.id,
    token: failedProposal.approval.token, requestId: randomUUID() }), { code: "CONFLICT" });
});

test("a daily duplicate check-in domain conflict is surfaced and remains non-replayable", async () => {
  const duplicate = fixture({ domainOverrides: { attendance: {
    checkIn: async () => { throw new ConflictError("Member already checked in today."); },
  } } });
  const pending = await propose(duplicate.service, duplicate.context, "check_in_member", {
    memberId: duplicate.memberId,
  }, ["attendance.check_in", "attendance.read"]);
  await assert.rejects(() => duplicate.service.confirm({ ...duplicate.context,
    permissions: ["attendance.check_in", "attendance.read"],
    approvalId: pending.approval.id, token: pending.approval.token, requestId: randomUUID() }),
  { code: "CONFLICT" });
  assert.equal(duplicate.state.approvals[0].status, "failed");
});

test("history hydration reissues a one-time token without exposing stored approval internals", async () => {
  const testFixture = fixture();
  const pending = await propose(testFixture.service, testFixture.context, "create_member", {
    firstName: "Katherine", lastName: "Johnson", email: null, phone: null,
    dateOfBirth: null, joinedOn: null, emergencyContactName: null,
    emergencyContactPhone: null, notes: null,
  }, ["members.create"]);

  const [hydrated] = await testFixture.service.listForMessages({
    organizationId: testFixture.context.organizationId,
    userId: testFixture.context.user.id,
    conversationId: testFixture.context.conversationId,
    userMessageIds: [testFixture.context.userMessageId],
  });
  assert.equal(hydrated.status, "pending");
  assert.notEqual(hydrated.token, pending.approval.token);
  assert.equal(testFixture.state.approvals[0].approvalTokenHash, hash(hydrated.token));
  assert.equal("approvalTokenHash" in hydrated, false);
  assert.equal("arguments" in hydrated, false);

  const confirmed = await testFixture.service.confirm({ ...testFixture.context,
    permissions: ["members.create"], approvalId: hydrated.id, token: hydrated.token,
    requestId: randomUUID() });
  assert.equal(confirmed.status, "completed");
});

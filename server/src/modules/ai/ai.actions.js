const { createHash, randomBytes, timingSafeEqual } = require("node:crypto");
const { AppError, ConflictError, NotFoundError, ValidationError } = require("../../shared/errors");
const repository = require("./ai.action-approvals.repository");
const members = require("../members/members.service");
const memberValidation = require("../members/members.validation");
const attendance = require("../attendance/attendance.service");
const attendanceValidation = require("../attendance/attendance.validation");
const subscriptions = require("../subscriptions/subscriptions.service");
const subscriptionValidation = require("../subscriptions/subscriptions.validation");
const subscriptionDates = require("../subscriptions/subscription-dates");
const plans = require("../membership-plans/plans.service");
const agent = require("./ai.agent");
const gymFlowTools = require("./ai.tools");

const APPROVAL_TTL_MS = 10 * 60 * 1000;
const MAX_RESULT_LENGTH = 2000;
const MEMBER_FIELDS = Object.freeze([
  "firstName", "lastName", "email", "phone", "dateOfBirth", "joinedOn",
  "emergencyContactName", "emergencyContactPhone", "notes",
]);
const MEMBER_UPDATE_FIELDS = Object.freeze(MEMBER_FIELDS.filter((field) => field !== "joinedOn"));
const TOOL_PERMISSIONS = Object.freeze({
  get_member_summary: ["members.read"],
  get_attendance_summary: ["attendance.read"],
  get_subscription_summary: ["subscriptions.read"],
  get_recent_activity_summary: ["members.read", "attendance.read"],
  get_member_attendance: ["members.read", "attendance.read"],
  find_members: ["members.read"],
  list_active_membership_plans: ["membership_plans.read"],
  create_member: ["members.create"],
  update_member: ["members.update", "members.read"],
  check_in_member: ["attendance.check_in", "attendance.read"],
  assign_subscription: ["subscriptions.create", "subscriptions.read", "members.read", "membership_plans.read"],
  renew_subscription: ["subscriptions.renew", "subscriptions.read", "members.read", "membership_plans.read"],
});

function stableValue(value) {
  if (Array.isArray(value)) return value.map(stableValue);
  if (!value || typeof value !== "object") return value;
  return Object.fromEntries(Object.keys(value).sort().map((key) => [key, stableValue(value[key])]));
}

function canonicalJson(value) {
  return JSON.stringify(stableValue(value));
}

function hash(value) {
  return createHash("sha256").update(value).digest("hex");
}

function safeDate(value) {
  return value instanceof Date ? value.toISOString() : String(value || "");
}

function assertObject(args, allowedKeys, requiredKeys = []) {
  if (!args || typeof args !== "object" || Array.isArray(args)) {
    throw new ValidationError({ action: ["Action arguments must be a JSON object."] });
  }
  if (Object.keys(args).some((key) => !allowedKeys.includes(key))) {
    throw new ValidationError({ action: ["The proposed action contains unsupported fields."] });
  }
  const missing = requiredKeys.filter((key) => args[key] === undefined || args[key] === null || args[key] === "");
  if (missing.length) {
    throw new ValidationError({ action: [`The action needs: ${missing.join(", ")}.`] });
  }
}

function requirePermissions(permissions, toolName) {
  const required = TOOL_PERMISSIONS[toolName] || [];
  if (!required.every((permission) => permissions.includes(permission))) {
    throw new AppError({ status: 403, code: "AI_ACTION_PERMISSION_REQUIRED",
      message: "Your account does not have permission for this GymFlow action." });
  }
}

function publicMember(member) {
  return { id: member.id, fullName: member.fullName, memberNumber: member.memberNumber,
    status: member.status };
}

function publicSubscription(subscription) {
  return { id: subscription.id, memberId: subscription.memberId,
    planName: subscription.planName, startOn: safeDate(subscription.startOn).slice(0, 10),
    endOn: safeDate(subscription.endOn).slice(0, 10), lifecycle: subscription.lifecycle };
}

function actionSummary(actionKey, detail) {
  return { actionKey, ...detail };
}

function validationRequest(params = {}, body = {}) {
  return { params, body };
}

function createAiActionService(dependencies = {}) {
  const approvals = dependencies.repository || repository;
  const memberService = dependencies.members || members;
  const memberRules = dependencies.memberValidation || memberValidation;
  const attendanceService = dependencies.attendance || attendance;
  const attendanceRules = dependencies.attendanceValidation || attendanceValidation;
  const subscriptionService = dependencies.subscriptions || subscriptions;
  const subscriptionRules = dependencies.subscriptionValidation || subscriptionValidation;
  const dateRules = dependencies.subscriptionDates || subscriptionDates;
  const planService = dependencies.plans || plans;
  const toolExecutor = dependencies.executeGymFlowTool || gymFlowTools.executeGymFlowTool;
  const now = dependencies.now || (() => new Date());

  async function readTool({ organizationId, permissions, toolName, args }) {
    requirePermissions(permissions, toolName);
    if (["get_member_summary", "get_attendance_summary", "get_subscription_summary",
      "get_recent_activity_summary", "get_member_attendance"].includes(toolName)) {
      const validated = agent.validateAgentToolCall({ toolName, args });
      return agent.executeAgentTool({ organizationId, permissions, ...validated, toolExec: toolExecutor });
    }
    if (toolName === "find_members") {
      assertObject(args, ["search"], ["search"]);
      if (typeof args.search !== "string" || !args.search.trim() || args.search.length > 100) {
        throw new ValidationError({ search: ["Enter a member name or number up to 100 characters."] });
      }
      const result = await memberService.listMembers({ organizationId, query: {
        page: 1, pageSize: 5, search: args.search.trim(), status: "", sort: "name", order: "asc",
      } });
      return { members: result.items.slice(0, 5).map((member) => ({
        id: member.id, fullName: member.fullName, memberNumber: member.memberNumber,
        status: member.status,
      })) };
    }
    if (toolName === "list_active_membership_plans") {
      assertObject(args, ["search"], ["search"]);
      if (typeof args.search !== "string" || args.search.length > 100) {
        throw new ValidationError({ search: ["Plan search must be 100 characters or fewer."] });
      }
      const result = await planService.listPlans({ organizationId, query: {
        page: 1, pageSize: 5, search: args.search.trim(), status: "active",
        sort: "name", order: "asc",
      } });
      return { plans: result.items.slice(0, 5).map((plan) => ({
        id: plan.id, name: plan.name, priceAmount: Number(plan.priceAmount),
        currencyCode: plan.currencyCode, durationDays: plan.durationDays,
      })) };
    }
    throw new AppError({ status: 400, code: "UNSUPPORTED_AGENT_TOOL",
      message: "This agent tool is not supported." });
  }

  async function prepareAction({ organizationId, userId, permissions, conversationId,
    userMessageId, toolName, args }) {
    requirePermissions(permissions, toolName);
    let actionKey;
    let validatedArgs;
    let summary;
    switch (toolName) {
      case "create_member": {
        assertObject(args, MEMBER_FIELDS, ["firstName", "lastName"]);
        const validated = memberRules.validateCreate(validationRequest({}, args)).body;
        actionKey = "create_member";
        validatedArgs = validated;
        summary = actionSummary(actionKey, {
          memberName: `${validated.firstName} ${validated.lastName}`,
          joinedOn: validated.joinedOn,
          fields: MEMBER_FIELDS.filter((field) => validated[field] !== null)
            .reduce((data, field) => ({ ...data, [field]: validated[field] }), {}),
        });
        break;
      }
      case "update_member": {
        assertObject(args, ["memberId", ...MEMBER_UPDATE_FIELDS], ["memberId"]);
        if (!MEMBER_UPDATE_FIELDS.some((field) => args[field] !== null && args[field] !== undefined)) {
          throw new ValidationError({ action: ["Provide at least one member detail to update."] });
        }
        const memberId = memberRules.validateMemberId(validationRequest({ memberId: args.memberId })).params.memberId;
        const current = await memberService.getMember({ organizationId, memberId });
        if (current.status === "archived") throw new ConflictError("Archived members cannot be modified.");
        const merged = {
          firstName: current.firstName,
          lastName: current.lastName,
          email: current.email,
          phone: current.phone,
          dateOfBirth: current.dateOfBirth,
          joinedOn: current.joinedOn,
          emergencyContactName: current.emergencyContactName,
          emergencyContactPhone: current.emergencyContactPhone,
          notes: current.notes,
        };
        for (const field of MEMBER_UPDATE_FIELDS) {
          if (args[field] !== null && args[field] !== undefined) merged[field] = args[field];
        }
        const data = memberRules.validateUpdate(validationRequest({ memberId }, merged)).body;
        actionKey = "update_member";
        validatedArgs = { memberId, data };
        summary = actionSummary(actionKey, {
          member: publicMember(current),
          changes: MEMBER_UPDATE_FIELDS.filter((field) => args[field] !== null && args[field] !== undefined)
            .reduce((changes, field) => ({ ...changes, [field]: data[field] }), {}),
        });
        break;
      }
      case "check_in_member": {
        assertObject(args, ["memberId"], ["memberId"]);
        const { memberId } = attendanceRules.validateCheckIn(validationRequest({}, args)).body;
        const eligibility = await attendanceService.eligibility({ organizationId, memberId });
        if (!eligibility.eligible) {
          return { unavailable: true, modelOutput: {
            status: "not_eligible", reason: eligibility.reason,
            reasonCode: eligibility.reasonCode,
          } };
        }
        actionKey = "check_in";
        validatedArgs = { memberId };
        summary = actionSummary(actionKey, {
          member: publicMember(eligibility.member),
          businessDate: eligibility.businessDate,
          planName: eligibility.subscription?.planName,
        });
        break;
      }
      case "assign_subscription": {
        assertObject(args, ["memberId", "planId", "startOn"], ["memberId", "planId", "startOn"]);
        const validated = subscriptionRules.validateAssign(validationRequest(
          { memberId: args.memberId }, { planId: args.planId, startOn: args.startOn }
        ));
        const member = await memberService.getMember({ organizationId, memberId: validated.params.memberId });
        if (member.status !== "active") throw new ConflictError("Activate the member before assigning a subscription.");
        const plan = await planService.getPlan({ organizationId, planId: validated.body.planId });
        if (plan.status !== "active") throw new ConflictError("Inactive plans cannot be assigned.");
        const current = await subscriptionService.listForMember({ organizationId,
          memberId: member.id, page: 1, pageSize: 1 });
        if (current.current || current.upcoming) {
          throw new ConflictError("This member already has a current or scheduled subscription.");
        }
        const endOn = dateRules.endOn(validated.body.startOn, plan.durationDays);
        if (!dateRules.validDate(endOn) || endOn < dateRules.today()) {
          throw new ValidationError({ startOn: ["A new subscription must not already be expired."] });
        }
        if (validated.body.startOn < member.joinedOn) {
          throw new ValidationError({ startOn: ["Start date cannot precede the member's joined date."] });
        }
        actionKey = "assign_subscription";
        validatedArgs = { memberId: member.id, planId: plan.id, startOn: validated.body.startOn };
        summary = actionSummary(actionKey, {
          member: publicMember(member),
          plan: { id: plan.id, name: plan.name, priceAmount: Number(plan.priceAmount),
            currencyCode: plan.currencyCode, durationDays: plan.durationDays },
          startOn: validated.body.startOn,
          endOn,
          paymentNote: "This assigns subscription terms only; no payment or ledger entry will be recorded.",
        });
        break;
      }
      case "renew_subscription": {
        assertObject(args, ["memberId", "subscriptionId", "planId"], ["memberId", "subscriptionId", "planId"]);
        const params = subscriptionRules.validateDetail(validationRequest({
          memberId: args.memberId, subscriptionId: args.subscriptionId,
        })).params;
        const planId = subscriptionRules.validateRenew(validationRequest(params, { planId: args.planId })).body.planId;
        const member = await memberService.getMember({ organizationId, memberId: params.memberId });
        if (member.status !== "active") throw new ConflictError("Activate the member before renewing a subscription.");
        const source = await subscriptionService.getSubscription({
          organizationId, memberId: member.id, subscriptionId: params.subscriptionId,
        });
        const list = await subscriptionService.listForMember({ organizationId,
          memberId: member.id, page: 1, pageSize: 1 });
        if (list.renewableSource?.id !== source.id) {
          throw new ConflictError("Only the latest renewable subscription can be renewed.");
        }
        const plan = await planService.getPlan({ organizationId, planId });
        if (plan.status !== "active") throw new ConflictError("Inactive plans cannot be assigned.");
        const startOn = dateRules.renewalStartOn(source.endOn);
        const endOn = dateRules.endOn(startOn, plan.durationDays);
        if (!dateRules.validDate(startOn) || !dateRules.validDate(endOn)) {
          throw new ValidationError({ planId: ["The renewal period is outside the supported date range."] });
        }
        actionKey = "renew_subscription";
        validatedArgs = { memberId: member.id, subscriptionId: source.id, planId: plan.id };
        summary = actionSummary(actionKey, {
          member: publicMember(member),
          previousSubscription: publicSubscription(source),
          plan: { id: plan.id, name: plan.name, priceAmount: Number(plan.priceAmount),
            currencyCode: plan.currencyCode, durationDays: plan.durationDays },
          startOn, endOn,
          paymentNote: "This creates renewal terms only; no payment or ledger entry will be recorded.",
        });
        break;
      }
      default:
        throw new AppError({ status: 400, code: "UNSUPPORTED_AGENT_ACTION",
          message: "This GymFlow action is not supported." });
    }

    const argsHash = hash(`${actionKey}\0${canonicalJson(validatedArgs)}`);
    let token = randomBytes(32).toString("base64url");
    const tokenHash = hash(token);
    const expiresAt = new Date(now().getTime() + APPROVAL_TTL_MS);
    let approval;
    try {
      approval = await approvals.create({ organizationId, userId, conversationId,
        userMessageId, actionKey, arguments: validatedArgs, argumentsHash: argsHash,
        approvalTokenHash: tokenHash, expiresAt });
    } catch (error) {
      if (error.code !== "ER_DUP_ENTRY") throw error;
      approval = await approvals.findProposal({ organizationId, userId, conversationId,
        userMessageId, actionKey, argumentsHash: argsHash });
      if (!approval || approval.status !== "pending" ||
          new Date(approval.expiresAt).getTime() <= now().getTime() ||
          !await approvals.rotateToken({ organizationId, userId, approvalId: approval.id,
            approvalTokenHash: tokenHash })) {
        throw new ConflictError("This action proposal is no longer available. Send a new message to propose it again.");
      }
    }
    if (!approval) throw new AppError({ status: 503, code: "AI_ACTION_UNAVAILABLE",
      message: "The action could not be prepared. Please try again." });

    const publicApproval = {
      id: approval.id,
      token,
      actionKey,
      summary,
      status: "pending",
      expiresAt: safeDate(approval.expiresAt || expiresAt),
    };
    const modelOutput = { status: "awaiting_user_confirmation", summary,
      expiresAt: publicApproval.expiresAt };
    return { modelOutput, approval: publicApproval };
  }

  async function executeStoredAction({ organizationId, user, requestId, approval }) {
    const stored = approval.arguments;
    switch (approval.actionKey) {
      case "create_member": {
        const data = memberRules.validateCreate(validationRequest({}, stored)).body;
        const created = await memberService.createMember({ organizationId,
          actorUserId: user.id, data, requestId });
        return { id: created.id, fullName: created.fullName,
          memberNumber: created.memberNumber, status: created.status };
      }
      case "update_member": {
        const validated = memberRules.validateUpdate(validationRequest(
          { memberId: stored.memberId }, stored.data
        ));
        const updated = await memberService.updateMember({ organizationId,
          memberId: validated.params.memberId, actorUserId: user.id,
          data: validated.body, requestId });
        return { id: updated.id, fullName: updated.fullName,
          memberNumber: updated.memberNumber, status: updated.status };
      }
      case "check_in": {
        const { memberId } = attendanceRules.validateCheckIn(validationRequest({}, stored)).body;
        const record = await attendanceService.checkIn({ organizationId, memberId,
          actorUserId: user.id, requestId });
        return { id: record.id, memberId: record.memberId, memberName: record.memberName,
          businessDate: safeDate(record.businessDate).slice(0, 10), checkedInAt: safeDate(record.checkedInAt) };
      }
      case "assign_subscription": {
        const validated = subscriptionRules.validateAssign(validationRequest(
          { memberId: stored.memberId }, { planId: stored.planId, startOn: stored.startOn }
        ));
        const subscription = await subscriptionService.assign({ organizationId,
          memberId: validated.params.memberId, actorUserId: user.id,
          ...validated.body, requestId });
        return publicSubscription(subscription);
      }
      case "renew_subscription": {
        const validated = subscriptionRules.validateRenew(validationRequest({
          memberId: stored.memberId, subscriptionId: stored.subscriptionId,
        }, { planId: stored.planId }));
        const subscription = await subscriptionService.renew({ organizationId,
          ...validated.params, actorUserId: user.id, ...validated.body, requestId });
        return publicSubscription(subscription);
      }
      default:
        throw new AppError({ status: 400, code: "UNSUPPORTED_AGENT_ACTION",
          message: "This approved action is not supported." });
    }
  }

  async function confirm({ organizationId, user, permissions = [], approvalId, token, requestId }) {
    const approval = await approvals.findForOwner({ organizationId, userId: user.id, approvalId });
    if (!approval) throw new NotFoundError("The action approval was not found.");
    const receivedHash = hash(token);
    const storedHash = Buffer.from(approval.approvalTokenHash || "", "hex");
    const candidateHash = Buffer.from(receivedHash, "hex");
    if (storedHash.length !== candidateHash.length || !timingSafeEqual(storedHash, candidateHash)) {
      throw new NotFoundError("The action approval was not found.");
    }
    if (approval.status !== "pending") {
      throw new ConflictError("This action approval has already been used or is no longer pending.");
    }
    if (new Date(approval.expiresAt).getTime() <= now().getTime()) {
      await approvals.markExpired({ organizationId, userId: user.id, approvalId });
      throw new AppError({ status: 410, code: "AI_ACTION_APPROVAL_EXPIRED",
        message: "This action approval has expired. Ask GymFlow AI to prepare a new proposal." });
    }
    const argsHash = hash(`${approval.actionKey}\0${canonicalJson(approval.arguments)}`);
    if (argsHash !== approval.argumentsHash) {
      throw new AppError({ status: 409, code: "AI_ACTION_APPROVAL_TAMPERED",
        message: "This action proposal has changed and cannot be executed." });
    }
    requirePermissions(permissions, approval.actionKey === "check_in" ? "check_in_member" : approval.actionKey);
    const claimed = await approvals.claim({ organizationId, userId: user.id, approvalId });
    if (!claimed) throw new ConflictError("This action approval has already been used or has expired.");
    try {
      const result = await executeStoredAction({ organizationId, user, requestId, approval });
      await approvals.finish({ organizationId, userId: user.id, approvalId,
        status: "completed", result });
      return { approvalId, status: "completed", result };
    } catch (error) {
      const safeError = error instanceof AppError ? error : new AppError({
        status: 503, code: "AI_ACTION_EXECUTION_FAILED",
        message: "The approved action could not be completed. It cannot be replayed.",
      });
      await approvals.finish({ organizationId, userId: user.id, approvalId,
        status: "failed", errorCode: safeError.code }).catch(() => {});
      throw safeError;
    }
  }

  async function reject({ organizationId, user, approvalId, token }) {
    const approval = await approvals.findForOwner({ organizationId, userId: user.id, approvalId });
    if (!approval) throw new NotFoundError("The action approval was not found.");
    const candidate = Buffer.from(hash(token), "hex");
    const stored = Buffer.from(approval.approvalTokenHash || "", "hex");
    if (stored.length !== candidate.length || !timingSafeEqual(stored, candidate)) {
      throw new NotFoundError("The action approval was not found.");
    }
    if (approval.status !== "pending") throw new ConflictError("This action approval is no longer pending.");
    if (new Date(approval.expiresAt).getTime() <= now().getTime()) {
      await approvals.markExpired({ organizationId, userId: user.id, approvalId });
      throw new AppError({ status: 410, code: "AI_ACTION_APPROVAL_EXPIRED",
        message: "This action approval has expired." });
    }
    if (!await approvals.reject({ organizationId, userId: user.id, approvalId })) {
      throw new ConflictError("This action approval has already been used or has expired.");
    }
    return { approvalId, status: "rejected" };
  }

  async function listForMessages({ organizationId, userId, conversationId, userMessageIds }) {
    const rows = await approvals.listForMessage({
      organizationId, userId, conversationId, userMessageIds,
    });
    const result = [];
    for (const row of rows) {
      let status = row.status;
      let token;
      if (status === "pending" && new Date(row.expiresAt).getTime() <= now().getTime()) {
        await approvals.markExpired({ organizationId, userId, approvalId: row.id });
        status = "expired";
      } else if (status === "pending") {
        const candidate = randomBytes(32).toString("base64url");
        const rotated = await approvals.rotateToken({
          organizationId,
          userId,
          approvalId: row.id,
          approvalTokenHash: hash(candidate),
        });
        if (rotated) token = candidate;
        else status = (await approvals.findForOwner({
          organizationId, userId, approvalId: row.id,
        }))?.status || "expired";
      }
      result.push({
        id: row.id,
        actionKey: row.actionKey,
        status,
        expiresAt: safeDate(row.expiresAt),
        result: row.result || null,
        errorCode: row.errorCode || null,
        ...(token ? { token } : {}),
      });
    }
    return result;
  }

  async function executeTool({ organizationId, userId, permissions, conversationId,
    userMessageId, toolName, args }) {
    if (TOOL_PERMISSIONS[toolName]?.some((permission) => ["members.create", "members.update",
      "attendance.check_in", "subscriptions.create", "subscriptions.renew"].includes(permission))) {
      return prepareAction({ organizationId, userId, permissions, conversationId,
        userMessageId, toolName, args });
    }
    return { modelOutput: await readTool({ organizationId, permissions, toolName, args }) };
  }

  return { executeTool, confirm, reject, listForMessages };
}

module.exports = { createAiActionService, actionService: createAiActionService(),
  APPROVAL_TTL_MS, TOOL_PERMISSIONS, canonicalJson, hash };

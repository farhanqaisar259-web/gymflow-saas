const { ConflictError, NotFoundError, ValidationError } = require("../../shared/errors");
const { withTransaction } = require("../../db/transaction");
const auditRepository = require("../audit/audit.repository");
const plansRepository = require("../membership-plans/plans.repository");
const repository = require("./subscriptions.repository");
const dates = require("./subscription-dates");

function mapSubscription(row) {
  return {
    id: row.id,
    memberId: row.member_id,
    planId: row.plan_id,
    planName: row.plan_name_snapshot,
    priceAmount: row.price_amount_snapshot,
    currencyCode: row.currency_code_snapshot.trim(),
    durationDays: row.duration_days_snapshot,
    startOn: row.start_on,
    endOn: row.end_on,
    lifecycle: row.lifecycle,
    cancelledAt: row.cancelled_at,
    renewedFromId: row.renewed_from_id,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

async function requireMember(organizationId, memberId, db, lock = false) {
  const member = await repository.findMember(organizationId, memberId, db, lock);
  if (!member) throw new NotFoundError("Member not found.");
  return member;
}

function requireActiveMember(member) {
  if (member.status !== "active") {
    throw new ConflictError("Activate the member profile before assigning or renewing a subscription.");
  }
}

async function requireActivePlan(organizationId, planId, db) {
  const plan = await plansRepository.findById(organizationId, planId, db, true);
  if (!plan) throw new NotFoundError("Plan not found.");
  if (plan.status !== "active") throw new ConflictError("Inactive plans cannot be assigned.");
  return plan;
}

function safeEndOn(startOn, durationDays) {
  const endOn = dates.endOn(startOn, durationDays);
  if (!dates.validDate(endOn)) {
    throw new ValidationError({ startOn: ["The resulting end date is outside the supported range."] });
  }
  return endOn;
}

function translateSubscriptionConflict(error) {
  if (error.code === "ER_DUP_ENTRY") {
    throw new ConflictError("This member already has a subscription for the requested period.");
  }
  throw error;
}

async function listForMember({ organizationId, memberId, page, pageSize }) {
  await requireMember(organizationId, memberId);
  const [live, latest, history] = await Promise.all([
    repository.currentAndUpcoming(organizationId, memberId),
    repository.latestUncancelled(organizationId, memberId),
    repository.listHistory(organizationId, memberId, page, pageSize),
  ]);
  const current = live.find((item) => item.lifecycle === "active") || null;
  const upcoming = live.find((item) => item.lifecycle === "upcoming") || null;
  const renewable = !upcoming && latest && ["active", "expired"].includes(latest.lifecycle)
    ? latest : null;
  return {
    current: current && mapSubscription(current),
    upcoming: upcoming && mapSubscription(upcoming),
    renewableSource: renewable && mapSubscription(renewable),
    history: history.items.map(mapSubscription),
    total: history.total,
  };
}

async function getSubscription({ organizationId, memberId, subscriptionId }) {
  await requireMember(organizationId, memberId);
  const subscription = await repository.findById(organizationId, memberId, subscriptionId);
  if (!subscription) throw new NotFoundError("Subscription not found.");
  return mapSubscription(subscription);
}

async function assign({ organizationId, memberId, actorUserId, planId, startOn, requestId }) {
  try {
    return await withTransaction(async (db) => {
      const member = await requireMember(organizationId, memberId, db, true);
      requireActiveMember(member);
      if (startOn < member.joined_on) {
        throw new ValidationError({ startOn: ["Start date cannot precede the member's joined date."] });
      }
      const plan = await requireActivePlan(organizationId, planId, db);
      const endOn = safeEndOn(startOn, plan.duration_days);
      if (endOn < dates.today()) {
        throw new ValidationError({ startOn: ["A new subscription must not already be expired."] });
      }
      if (await repository.hasLiveForMember(organizationId, memberId, db)) {
        throw new ConflictError("This member already has a current or scheduled subscription. Use renewal or cancel the existing one.");
      }
      if (await repository.hasOverlap(organizationId, memberId, startOn, endOn, db)) {
        throw new ConflictError("The requested dates overlap an existing subscription.");
      }
      const subscription = await repository.create(
        organizationId, memberId, plan, startOn, endOn, actorUserId, null, db
      );
      await auditRepository.record({ organizationId, actorUserId,
        eventType: "subscription.assigned",
        metadata: { memberId, subscriptionId: subscription.id, planId, startOn, endOn },
        requestId }, db);
      return mapSubscription(subscription);
    });
  } catch (error) { translateSubscriptionConflict(error); }
}

async function renew({ organizationId, memberId, subscriptionId, actorUserId, planId, requestId }) {
  try {
    return await withTransaction(async (db) => {
      const member = await requireMember(organizationId, memberId, db, true);
      requireActiveMember(member);
      const source = await repository.findById(organizationId, memberId, subscriptionId, db, true);
      if (!source) throw new NotFoundError("Subscription not found.");
      if (source.lifecycle === "cancelled" || source.lifecycle === "upcoming") {
        throw new ConflictError("Only the latest active or expired subscription can be renewed.");
      }
      const latest = await repository.latestUncancelled(organizationId, memberId, db);
      if (latest?.id !== source.id || await repository.hasLiveForMember(organizationId, memberId, db)
        && source.lifecycle !== "active") {
        throw new ConflictError("A newer subscription already exists for this member.");
      }
      const plan = await requireActivePlan(organizationId, planId, db);
      const startOn = dates.renewalStartOn(source.end_on);
      if (!dates.validDate(startOn)) {
        throw new ValidationError({ startOn: ["The renewal date is outside the supported range."] });
      }
      const endOn = safeEndOn(startOn, plan.duration_days);
      if (await repository.hasOverlap(organizationId, memberId, startOn, endOn, db)) {
        throw new ConflictError("The renewal dates overlap an existing subscription.");
      }
      const subscription = await repository.create(
        organizationId, memberId, plan, startOn, endOn, actorUserId, source.id, db
      );
      await auditRepository.record({ organizationId, actorUserId,
        eventType: "subscription.renewed",
        metadata: { memberId, subscriptionId: subscription.id,
          renewedFromId: source.id, planId, startOn, endOn }, requestId }, db);
      return mapSubscription(subscription);
    });
  } catch (error) { translateSubscriptionConflict(error); }
}

async function cancel({ organizationId, memberId, subscriptionId, actorUserId, requestId }) {
  return withTransaction(async (db) => {
    const member = await requireMember(organizationId, memberId, db, true);
    if (member.status === "archived") {
      throw new ConflictError("Archived members' subscriptions cannot be changed.");
    }
    const existing = await repository.findById(organizationId, memberId, subscriptionId, db, true);
    if (!existing) throw new NotFoundError("Subscription not found.");
    if (!["active", "upcoming"].includes(existing.lifecycle)) {
      throw new ConflictError("Only active or upcoming subscriptions can be cancelled.");
    }
    const subscription = await repository.cancel(
      organizationId, memberId, subscriptionId, actorUserId, db
    );
    await auditRepository.record({ organizationId, actorUserId,
      eventType: "subscription.cancelled",
      metadata: { memberId, subscriptionId, previousLifecycle: existing.lifecycle },
      requestId }, db);
    return mapSubscription(subscription);
  });
}

module.exports = { listForMember, getSubscription, assign, renew, cancel };

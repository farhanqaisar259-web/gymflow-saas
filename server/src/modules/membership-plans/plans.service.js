const { ConflictError, NotFoundError } = require("../../shared/errors");
const { withTransaction } = require("../../db/transaction");
const auditRepository = require("../audit/audit.repository");
const repository = require("./plans.repository");

function mapPlan(row) {
  return {
    id: row.id,
    name: row.name,
    description: row.description,
    priceAmount: row.price_amount,
    currencyCode: row.currency_code.trim(),
    durationDays: row.duration_days,
    status: row.status,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function mapListPlan(row) {
  return {
    id: row.id,
    name: row.name,
    priceAmount: row.price_amount,
    currencyCode: row.currency_code.trim(),
    durationDays: row.duration_days,
    status: row.status,
  };
}

function translateNameConflict(error) {
  if (error.code === "ER_DUP_ENTRY") {
    throw new ConflictError("A plan with this name already exists in the organization.");
  }
  throw error;
}

async function listPlans({ organizationId, query }) {
  const result = await repository.list({ organizationId, ...query });
  return { items: result.items.map(mapListPlan), total: result.total };
}

async function getPlan({ organizationId, planId }) {
  const plan = await repository.findById(organizationId, planId);
  if (!plan) throw new NotFoundError("Plan not found.");
  return mapPlan(plan);
}

async function createPlan({ organizationId, actorUserId, data, requestId }) {
  try {
    return await withTransaction(async (db) => {
      const plan = await repository.create(organizationId, actorUserId, data, db);
      await auditRepository.record({ organizationId, actorUserId,
        eventType: "membership_plan.created", metadata: { planId: plan.id }, requestId }, db);
      return mapPlan(plan);
    });
  } catch (error) { translateNameConflict(error); }
}

async function updatePlan({ organizationId, planId, actorUserId, data, requestId }) {
  try {
    return await withTransaction(async (db) => {
      const existing = await repository.findById(organizationId, planId, db, true);
      if (!existing) throw new NotFoundError("Plan not found.");
      const plan = await repository.update(organizationId, planId, actorUserId, data, db);
      await auditRepository.record({ organizationId, actorUserId,
        eventType: "membership_plan.updated", metadata: { planId }, requestId }, db);
      return mapPlan(plan);
    });
  } catch (error) { translateNameConflict(error); }
}

async function changeStatus({ organizationId, planId, actorUserId, status, requestId }) {
  return withTransaction(async (db) => {
    const existing = await repository.findById(organizationId, planId, db, true);
    if (!existing) throw new NotFoundError("Plan not found.");
    if (existing.status === status) return mapPlan(existing);
    const plan = await repository.updateStatus(organizationId, planId, actorUserId, status, db);
    await auditRepository.record({ organizationId, actorUserId,
      eventType: "membership_plan.status_changed",
      metadata: { planId, previousStatus: existing.status, status }, requestId }, db);
    return mapPlan(plan);
  });
}

module.exports = { listPlans, getPlan, createPlan, updatePlan, changeStatus };

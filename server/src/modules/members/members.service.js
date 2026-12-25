const { ConflictError, NotFoundError } = require("../../shared/errors");
const { withTransaction } = require("../../db/transaction");
const auditRepository = require("../audit/audit.repository");
const repository = require("./members.repository");
const subscriptionsRepository = require("../subscriptions/subscriptions.repository");
const { SAAS_PLANS } = require("../saas/saas.plans");

function mapMember(row) {
  return {
    id: row.id,
    memberNumber: row.member_number,
    firstName: row.first_name,
    lastName: row.last_name,
    fullName: `${row.first_name} ${row.last_name}`,
    email: row.email,
    phone: row.phone,
    dateOfBirth: row.date_of_birth,
    emergencyContactName: row.emergency_contact_name,
    emergencyContactPhone: row.emergency_contact_phone,
    notes: row.notes,
    status: row.status,
    joinedOn: row.joined_on,
    archivedAt: row.archived_at,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    createdByName: row.created_by_name,
    updatedByName: row.updated_by_name,
  };
}

function mapListMember(row) {
  return {
    id: row.id,
    memberNumber: row.member_number,
    fullName: `${row.first_name} ${row.last_name}`,
    email: row.email,
    phone: row.phone,
    status: row.status,
    joinedOn: row.joined_on,
  };
}

async function listMembers({ organizationId, query }) {
  const result = await repository.list({ organizationId, ...query });
  return { items: result.items.map(mapListMember), total: result.total };
}

async function getMember({ organizationId, memberId }) {
  const member = await repository.findById(organizationId, memberId);
  if (!member) throw new NotFoundError("Member not found.");
  return mapMember(member);
}

async function createMember({ organizationId, actorUserId, data, requestId }) {
  const peopleRepository = require("../people/people.repository");
  return withTransaction(async (db) => {
    const billingRows = await db.query(`SELECT plan_id, status, trial_ends_at FROM organization_saas_billing
      WHERE organization_id=? FOR UPDATE`, [organizationId]);
    const account = billingRows.rows[0];
    const plan = account && SAAS_PLANS[account.plan_id];
    if (!plan || !["trial", "active"].includes(account.status) ||
        (account.status === "trial" && new Date(account.trial_ends_at).getTime() <= Date.now())) {
      throw new ConflictError("An active GymFlow trial or subscription is required to add members.");
    }
    if (plan.maxMembers !== null) {
      const members = await db.query(`SELECT id FROM gym_members
        WHERE organization_id=? AND status <> 'archived' FOR UPDATE`, [organizationId]);
      if (members.rowCount >= plan.maxMembers) {
        throw new ConflictError(`${plan.name} allows up to ${plan.maxMembers} active members. Upgrade the organization plan to add more.`);
      }
    }
    let personId = data.personId || null;
    if (personId) {
      const person = await peopleRepository.findById(organizationId, personId, db, true);
      if (!person) throw new NotFoundError("Person not found.");
    } else {
      const existingPerson = await peopleRepository.findPersonByEmailOrPhone(
        organizationId, { email: data.email, phone: data.phone }, db
      );
      if (existingPerson) {
        personId = existingPerson.id;
      } else {
        const createdPerson = await peopleRepository.createPerson(organizationId, {
          firstName: data.firstName,
          lastName: data.lastName,
          email: data.email,
          phone: data.phone,
          dateOfBirth: data.dateOfBirth,
          notes: data.notes,
        }, db);
        personId = createdPerson.id;
      }
    }

    const created = await repository.create(organizationId, actorUserId, { ...data, personId }, db);
    await auditRepository.record({
      organizationId,
      actorUserId,
      eventType: "member.created",
      metadata: {
        memberId: created.id,
        memberNumber: created.member_number,
        status: created.status,
        personId,
      },
      requestId,
    }, db);
    return mapMember(created);
  });
}

async function updateMember({ organizationId, memberId, actorUserId, data, requestId }) {
  return withTransaction(async (db) => {
    const existing = await repository.findById(organizationId, memberId, db, true);
    if (!existing) throw new NotFoundError("Member not found.");
    if (existing.status === "archived") {
      throw new ConflictError("Archived members cannot be modified.");
    }
    const updated = await repository.update(organizationId, memberId, actorUserId, data, db);
    await auditRepository.record({
      organizationId,
      actorUserId,
      eventType: "member.updated",
      metadata: { memberId, memberNumber: existing.member_number },
      requestId,
    }, db);
    return mapMember(updated);
  });
}

async function changeStatus({ organizationId, memberId, actorUserId, status, requestId }) {
  return withTransaction(async (db) => {
    const existing = await repository.findById(organizationId, memberId, db, true);
    if (!existing) throw new NotFoundError("Member not found.");
    if (existing.status === "archived") {
      throw new ConflictError("Archived members cannot change status.");
    }
    if (existing.status === status) return mapMember(existing);
    const updated = await repository.updateStatus(
      organizationId, memberId, actorUserId, status, db
    );
    await auditRepository.record({
      organizationId,
      actorUserId,
      eventType: "member.status_changed",
      metadata: {
        memberId,
        memberNumber: existing.member_number,
        previousStatus: existing.status,
        status,
      },
      requestId,
    }, db);
    return mapMember(updated);
  });
}

async function archiveMember({ organizationId, memberId, actorUserId, requestId }) {
  return withTransaction(async (db) => {
    const existing = await repository.findById(organizationId, memberId, db, true);
    if (!existing) throw new NotFoundError("Member not found.");
    if (existing.status === "archived") throw new ConflictError("Member is already archived.");
    if (await subscriptionsRepository.hasLiveForMember(organizationId, memberId, db)) {
      throw new ConflictError("Cancel the current or scheduled subscription before archiving this member.");
    }
    const archived = await repository.archive(organizationId, memberId, actorUserId, db);
    await auditRepository.record({
      organizationId,
      actorUserId,
      eventType: "member.archived",
      metadata: {
        memberId,
        memberNumber: existing.member_number,
        previousStatus: existing.status,
      },
      requestId,
    }, db);
    return mapMember(archived);
  });
}

module.exports = { listMembers, getMember, createMember, updateMember, changeStatus, archiveMember };

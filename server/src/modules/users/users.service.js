const { withTransaction } = require("../../db/transaction");
const { ConflictError, NotFoundError } = require("../../shared/errors");
const auditRepository = require("../audit/audit.repository");
const authRepository = require("../auth/auth.repository");
const { hashPassword } = require("../auth/password");
const repository = require("./users.repository");
const { assertDelegation } = require("../auth/delegation");

function map(row) {
  return { id: row.id, userId: row.user_id, email: row.email,
    displayName: row.display_name, fatherName: row.father_name, phone: row.phone, status: row.status,
    roleIds: row.role_ids, roles: row.roles, roleNames: row.role_names,
    lastLoginAt: row.last_login_at, createdAt: row.created_at };
}

async function listUsers({ organizationId, query }) {
  const result = await repository.list({ organizationId, ...query });
  return { items: result.items.map(map), total: result.total };
}

const listRoles = (organizationId) => repository.listRoles(organizationId);

async function getUser({ organizationId, membershipId }) {
  const user = await repository.findMembership(organizationId, membershipId);
  if (!user) throw new NotFoundError("User not found.");
  return map({ ...user, role_ids: user.role_records.map((role) => role.id),
    role_names: user.role_records.map((role) => role.name), last_login_at: user.last_login_at,
    created_at: user.created_at });
}

async function createUser({ organizationId, actorUserId, data, requestId }) {
  const passwordHash = await hashPassword(data.password);
  return withTransaction(async (db) => {
    await repository.lockOrganization(organizationId, db);
    const role = await repository.findRole(organizationId, data.roleId, db);
    if (!role) {
      throw new NotFoundError("Role not found in this organization.");
    }
    await assertDelegation({ organizationId, actorUserId, roleIds: [role.id] }, db);
    if (await repository.findUserByEmail(data.email, db)) {
      throw new ConflictError("An account with this email already exists.");
    }
    let created;
    try {
      created = await repository.createUser({ organizationId, ...data, passwordHash }, db);
    } catch (error) {
      if (error?.code === "ER_DUP_ENTRY") throw new ConflictError("An account with this email already exists.");
      throw error;
    }
    await auditRepository.record({ organizationId, actorUserId,
      targetUserId: created.user_id, eventType: "user.created",
      metadata: { membershipId: created.id, roleId: data.roleId }, requestId }, db);
    return map({ ...created, role_ids: [data.roleId], roles: [role.key],
      role_names: [role.name], last_login_at: null, created_at: new Date() });
  });
}

async function updateUser({ organizationId, actorUserId, membershipId, data, requestId }) {
  return withTransaction(async (db) => {
    await repository.lockOrganization(organizationId, db);
    const member = await repository.findMembership(organizationId, membershipId, db, true);
    if (!member) throw new NotFoundError("User not found.");
    await assertDelegation({ organizationId, actorUserId, roleIds: member.role_records.map((role) => role.id) }, db);
    if (data.email !== member.email &&
        await repository.countMembershipsForUser(member.user_id, db) > 1) {
      throw new ConflictError(
        "This login belongs to multiple organizations, so its email cannot be changed here."
      );
    }
    const emailOwner = await repository.findUserByEmail(data.email, db);
    if (emailOwner && emailOwner.id !== member.user_id) {
      throw new ConflictError("An account with this email already exists.");
    }
    try {
      await repository.updateProfile(organizationId, membershipId, member.user_id, data, db);
    } catch (error) {
      if (error?.code === "ER_DUP_ENTRY") throw new ConflictError("An account with this email already exists.");
      throw error;
    }
    await auditRepository.record({ organizationId, actorUserId, targetUserId: member.user_id,
      eventType: "user.updated", metadata: { membershipId }, requestId }, db);
  });
}

async function updateStatus({ organizationId, actorUserId, membershipId, status, requestId }) {
  return withTransaction(async (db) => {
    await repository.lockOrganization(organizationId, db);
    const member = await repository.findMembership(organizationId, membershipId, db, true);
    if (!member) throw new NotFoundError("User not found.");
    if (member.status === status) return;
    await assertDelegation({ organizationId, actorUserId, roleIds: member.role_records.map((role) => role.id) }, db);
    if (status === "suspended" && member.roles.includes("admin") &&
        await repository.countActiveAdmins(organizationId, db) <= 1) {
      throw new ConflictError("The final active administrator cannot be deactivated.");
    }
    await repository.updateStatus(organizationId, membershipId, status, db);
    if (status === "suspended") await authRepository.revokeAllSessions(member.user_id, db);
    await auditRepository.record({ organizationId, actorUserId, targetUserId: member.user_id,
      eventType: status === "active" ? "user.activated" : "user.deactivated",
      metadata: { membershipId }, requestId }, db);
  });
}

async function updateRole({ organizationId, actorUserId, membershipId, roleId, requestId }) {
  return withTransaction(async (db) => {
    await repository.lockOrganization(organizationId, db);
    const member = await repository.findMembership(organizationId, membershipId, db, true);
    if (!member) throw new NotFoundError("User not found.");
    const role = await repository.findRole(organizationId, roleId, db);
    if (!role) throw new NotFoundError("Role not found in this organization.");
    await assertDelegation({ organizationId, actorUserId,
      roleIds: [...member.role_records.map((item) => item.id), role.id] }, db);
    if (member.status === "active" && member.roles.includes("admin") && role.key !== "admin" &&
        await repository.countActiveAdmins(organizationId, db) <= 1) {
      throw new ConflictError("The final active administrator must retain the administrator role.");
    }
    await repository.setRole(organizationId, membershipId, roleId, db);
    await auditRepository.record({ organizationId, actorUserId, targetUserId: member.user_id,
      eventType: "user.role_changed", metadata: { membershipId,
        previousRoleIds: member.role_records.map((item) => item.id), roleId }, requestId }, db);
  });
}

async function resetPassword({ organizationId, actorUserId, membershipId, password, requestId }) {
  return withTransaction(async (db) => {
    await repository.lockOrganization(organizationId, db);
    const member = await repository.findMembership(organizationId, membershipId, db, true);
    if (!member) throw new NotFoundError("User not found.");
    // Credentials belong to the global account, not to its organization membership.
    // Shared users must use the current-password authenticated self-service path.
    if (await repository.countMembershipsForUser(member.user_id, db) > 1) {
      throw new ConflictError("This login belongs to multiple organizations. The account holder must change their password from My profile.");
    }
    await assertDelegation({ organizationId, actorUserId, roleIds: member.role_records.map((role) => role.id) }, db);
    const passwordHash = await hashPassword(password);
    await authRepository.updatePassword(member.user_id, passwordHash, db);
    await authRepository.revokeAllSessions(member.user_id, db);
    await auditRepository.record({ organizationId, actorUserId, targetUserId: member.user_id,
      eventType: "user.password_changed", metadata: { membershipId }, requestId }, db);
  });
}

module.exports = { listUsers, listRoles, getUser, createUser, updateUser, updateStatus,
  updateRole, resetPassword };

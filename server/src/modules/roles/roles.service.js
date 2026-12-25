const { randomUUID } = require("node:crypto");
const { withTransaction } = require("../../db/transaction");
const { ConflictError, NotFoundError, ValidationError } = require("../../shared/errors");
const audit = require("../audit/audit.repository");
const repository = require("./roles.repository");
const { assertDelegation } = require("../auth/delegation");
const usersRepository = require("../users/users.repository");

const keyFromName = (name) => name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, "");
const duplicate = (error) => error?.code === "ER_DUP_ENTRY";

const list = (organizationId) => repository.list(organizationId);
const catalog = () => repository.permissionCatalog();

async function create({ organizationId, actorUserId, data, requestId }) {
  return withTransaction(async (db) => {
    try {
      const role = await repository.create(organizationId,
        { ...data, key: `${keyFromName(data.name)}-${randomUUID().slice(0, 8)}` }, db);
      await audit.record({ organizationId, actorUserId, eventType: "role.created",
        metadata: { roleId: role.id, name: role.name }, requestId }, db);
      return role;
    } catch (error) {
      if (duplicate(error)) throw new ConflictError("A role with this name already exists.");
      throw error;
    }
  });
}

async function update({ organizationId, actorUserId, roleId, data, requestId }) {
  return withTransaction(async (db) => {
    const role = await repository.find(organizationId, roleId, db, true);
    if (!role) throw new NotFoundError("Role not found.");
    try { await repository.update(organizationId, roleId, data, db); }
    catch (error) {
      if (duplicate(error)) throw new ConflictError("A role with this name already exists.");
      throw error;
    }
    await audit.record({ organizationId, actorUserId, eventType: "role.updated",
      metadata: { roleId, name: data.name }, requestId }, db);
  });
}

async function remove({ organizationId, actorUserId, roleId, requestId }) {
  return withTransaction(async (db) => {
    const role = await repository.find(organizationId, roleId, db, true);
    if (!role) throw new NotFoundError("Role not found.");
    if (role.is_system) throw new ConflictError("System roles cannot be deleted.");
    if (await repository.countAssignments(roleId, db)) {
      throw new ConflictError("Reassign users before deleting this role.");
    }
    await repository.remove(organizationId, roleId, db);
    await audit.record({ organizationId, actorUserId, eventType: "role.deleted",
      metadata: { roleId, name: role.name }, requestId }, db);
  });
}

async function permissions({ organizationId, roleId }) {
  const role = await repository.find(organizationId, roleId);
  if (!role) throw new NotFoundError("Role not found.");
  const roles = await repository.list(organizationId);
  return { role, permissions: roles.find((item) => item.id === roleId)?.permissions || [],
    catalog: await repository.permissionCatalog() };
}

async function updatePermissions({ organizationId, actorUserId, roleId, keys, requestId }) {
  return withTransaction(async (db) => {
    await usersRepository.lockOrganization(organizationId, db);
    const role = await repository.find(organizationId, roleId, db, true);
    if (!role) throw new NotFoundError("Role not found.");
    if (role.is_system) throw new ConflictError("System administrator permissions cannot be reduced.");
    const catalogKeys = new Set((await repository.permissionCatalog(db)).map((item) => item.key));
    if (keys.some((key) => !catalogKeys.has(key))) {
      throw new ValidationError({ permissions: ["One or more permissions are not in the server catalog."] });
    }
    await assertDelegation({ organizationId, actorUserId, roleIds: [roleId], permissions: keys }, db);
    if (!(await repository.replacePermissions(roleId, keys, db))) {
      throw new ValidationError({ permissions: ["One or more permissions are not in the server catalog."] });
    }
    await audit.record({ organizationId, actorUserId, eventType: "role.permissions_updated",
      metadata: { roleId, permissions: keys }, requestId }, db);
  });
}

module.exports = { list, catalog, create, update, remove, permissions, updatePermissions };

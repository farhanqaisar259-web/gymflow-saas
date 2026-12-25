const { ConflictError, NotFoundError } = require("../../shared/errors");
const { withTransaction } = require("../../db/transaction");
const audit = require("../audit/audit.repository");
const repository = require("./departments.repository");

function mapDepartment(row) {
  return { id: row.id, code: row.code, name: row.name, description: row.description,
    status: row.status, createdAt: row.created_at, updatedAt: row.updated_at };
}

function translateConflict(error) {
  if (error?.code !== "ER_DUP_ENTRY") throw error;
  const detail = `${error.message || ""} ${error.sqlMessage || ""}`;
  if (detail.includes("hr_departments_org_code_uq")) {
    throw new ConflictError("A department with this code already exists in the organization.");
  }
  if (detail.includes("hr_departments_org_name_uq")) {
    throw new ConflictError("A department with this name already exists in the organization.");
  }
  throw new ConflictError("A department with this code or name already exists in the organization.");
}

async function listDepartments({ organizationId, query }) {
  const result = await repository.list({ organizationId, ...query });
  return { items: result.items.map(mapDepartment), total: result.total };
}

async function getDepartment({ organizationId, departmentId }) {
  const department = await repository.findById(organizationId, departmentId);
  if (!department) throw new NotFoundError("Department not found.");
  return mapDepartment(department);
}

async function createDepartment({ organizationId, actorUserId, data, requestId }) {
  try {
    return await withTransaction(async (db) => {
      const department = await repository.create(organizationId, actorUserId, data, db);
      await audit.record({ organizationId, actorUserId, eventType: "hr.department.created",
        metadata: { departmentId: department.id, code: department.code,
          name: department.name }, requestId }, db);
      return mapDepartment(department);
    });
  } catch (error) { translateConflict(error); }
}

async function updateDepartment({ organizationId, departmentId, actorUserId, data, requestId }) {
  try {
    return await withTransaction(async (db) => {
      const existing = await repository.findById(organizationId, departmentId, db, true);
      if (!existing) throw new NotFoundError("Department not found.");
      const department = await repository.update(
        organizationId, departmentId, actorUserId, data, db
      );
      await audit.record({ organizationId, actorUserId, eventType: "hr.department.updated",
        metadata: { departmentId, previousCode: existing.code, code: department.code,
          previousName: existing.name, name: department.name }, requestId }, db);
      return mapDepartment(department);
    });
  } catch (error) { translateConflict(error); }
}

async function changeStatus({ organizationId, departmentId, actorUserId, status, requestId }) {
  return withTransaction(async (db) => {
    const existing = await repository.findById(organizationId, departmentId, db, true);
    if (!existing) throw new NotFoundError("Department not found.");
    if (existing.status === status) return mapDepartment(existing);
    const department = await repository.updateStatus(
      organizationId, departmentId, actorUserId, status, db
    );
    await audit.record({ organizationId, actorUserId,
      eventType: "hr.department.status_changed",
      metadata: { departmentId, previousStatus: existing.status, status }, requestId }, db);
    return mapDepartment(department);
  });
}

module.exports = { listDepartments, getDepartment, createDepartment,
  updateDepartment, changeStatus };

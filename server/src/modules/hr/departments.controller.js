const { sendData } = require("../../shared/responses");
const service = require("./departments.service");

async function list(req, res) {
  const query = req.validated.query;
  const result = await service.listDepartments({ organizationId: req.organization.id, query });
  return sendData(res, result.items, 200,
    { page: query.page, pageSize: query.pageSize, total: result.total });
}

async function show(req, res) {
  return sendData(res, await service.getDepartment({ organizationId: req.organization.id,
    departmentId: req.validated.params.departmentId }));
}

async function create(req, res) {
  return sendData(res, await service.createDepartment({ organizationId: req.organization.id,
    actorUserId: req.user.id, data: req.validated.body,
    requestId: res.locals.requestId }), 201);
}

async function update(req, res) {
  return sendData(res, await service.updateDepartment({ organizationId: req.organization.id,
    departmentId: req.validated.params.departmentId, actorUserId: req.user.id,
    data: req.validated.body, requestId: res.locals.requestId }));
}

async function updateStatus(req, res) {
  return sendData(res, await service.changeStatus({ organizationId: req.organization.id,
    departmentId: req.validated.params.departmentId, actorUserId: req.user.id,
    status: req.validated.body.status, requestId: res.locals.requestId }));
}

module.exports = { list, show, create, update, updateStatus };

const { sendData } = require("../../shared/responses");
const service = require("./users.service");

async function list(req, res) {
  const result = await service.listUsers({ organizationId: req.organization.id,
    query: req.validated.query });
  return sendData(res, result.items, 200, { page: req.validated.query.page,
    pageSize: req.validated.query.pageSize, total: result.total });
}

async function roles(req, res) {
  return sendData(res, await service.listRoles(req.organization.id));
}

async function show(req, res) {
  return sendData(res, await service.getUser({ organizationId: req.organization.id,
    membershipId: req.validated.params.membershipId }));
}

async function create(req, res) {
  return sendData(res, await service.createUser({ organizationId: req.organization.id,
    actorUserId: req.user.id, data: req.validated.body,
    requestId: res.locals.requestId }), 201);
}

async function update(req, res) {
  await service.updateUser({ organizationId: req.organization.id, actorUserId: req.user.id,
    membershipId: req.validated.params.membershipId, data: req.validated.body,
    requestId: res.locals.requestId });
  return res.status(204).send();
}

async function updateStatus(req, res) {
  await service.updateStatus({ organizationId: req.organization.id, actorUserId: req.user.id,
    membershipId: req.validated.params.membershipId, status: req.validated.body.status,
    requestId: res.locals.requestId });
  return res.status(204).send();
}

async function updateRole(req, res) {
  await service.updateRole({ organizationId: req.organization.id, actorUserId: req.user.id,
    membershipId: req.validated.params.membershipId, roleId: req.validated.body.roleId,
    requestId: res.locals.requestId });
  return res.status(204).send();
}

async function resetPassword(req, res) {
  await service.resetPassword({ organizationId: req.organization.id, actorUserId: req.user.id,
    membershipId: req.validated.params.membershipId, password: req.validated.body.password,
    requestId: res.locals.requestId });
  return res.status(204).send();
}

module.exports = { list, roles, show, create, update, updateStatus, updateRole, resetPassword };

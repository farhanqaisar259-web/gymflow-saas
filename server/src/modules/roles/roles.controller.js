const { sendData } = require("../../shared/responses");
const service = require("./roles.service");

const list = async (req, res) => sendData(res, await service.list(req.organization.id));
const catalog = async (_req, res) => sendData(res, await service.catalog());
const permissions = async (req, res) => sendData(res, await service.permissions({
  organizationId: req.organization.id, roleId: req.validated.params.roleId }));

async function create(req, res) {
  return sendData(res, await service.create({ organizationId: req.organization.id,
    actorUserId: req.user.id, data: req.validated.body,
    requestId: res.locals.requestId }), 201);
}

async function update(req, res) {
  await service.update({ organizationId: req.organization.id, actorUserId: req.user.id,
    roleId: req.validated.params.roleId, data: req.validated.body,
    requestId: res.locals.requestId });
  return res.status(204).send();
}

async function remove(req, res) {
  await service.remove({ organizationId: req.organization.id, actorUserId: req.user.id,
    roleId: req.validated.params.roleId, requestId: res.locals.requestId });
  return res.status(204).send();
}

async function updatePermissions(req, res) {
  await service.updatePermissions({ organizationId: req.organization.id,
    actorUserId: req.user.id, roleId: req.validated.params.roleId,
    keys: req.validated.body.permissions, requestId: res.locals.requestId });
  return res.status(204).send();
}

module.exports = { list, catalog, permissions, create, update, remove, updatePermissions };

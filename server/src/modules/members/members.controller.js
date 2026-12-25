const { sendData } = require("../../shared/responses");
const service = require("./members.service");

async function list(req, res) {
  const query = req.validated.query;
  const result = await service.listMembers({ organizationId: req.organization.id, query });
  return sendData(res, result.items, 200, {
    page: query.page,
    pageSize: query.pageSize,
    total: result.total,
  });
}

async function show(req, res) {
  return sendData(res, await service.getMember({
    organizationId: req.organization.id,
    memberId: req.validated.params.memberId,
  }));
}

async function create(req, res) {
  return sendData(res, await service.createMember({
    organizationId: req.organization.id,
    actorUserId: req.user.id,
    data: req.validated.body,
    requestId: res.locals.requestId,
  }), 201);
}

async function update(req, res) {
  return sendData(res, await service.updateMember({
    organizationId: req.organization.id,
    memberId: req.validated.params.memberId,
    actorUserId: req.user.id,
    data: req.validated.body,
    requestId: res.locals.requestId,
  }));
}

async function updateStatus(req, res) {
  return sendData(res, await service.changeStatus({
    organizationId: req.organization.id,
    memberId: req.validated.params.memberId,
    actorUserId: req.user.id,
    status: req.validated.body.status,
    requestId: res.locals.requestId,
  }));
}

async function archive(req, res) {
  return sendData(res, await service.archiveMember({
    organizationId: req.organization.id,
    memberId: req.validated.params.memberId,
    actorUserId: req.user.id,
    requestId: res.locals.requestId,
  }));
}

module.exports = { list, show, create, update, updateStatus, archive };

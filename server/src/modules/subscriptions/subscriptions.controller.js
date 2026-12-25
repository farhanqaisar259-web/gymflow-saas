const { sendData } = require("../../shared/responses");
const service = require("./subscriptions.service");

async function list(req, res) {
  const { memberId } = req.validated.params;
  const { page, pageSize } = req.validated.query;
  const result = await service.listForMember({ organizationId: req.organization.id,
    memberId, page, pageSize });
  return sendData(res, {
    current: result.current,
    upcoming: result.upcoming,
    renewableSource: result.renewableSource,
    history: result.history,
  }, 200, { page, pageSize, total: result.total });
}

async function show(req, res) {
  return sendData(res, await service.getSubscription({ organizationId: req.organization.id,
    ...req.validated.params }));
}

async function assign(req, res) {
  return sendData(res, await service.assign({ organizationId: req.organization.id,
    memberId: req.validated.params.memberId, actorUserId: req.user.id,
    ...req.validated.body, requestId: res.locals.requestId }), 201);
}

async function renew(req, res) {
  return sendData(res, await service.renew({ organizationId: req.organization.id,
    ...req.validated.params, actorUserId: req.user.id,
    planId: req.validated.body.planId, requestId: res.locals.requestId }), 201);
}

async function cancel(req, res) {
  return sendData(res, await service.cancel({ organizationId: req.organization.id,
    ...req.validated.params, actorUserId: req.user.id, requestId: res.locals.requestId }));
}

module.exports = { list, show, assign, renew, cancel };

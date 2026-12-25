const { sendData } = require("../../shared/responses");
const service = require("./admissions.service");

const list = async (req, res) => sendData(res, await service.list({
  organizationId: req.organization.id, filters: req.validated.query,
}));
const show = async (req, res) => sendData(res, await service.get({
  organizationId: req.organization.id, admissionId: req.validated.params.admissionId,
}));
const create = async (req, res) => sendData(res, await service.create({
  organizationId: req.organization.id, actorUserId: req.user.id, data: req.validated.body,
  idempotencyKey: req.validated.idempotencyKey, requestId: res.locals.requestId,
}), 201);
const cancel = async (req, res) => sendData(res, await service.cancel({
  organizationId: req.organization.id, actorUserId: req.user.id,
  admissionId: req.validated.params.admissionId, reason: req.validated.body.reason,
  transactionDate: new Date().toISOString().slice(0, 10),
  idempotencyKey: req.validated.idempotencyKey, requestId: res.locals.requestId,
}));

module.exports = { list, show, create, cancel };

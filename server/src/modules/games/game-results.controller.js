const { sendData } = require("../../shared/responses");
const service = require("./game-results.service");

async function create(req, res) {
  const result = await service.submitResult({
    organizationId: req.organization.id,
    userId: req.user.id,
    result: req.validated.body,
    requestId: res.locals.requestId,
  });
  return sendData(res, result, 201);
}

async function leaderboard(req, res) {
  const query = req.validated.query;
  const result = await service.getLeaderboard({ organizationId: req.organization.id, query });
  return sendData(res, result.items, 200, {
    page: query.page,
    pageSize: query.pageSize,
    total: result.total,
  });
}

module.exports = { create, leaderboard };

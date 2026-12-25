const { sendData } = require("../../shared/responses");
const service = require("./dashboard.service");

async function show(req, res) {
  const dashboard = await service.getDashboard({
    organization: req.organization,
    permissions: req.permissions,
  });
  return sendData(res, dashboard);
}

module.exports = { show };

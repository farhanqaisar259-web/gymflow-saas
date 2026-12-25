const { sendData } = require("../../shared/responses");
const service = require("./products.service");

async function list(req, res) {
  const query = req.validated.query;
  const result = await service.listProducts(req.organization.id, query);
  return sendData(res, result.items, 200, {
    page: query.page,
    pageSize: query.pageSize,
    total: result.total,
  });
}

async function create(req, res) {
  return sendData(res, await service.createProduct({
    organizationId: req.organization.id,
    actorUserId: req.user.id,
    product: req.validated.body,
    requestId: res.locals.requestId,
  }), 201);
}

async function update(req, res) {
  return sendData(
    res,
    await service.updateProduct({
      organizationId: req.organization.id,
      actorUserId: req.user.id,
      id: req.validated.params.id,
      product: req.validated.body,
      requestId: res.locals.requestId,
    })
  );
}

async function remove(req, res) {
  return sendData(res, await service.deleteProduct({
    organizationId: req.organization.id,
    actorUserId: req.user.id,
    id: req.validated.params.id,
    requestId: res.locals.requestId,
  }));
}

module.exports = { list, create, update, remove };

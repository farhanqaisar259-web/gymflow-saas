const { NotFoundError } = require("../../shared/errors");
const { withTransaction } = require("../../db/transaction");
const auditRepository = require("../audit/audit.repository");
const repository = require("./products.repository");

async function listProducts(organizationId, query) {
  return repository.list({ organizationId, ...query });
}

async function createProduct({ organizationId, actorUserId, product, requestId }) {
  return withTransaction(async (db) => {
    const created = await repository.create(organizationId, product, db);
    await auditRepository.record({ organizationId, actorUserId,
      eventType: "product.created", metadata: { productId: created.id }, requestId }, db);
    return created;
  });
}

async function updateProduct({ organizationId, actorUserId, id, product, requestId }) {
  return withTransaction(async (db) => {
    const updated = await repository.update(organizationId, id, product, db);
    if (!updated) throw new NotFoundError("Product not found.");
    await auditRepository.record({ organizationId, actorUserId,
      eventType: "product.updated", metadata: { productId: id }, requestId }, db);
    return updated;
  });
}

async function deleteProduct({ organizationId, actorUserId, id, requestId }) {
  return withTransaction(async (db) => {
    const deleted = await repository.remove(organizationId, id, db);
    if (!deleted) throw new NotFoundError("Product not found.");
    await auditRepository.record({ organizationId, actorUserId,
      eventType: "product.deleted", metadata: { productId: id }, requestId }, db);
    return deleted;
  });
}

module.exports = { listProducts, createProduct, updateProduct, deleteProduct };

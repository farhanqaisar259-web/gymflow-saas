const { ValidationError } = require("../../shared/errors");
const { positiveInteger } = require("../../shared/validation");

const allowedSorts = new Set(["id", "name", "price", "created_at"]);

function productId(value) {
  const id = positiveInteger(value, 2147483647);
  if (!id) {
    throw new ValidationError({ id: ["Product ID must be a positive integer."] });
  }
  return id;
}

function productBody(body) {
  const fields = {};
  const name = typeof body?.name === "string" ? body.name.trim() : "";
  const description = typeof body?.description === "string" ? body.description.trim() : "";
  const priceText = typeof body?.price === "number" || typeof body?.price === "string"
    ? String(body.price).trim()
    : "";
  const price = /^(0|[1-9]\d{0,7})(\.\d{1,2})?$/.test(priceText)
    ? Number(priceText)
    : Number.NaN;

  if (!name) fields.name = ["Product name is required."];
  else if (name.length > 255) fields.name = ["Product name must be 255 characters or fewer."];
  if (description.length > 5000) {
    fields.description = ["Description must be 5,000 characters or fewer."];
  }
  if (!Number.isFinite(price) || price < 0 || price > 99999999.99) {
    fields.price = ["Price must be between 0 and 99,999,999.99."];
  }
  if (Object.keys(fields).length) throw new ValidationError(fields);
  const itemType = body.itemType === "service" ? "service" : "product";
  const sku = typeof body.sku === "string" && body.sku.trim() ? body.sku.trim().toUpperCase() : null;
  const category = typeof body.category === "string" && body.category.trim() ? body.category.trim() : null;
  const unit = typeof body.unit === "string" && body.unit.trim() ? body.unit.trim() : "each";
  const barcode = typeof body.barcode === "string" && body.barcode.trim() ? body.barcode.trim() : null;
  const purchaseCost = Number(body.purchaseCost ?? 0), reorderLevel = Number(body.reorderLevel ?? 0);
  if (sku && sku.length > 80) fields.sku = ["SKU must be 80 characters or fewer."];
  if (category && category.length > 120) fields.category = ["Category must be 120 characters or fewer."];
  if (unit.length > 30) fields.unit = ["Unit must be 30 characters or fewer."];
  if (barcode && barcode.length > 100) fields.barcode = ["Barcode must be 100 characters or fewer."];
  if (!Number.isFinite(purchaseCost) || purchaseCost < 0) fields.purchaseCost = ["Purchase cost cannot be negative."];
  if (!Number.isFinite(reorderLevel) || reorderLevel < 0) fields.reorderLevel = ["Reorder level cannot be negative."];
  if (Object.keys(fields).length) throw new ValidationError(fields);
  return { name, description: description || null, price: price.toFixed(2), sku, category, itemType, unit,
    barcode, purchaseCost: purchaseCost.toFixed(2), reorderLevel: reorderLevel.toFixed(3) };
}

function validateList(req) {
  const fields = {};
  const page = positiveInteger(req.query.page ?? 1, 1000000);
  const pageSize = positiveInteger(req.query.pageSize ?? 10, 100);
  const search = typeof req.query.search === "string" ? req.query.search.trim() : "";
  const sort = req.query.sort || "id";
  const order = String(req.query.order || "asc").toLowerCase();

  if (!page) fields.page = ["Page must be between 1 and 1,000,000."];
  if (!pageSize) {
    fields.pageSize = ["Page size must be between 1 and 100."];
  }
  if (search.length > 100) fields.search = ["Search must be 100 characters or fewer."];
  if (!allowedSorts.has(sort)) fields.sort = ["Unsupported sort field."];
  if (!["asc", "desc"].includes(order)) fields.order = ["Order must be asc or desc."];
  if (Object.keys(fields).length) throw new ValidationError(fields);

  return { query: { page, pageSize, search, sort, order } };
}

function validateCreate(req) {
  return { body: productBody(req.body) };
}

function validateUpdate(req) {
  return { params: { id: productId(req.params.id) }, body: productBody(req.body) };
}

function validateDelete(req) {
  return { params: { id: productId(req.params.id) } };
}

module.exports = { validateList, validateCreate, validateUpdate, validateDelete };

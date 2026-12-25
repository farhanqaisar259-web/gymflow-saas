const test = require("node:test");
const assert = require("node:assert/strict");
const { ValidationError } = require("../src/shared/errors");
const {
  validateCreate,
  validateList,
} = require("../src/modules/products/products.validation");

test("product input is normalized", () => {
  assert.deepEqual(
    validateCreate({ body: { name: "  Gloves ", description: "", price: 12.5 } }),
    { body: { name: "Gloves", description: null, price: "12.50", sku: null,
      category: null, unit: "each", barcode: null, purchaseCost: "0.00", reorderLevel: "0.000" } }
  );
});

test("invalid product fields return field errors", () => {
  assert.throws(
    () => validateCreate({ body: { name: " ", price: -1 } }),
    (error) =>
      error instanceof ValidationError &&
      Boolean(error.fields.name) &&
      Boolean(error.fields.price)
  );
});

test("list validation caps page size and sort fields", () => {
  assert.throws(
    () => validateList({ query: { pageSize: "101", sort: "unsafe SQL" } }),
    ValidationError
  );
  assert.throws(() => validateList({ query: { page: "1e2" } }), ValidationError);
  assert.throws(() => validateList({ query: { page: "1000001" } }), ValidationError);
});

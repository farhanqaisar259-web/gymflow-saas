const test = require("node:test");
const assert = require("node:assert/strict");

const { parseCookies } = require("../src/shared/cookies");
const { headersForEnvironment } = require("../src/middleware/security-headers");
const usersValidation = require("../src/modules/users/users.validation");
const membersValidation = require("../src/modules/members/members.validation");
const productsValidation = require("../src/modules/products/products.validation");

test("malformed cookie values are ignored instead of throwing", () => {
  assert.deepEqual(parseCookies("gym_session=%E0%A4%A; safe=value"), { safe: "value" });
});

test("security headers deny embedding and add HSTS only in production", () => {
  const development = headersForEnvironment(false);
  const production = headersForEnvironment(true);
  assert.equal(development["Cache-Control"], "no-store");
  assert.match(development["Content-Security-Policy"], /frame-ancestors 'none'/);
  assert.equal(development["Strict-Transport-Security"], undefined);
  assert.match(production["Strict-Transport-Security"], /max-age=31536000/);
});

test("list pagination rejects alternate numeric syntax and excessive offsets", () => {
  for (const validateList of [
    usersValidation.validateList,
    membersValidation.validateList,
    productsValidation.validateList,
  ]) {
    assert.throws(() => validateList({ query: { page: "1e2" } }), { code: "VALIDATION_ERROR" });
    assert.throws(() => validateList({ query: { page: "1000001" } }), { code: "VALIDATION_ERROR" });
  }
});

test("member dates reject values MySQL cannot safely represent", () => {
  assert.throws(() => membersValidation.validateCreate({ body: {
    firstName: "Old", lastName: "Date", joinedOn: "0000-01-01",
  } }), { code: "VALIDATION_ERROR" });
});

test("product identifiers and prices require canonical bounded numbers", () => {
  assert.throws(() => productsValidation.validateDelete({ params: { id: "1e2" } }), {
    code: "VALIDATION_ERROR",
  });
  for (const price of [null, "", "1e2", "1.001"]) {
    assert.throws(() => productsValidation.validateCreate({ body: {
      name: "Unsafe price", price,
    } }), { code: "VALIDATION_ERROR" });
  }
});

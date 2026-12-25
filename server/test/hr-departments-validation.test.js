const test = require("node:test");
const assert = require("node:assert/strict");
const validation = require("../src/modules/hr/departments.validation");

test("HR department validation normalizes a valid department", () => {
  const result = validation.validateBody({ body: {
    code: " fitness_ops ", name: " Fitness Operations ", description: " Gym floor team ",
  } });
  assert.deepEqual(result.body, { code: "FITNESS_OPS", name: "Fitness Operations",
    description: "Gym floor team" });
});

test("HR department validation rejects missing or unsafe required fields", () => {
  assert.throws(() => validation.validateBody({ body: {
    code: "1 bad code", name: " ", description: "x".repeat(1001),
  } }), (error) => error.code === "VALIDATION_ERROR"
    && Boolean(error.fields.code) && Boolean(error.fields.name)
    && Boolean(error.fields.description));
});

test("HR department list validation bounds pagination, filters and sorting", () => {
  assert.deepEqual(validation.validateList({ query: {} }).query, {
    page: 1, pageSize: 20, search: "", status: "", sort: "name", order: "asc",
  });
  assert.throws(() => validation.validateList({ query: {
    page: "0", pageSize: "101", status: "deleted", sort: "salary", order: "sideways",
  } }), { code: "VALIDATION_ERROR" });
});

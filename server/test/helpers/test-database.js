const config = require("../../src/config/env");

function databaseTestsEnabled(environment = process.env, databaseName = config.database.database) {
  if (environment.RUN_DB_TESTS !== "true") return false;
  if (environment.NODE_ENV !== "test" || !/^gymflow_test_[a-z0-9_]+$/.test(databaseName) ||
      environment.TEST_DB_NAME !== databaseName) {
    throw new Error("Database tests require NODE_ENV=test and matching DB_NAME/TEST_DB_NAME named gymflow_test_*. Use npm run test:isolated.");
  }
  return true;
}

module.exports = { databaseTestsEnabled };

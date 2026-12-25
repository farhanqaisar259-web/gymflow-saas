const test = require("node:test");
const assert = require("node:assert/strict");

const pool = require("../src/db/pool");
const { createApp } = require("../src/app");

test("health check returns a safe 503 when MySQL is unavailable", async () => {
  const originalQuery = pool.query;
  pool.query = async () => {
    throw new Error("sensitive database connection detail");
  };
  const server = createApp().listen(0);
  await new Promise((resolve) => server.once("listening", resolve));

  try {
    const response = await fetch(`http://127.0.0.1:${server.address().port}/api/v1/health`);
    const payload = await response.json();
    assert.equal(response.status, 503);
    assert.equal(payload.error.code, "SERVICE_UNAVAILABLE");
    assert.equal(JSON.stringify(payload).includes("sensitive database"), false);
  } finally {
    pool.query = originalQuery;
    await new Promise((resolve) => server.close(resolve));
  }
});

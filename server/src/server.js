const config = require("./config/env");
const pool = require("./db/pool");
const { createApp } = require("./app");

const app = createApp();
const server = app.listen(config.port, () => {
  process.stdout.write(`Server running at http://localhost:${config.port}\n`);
});

async function shutdown(signal) {
  process.stdout.write(`${signal} received; shutting down.\n`);
  server.close(async () => {
    await pool.end();
    process.exit(0);
  });
  setTimeout(() => process.exit(1), 10000).unref();
}

process.on("SIGINT", () => shutdown("SIGINT"));
process.on("SIGTERM", () => shutdown("SIGTERM"));

module.exports = server;

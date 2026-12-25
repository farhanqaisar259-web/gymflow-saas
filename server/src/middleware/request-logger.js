const { safeRequestPath } = require("../shared/logging");

function requestLogger(req, res, next) {
  const startedAt = process.hrtime.bigint();
  res.on("finish", () => {
    const durationMs = Number(process.hrtime.bigint() - startedAt) / 1_000_000;
    const record = {
      level: res.statusCode >= 500 ? "error" : "info",
      event: "http_request",
      requestId: res.locals.requestId,
      method: req.method,
      path: safeRequestPath(req),
      status: res.statusCode,
      durationMs: Number(durationMs.toFixed(1)),
      userId: req.user?.id,
      organizationId: req.organization?.id,
    };
    process.stdout.write(`${JSON.stringify(record)}\n`);
  });
  next();
}

module.exports = requestLogger;

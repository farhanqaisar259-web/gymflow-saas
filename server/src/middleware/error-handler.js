const { AppError } = require("../shared/errors");
const { safeRequestPath } = require("../shared/logging");

function errorHandler(error, req, res, _next) {
  if (res.headersSent) return res.end();
  if (error?.type === "entity.parse.failed") {
    error = new AppError({ status: 400, code: "INVALID_JSON", message: "The request body must contain valid JSON." });
  } else if (error?.type === "entity.too.large") {
    error = new AppError({ status: 413, code: "PAYLOAD_TOO_LARGE", message: "The request body is too large." });
  }
  const databaseConflict = error?.code === "ER_DUP_ENTRY" ||
    error?.code === "ER_NO_REFERENCED_ROW_2" || error?.code === "ER_ROW_IS_REFERENCED_2";
  const schemaMismatch = error?.code === "ER_NO_SUCH_TABLE" || error?.code === "ER_BAD_FIELD_ERROR";
  const known = error instanceof AppError || databaseConflict || schemaMismatch;
  const status = schemaMismatch ? 503 : databaseConflict ? 409 : known ? error.status : 500;
  const code = schemaMismatch ? "DATABASE_MIGRATION_REQUIRED" : databaseConflict ? "CONFLICT" : known ? error.code : "INTERNAL_ERROR";
  const message = databaseConflict
    ? "The operation conflicts with an existing or related record."
    : schemaMismatch
      ? "This section requires a pending database migration. Ask an administrator to run the supported migration command."
    : known
      ? error.message
      : "An unexpected server error occurred.";

  if (!known || status >= 500) {
    const record = {
      level: "error",
      event: "request_error",
      requestId: res.locals.requestId,
      method: req.method,
      path: safeRequestPath(req),
      code,
      // Vendor/SQL/parser exceptions can contain credentials or submitted data.
      // Never log raw messages, bodies, queries or stacks, even in development.
      message: known ? message : "Unexpected server error",
    };
    process.stderr.write(`${JSON.stringify(record)}\n`);
  }

  return res.status(status).json({
    error: {
      code,
      message,
      ...(known && error.fields ? { fields: error.fields } : {}),
      requestId: res.locals.requestId,
    },
  });
}

module.exports = errorHandler;

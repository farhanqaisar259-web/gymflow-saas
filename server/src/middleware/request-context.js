const { randomUUID } = require("node:crypto");

function requestContext(req, res, next) {
  const supplied = req.get("x-request-id");
  const requestId = supplied && supplied.length <= 100 && /^[A-Za-z0-9._:-]+$/.test(supplied)
    ? supplied
    : randomUUID();
  res.locals.requestId = requestId;
  res.set("x-request-id", requestId);
  next();
}

module.exports = requestContext;

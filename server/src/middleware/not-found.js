const { NotFoundError } = require("../shared/errors");

function notFound(_req, _res, next) {
  next(new NotFoundError("API endpoint not found."));
}

module.exports = notFound;

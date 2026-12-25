const config = require("../config/env");
const { AuthorizationError } = require("../shared/errors");
const { parseCookies } = require("../shared/cookies");
const { hashToken } = require("../modules/auth/tokens");

function csrf(req, _res, next) {
  const cookieToken = parseCookies(req.headers.cookie)[config.session.csrfCookieName];
  const headerToken = req.get("x-csrf-token");
  if (
    !cookieToken ||
    !headerToken ||
    cookieToken !== headerToken ||
    hashToken(headerToken) !== req.session.csrfHash
  ) {
    return next(new AuthorizationError("The request could not be verified."));
  }
  next();
}

module.exports = csrf;

const config = require("../config/env");
const { AuthenticationError } = require("../shared/errors");
const { parseCookies } = require("../shared/cookies");
const repository = require("../modules/auth/auth.repository");
const { hashToken } = require("../modules/auth/tokens");

async function authenticate(req, _res, next) {
  try {
    const token = parseCookies(req.headers.cookie)[config.session.cookieName];
    if (!token) throw new AuthenticationError();
    const session = await repository.findSession(hashToken(token));
    if (!session) throw new AuthenticationError("Your session is invalid or expired.");
    req.sessionToken = token;
    req.session = {
      id: session.session_id,
      csrfHash: session.csrf_hash,
      expiresAt: session.expires_at,
    };
    req.user = {
      id: session.id,
      email: session.email,
      displayName: session.display_name,
      isSuperAdmin: config.superAdminEmails.includes((session.email || "").toLowerCase()),
    };
    next();
  } catch (error) {
    next(error);
  }
}

module.exports = authenticate;

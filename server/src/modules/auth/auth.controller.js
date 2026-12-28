const config = require("../../config/env");
const { sendData } = require("../../shared/responses");
const service = require("./auth.service");

function cookieOptions({ httpOnly }) {
  return {
    httpOnly,
    secure: config.isProduction,
    sameSite: process.env.COOKIE_SAMESITE || "lax",
    path: "/",
    maxAge: config.session.ttlHours * 60 * 60 * 1000,
  };
}

function setSessionCookies(res, result) {
  res.cookie(config.session.cookieName, result.sessionToken, cookieOptions({ httpOnly: true }));
  res.cookie(config.session.csrfCookieName, result.csrfToken, cookieOptions({ httpOnly: false }));
}

async function login(req, res) {
  const result = await service.login(req.validated.body, res.locals.requestId);
  setSessionCookies(res, result);
  return sendData(res, { user: result.user, organizations: result.organizations });
}

async function logout(req, res) {
  await service.logout({
    user: req.user,
    sessionToken: req.sessionToken,
    requestId: res.locals.requestId,
  });
  res.clearCookie(config.session.cookieName, { path: "/" });
  res.clearCookie(config.session.csrfCookieName, { path: "/" });
  return res.status(204).send();
}

async function changePassword(req, res) {
  await service.changePassword({
    user: req.user,
    session: req.session,
    ...req.validated.body,
    requestId: res.locals.requestId,
  });
  return res.status(204).send();
}

async function updateProfile(req, res) {
  return sendData(res, await service.updateProfile({
    user: req.user,
    ...req.validated.body,
    requestId: res.locals.requestId,
  }));
}

async function me(req, res) {
  return sendData(res, await service.currentUser(req.user));
}

module.exports = { login, logout, me, changePassword, updateProfile };

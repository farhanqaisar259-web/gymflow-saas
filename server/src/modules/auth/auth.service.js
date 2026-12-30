const config = require("../../config/env");
const { AuthenticationError } = require("../../shared/errors");
const { withTransaction } = require("../../db/transaction");
const auditRepository = require("../audit/audit.repository");
const repository = require("./auth.repository");
const { hashPassword, verifyPassword } = require("./password");
const { createToken, hashToken } = require("./tokens");

const invalidCredentials = () => new AuthenticationError("Invalid email or password.");
const dummyHash = hashPassword("not-a-real-account-password");

function newSession() {
  return {
    sessionToken: createToken(),
    csrfToken: createToken(),
    expiresAt: new Date(Date.now() + config.session.ttlHours * 60 * 60 * 1000),
  };
}

async function storeSession({ userId, session, db, requestId, organizationId = null,
  eventType = "auth.login" }) {
  await repository.createSession({
    userId,
    tokenHash: hashToken(session.sessionToken),
    csrfHash: hashToken(session.csrfToken),
    expiresAt: session.expiresAt,
  }, db);
  await repository.recordLogin(userId, db);
  await auditRepository.record({
    organizationId,
    actorUserId: userId,
    targetUserId: userId,
    eventType,
    requestId,
  }, db);
}

async function login({ email, password }, requestId) {
  const user = await repository.findLoginByEmail(email);
  if (!user || user.status !== "active") {
    await verifyPassword(password, await dummyHash);
    throw invalidCredentials();
  }
  if (!(await verifyPassword(password, user.password_hash))) throw invalidCredentials();

  const session = newSession();
  await withTransaction(async (db) => {
    await storeSession({ userId: user.id, session, db, requestId });
  });

  const organizations = await repository.listOrganizations(user.id);
  return {
    ...session,
    user: {
      id: user.id,
      email: user.email,
      displayName: user.display_name,
      isSuperAdmin: config.superAdminEmails.includes((user.email || "").toLowerCase()),
    },
    organizations,
  };
}

async function logout({ user, sessionToken, requestId }) {
  await withTransaction(async (db) => {
    await repository.revokeSession(hashToken(sessionToken), db);
    await auditRepository.record({
      actorUserId: user.id,
      targetUserId: user.id,
      eventType: "auth.logout",
      requestId,
    }, db);
  });
}

async function currentUser(user) {
  const organizations = await repository.listOrganizations(user.id);
  return {
    user: {
      id: user.id,
      email: user.email,
      displayName: user.displayName,
      isSuperAdmin: Boolean(user.isSuperAdmin || config.superAdminEmails.includes((user.email || "").toLowerCase())),
    },
    organizations,
  };
}

async function changePassword({ user, session, currentPassword, newPassword, requestId }) {
  const currentHash = await repository.getPasswordHash(user.id);
  if (!currentHash || !(await verifyPassword(currentPassword, currentHash))) {
    throw new AuthenticationError("The current password is incorrect.");
  }
  const newHash = await hashPassword(newPassword);
  await withTransaction(async (db) => {
    await repository.updatePassword(user.id, newHash, db);
    await repository.revokeOtherSessions(user.id, session.id, db);
    await auditRepository.record({
      actorUserId: user.id,
      targetUserId: user.id,
      eventType: "auth.password_changed",
      requestId,
    }, db);
  });
}

async function updateProfile({ user, displayName, requestId }) {
  return withTransaction(async (db) => {
    const updated = await repository.updateProfile(user.id, displayName, db);
    await auditRepository.record({
      actorUserId: user.id,
      targetUserId: user.id,
      eventType: "user.profile_updated",
      requestId,
    }, db);
    return {
      id: updated.id,
      email: updated.email,
      displayName: updated.display_name,
      lastLoginAt: updated.last_login_at,
    };
  });
}

module.exports = { login, logout, currentUser, changePassword, updateProfile };

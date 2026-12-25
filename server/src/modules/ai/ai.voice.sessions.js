const { randomUUID } = require("node:crypto");
const { ConflictError } = require("../../shared/errors");

function createVoiceSessionStore({ now = () => Date.now() } = {}) {
  const sessions = new Map();
  const users = new Map();

  function userKey(organizationId, userId) {
    return `${organizationId}:${userId}`;
  }

  function remove(session) {
    if (!session) return;
    sessions.delete(session.id);
    if (users.get(session.userKey) === session.id) users.delete(session.userKey);
  }

  function active(sessionId) {
    const session = sessions.get(sessionId);
    if (session && session.expiresAtMs <= now()) {
      remove(session);
      return null;
    }
    return session || null;
  }

  function acquire({ organizationId, userId, conversationId, durationSeconds }) {
    const key = userKey(organizationId, userId);
    const currentId = users.get(key);
    if (currentId && active(currentId)) {
      throw new ConflictError("End your current voice call before starting another one.");
    }
    const session = {
      id: randomUUID(), organizationId, userId, conversationId, userKey: key,
      expiresAtMs: now() + durationSeconds * 1000,
    };
    sessions.set(session.id, session);
    users.set(key, session.id);
    return session;
  }

  function findOwned({ sessionId, organizationId, userId, conversationId }) {
    const session = active(sessionId);
    if (!session || session.organizationId !== organizationId || session.userId !== userId ||
        (conversationId && session.conversationId !== conversationId)) return null;
    return session;
  }

  function release(scope) {
    const session = findOwned(scope);
    if (!session) return false;
    remove(session);
    return true;
  }

  return { acquire, findOwned, release };
}

module.exports = { createVoiceSessionStore };

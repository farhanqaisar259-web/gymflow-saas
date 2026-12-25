const { withTransaction } = require("../../db/transaction");
const auditRepository = require("../audit/audit.repository");
const repository = require("./game-results.repository");

async function submitResult({ organizationId, userId, result, requestId }) {
  const existing = await repository.findByRun(organizationId, userId, result.runId);
  if (existing) return existing;

  try {
    return await withTransaction(async (db) => {
      const created = await repository.create({ organizationId, userId, result }, db);
      await auditRepository.record({
        organizationId,
        actorUserId: userId,
        eventType: "game.result_created",
        metadata: { resultId: created.id, game: created.game, difficulty: created.difficulty },
        requestId,
      }, db);
      return created;
    });
  } catch (error) {
    if (error?.code !== "ER_DUP_ENTRY") throw error;
    const duplicate = await repository.findByRun(organizationId, userId, result.runId);
    if (!duplicate) throw error;
    return duplicate;
  }
}

async function getLeaderboard({ organizationId, query }) {
  return repository.leaderboard({ organizationId, query });
}

module.exports = { submitResult, getLeaderboard };

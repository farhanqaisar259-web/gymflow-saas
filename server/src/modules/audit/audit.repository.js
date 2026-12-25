const pool = require("../../db/pool");

async function record(
  { organizationId = null, actorUserId = null, targetUserId = null, eventType, metadata = {}, requestId = null },
  db = pool
) {
  await db.query(
    `INSERT INTO security_audit_logs
       (organization_id, actor_user_id, target_user_id, event_type, metadata, request_id)
     VALUES (?, ?, ?, ?, ?, ?)`,
    [organizationId, actorUserId, targetUserId, eventType,
      JSON.stringify(metadata), requestId]
  );
}

module.exports = { record };

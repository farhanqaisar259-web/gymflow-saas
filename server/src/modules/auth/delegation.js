const { AuthorizationError } = require("../../shared/errors");
const repository = require("./auth.repository");

// Operation permission is necessary but not sufficient: delegated staff cannot
// grant permissions they do not hold, or take over a more privileged account.
async function assertDelegation({ organizationId, actorUserId, roleIds = [], permissions = [] }, db) {
  const actor = await repository.getOrganizationAccess(actorUserId, organizationId, db);
  if (!actor) throw new AuthorizationError();
  const held = new Set(actor.permissions);
  const required = new Set(permissions);
  for (const roleId of new Set(roleIds)) {
    const result = await db.query(`SELECT permissions.\`key\` FROM roles
      JOIN role_permissions ON role_permissions.role_id = roles.id
      JOIN permissions ON permissions.id = role_permissions.permission_id
      WHERE roles.organization_id = ? AND roles.id = ?`, [organizationId, roleId]);
    for (const row of result.rows) required.add(row.key);
  }
  if ([...required].some((key) => !held.has(key))) {
    throw new AuthorizationError("You cannot manage an account or role with permissions beyond your own.");
  }
}

module.exports = { assertDelegation };

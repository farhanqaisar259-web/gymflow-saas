const { AuthorizationError } = require("../shared/errors");
const { loadOrganizationAccess } = require("./require-organization");

function requirePermission(permission) {
  return async (req, _res, next) => {
    try {
      const organization = await loadOrganizationAccess(req);
      if (!organization.permissions.includes(permission)) {
        throw new AuthorizationError();
      }
      next();
    } catch (error) {
      next(error);
    }
  };
}

module.exports = requirePermission;

const requirePermission = require("./require-permission");
const { NotFoundError } = require("../shared/errors");

function requireMappedPermission(parameterName, permissionMap) {
  const guards = Object.fromEntries(
    Object.entries(permissionMap).map(([value, permission]) => [value, requirePermission(permission)])
  );

  return (req, res, next) => {
    const guard = guards[req.params[parameterName]];
    if (!guard) return next(new NotFoundError());
    return guard(req, res, next);
  };
}

module.exports = requireMappedPermission;

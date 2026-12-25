const { AppError, AuthorizationError, ValidationError } = require("../shared/errors");
const pool = require("../db/pool");
const { positiveInteger } = require("../shared/validation");
const repository = require("../modules/auth/auth.repository");

async function loadOrganizationAccess(req) {
  if (req.organization) return req.organization;

  const organizationId = positiveInteger(req.get("x-organization-id"));
  if (!organizationId) {
    throw new ValidationError({ organization: ["Select a valid organization."] });
  }

  const organization = await repository.getOrganizationAccess(req.user.id, organizationId);
  if (!organization) throw new AuthorizationError();

  const { rows: billingRows } = await pool.query(`
    SELECT status, (status='trial' AND trial_ends_at <= UTC_TIMESTAMP(3)) AS trial_expired
    FROM organization_saas_billing WHERE organization_id = ?`, [organizationId]);
  const billing = billingRows[0];
  const isBillingRoute = req.baseUrl === "/api/v1/saas" && ["/plan", "/upgrade", "/renew", "/cancel"].includes(req.path);
  if (!billing || (!isBillingRoute && (billing.trial_expired || !["trial", "active"].includes(billing.status)))) {
    throw new AppError({ status: 402, code: "SUBSCRIPTION_REQUIRED", message: "Your GymFlow trial or subscription has ended. Open the SaaS plan page to continue." });
  }

  req.organization = organization;
  req.billing = billing;
  req.permissions = organization.permissions;
  return organization;
}

async function requireOrganization(req, _res, next) {
  try {
    await loadOrganizationAccess(req);
    next();
  } catch (error) {
    next(error);
  }
}

module.exports = requireOrganization;
module.exports.loadOrganizationAccess = loadOrganizationAccess;

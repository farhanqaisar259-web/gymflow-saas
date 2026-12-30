const pool = require("../../db/pool");
const { NotFoundError, ValidationError } = require("../../shared/errors");
const { SAAS_PLANS } = require("../saas/saas.plans");
const saasService = require("../saas/saas.service");

const VALID_PLANS = new Set(Object.keys(SAAS_PLANS));
const VALID_ORG_STATUSES = new Set(["active", "suspended"]);
const VALID_SAAS_STATUSES = new Set(["active", "trialing", "suspended", "cancelled"]);
const VALID_USER_STATUSES = new Set(["active", "suspended"]);

async function getOverview() {
  const [orgRows, kpiRows] = await Promise.all([
    pool.query(`
      SELECT
        o.id,
        o.name,
        o.slug,
        o.status,
        o.saas_plan,
        o.saas_status,
        o.trial_ends_at,
        o.created_at,
        (
          SELECT COUNT(*) FROM members m
          WHERE m.organization_id = o.id
        ) AS member_count,
        (
          SELECT COUNT(*) FROM organization_memberships om
          WHERE om.organization_id = o.id AND om.status = 'active'
        ) AS staff_count,
        (
          SELECT u.email FROM organization_memberships om2
          JOIN users u ON u.id = om2.user_id
          WHERE om2.organization_id = o.id
          ORDER BY om2.id ASC LIMIT 1
        ) AS owner_email,
        (
          SELECT u.display_name FROM organization_memberships om3
          JOIN users u ON u.id = om3.user_id
          WHERE om3.organization_id = o.id
          ORDER BY om3.id ASC LIMIT 1
        ) AS owner_name
      FROM organizations o
      ORDER BY o.id DESC
    `),
    pool.query(`
      SELECT
        (SELECT COUNT(*) FROM organizations) AS total_gyms,
        (SELECT COUNT(*) FROM organizations WHERE status = 'active') AS active_gyms,
        (SELECT COUNT(*) FROM organizations WHERE status = 'suspended') AS suspended_gyms,
        (SELECT COUNT(*) FROM users) AS total_users,
        (SELECT COUNT(*) FROM members) AS total_members,
        (SELECT COUNT(*) FROM member_subscriptions WHERE status = 'active') AS active_subscriptions
    `),
  ]);

  const now = Date.now();
  const sevenDaysMs = 7 * 24 * 60 * 60 * 1000;
  let mrrUsd = 0;
  let paidGyms = 0;
  let trialGyms = 0;
  let expiringSoon = 0;

  const organizations = orgRows.rows.map((row) => {
    const planKey = VALID_PLANS.has(row.saas_plan) ? row.saas_plan : "starter";
    const planInfo = SAAS_PLANS[planKey];
    const saasStatus = row.saas_status || "trialing";
    if (row.status === "active" && saasStatus === "active") {
      mrrUsd += planInfo.priceMonthly;
      paidGyms += 1;
    } else if (row.status === "active" && saasStatus === "trialing") {
      trialGyms += 1;
      if (row.trial_ends_at) {
        const diff = new Date(row.trial_ends_at).getTime() - now;
        if (diff > 0 && diff <= sevenDaysMs) expiringSoon += 1;
      }
    }

    return {
      id: row.id,
      name: row.name,
      slug: row.slug,
      status: row.status,
      saasPlan: planKey,
      planPrice: planInfo.priceMonthly,
      maxMembers: planInfo.maxMembers,
      saasStatus,
      trialEndsAt: row.trial_ends_at,
      createdAt: row.created_at,
      memberCount: Number(row.member_count || 0),
      staffCount: Number(row.staff_count || 0),
      ownerEmail: row.owner_email || "—",
      ownerName: row.owner_name || "—",
    };
  });

  const k = kpiRows.rows[0] || {};
  return {
    plans: Object.values(SAAS_PLANS),
    kpis: {
      totalGyms: Number(k.total_gyms || 0),
      activeGyms: Number(k.active_gyms || 0),
      suspendedGyms: Number(k.suspended_gyms || 0),
      paidGyms,
      trialGyms,
      expiringSoon,
      mrrUsd,
      arrUsd: mrrUsd * 12,
      totalUsers: Number(k.total_users || 0),
      totalMembers: Number(k.total_members || 0),
      activeSubscriptions: Number(k.active_subscriptions || 0),
    },
    organizations,
  };
}

async function onboardGym(payload = {}) {
  const result = await saasService.signupGym(payload);
  if (payload.activatePaid) {
    const nextMonth = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000);
    await pool.query(
      "UPDATE organizations SET status = 'active', saas_status = 'active', trial_ends_at = ? WHERE id = ?",
      [nextMonth, result.organization.id]
    );
  }
  return result;
}

async function updateOrganization(orgId, payload = {}) {
  const existing = await pool.query("SELECT id, status, saas_plan, saas_status, trial_ends_at FROM organizations WHERE id = ?", [orgId]);
  if (!existing.rows[0]) throw new NotFoundError("Gym organization not found.");

  const updates = [];
  const params = [];

  if (payload.status !== undefined) {
    if (!VALID_ORG_STATUSES.has(payload.status)) throw new ValidationError("Invalid organization status.");
    updates.push("status = ?");
    params.push(payload.status);
  }
  if (payload.saasPlan !== undefined) {
    if (!VALID_PLANS.has(payload.saasPlan)) throw new ValidationError("Invalid SaaS plan (starter, pro, enterprise).");
    updates.push("saas_plan = ?");
    params.push(payload.saasPlan);
  }
  if (payload.saasStatus !== undefined) {
    if (!VALID_SAAS_STATUSES.has(payload.saasStatus)) throw new ValidationError("Invalid SaaS subscription status.");
    updates.push("saas_status = ?");
    params.push(payload.saasStatus);
  }
  if (payload.extendTrialDays !== undefined) {
    const days = Number(payload.extendTrialDays);
    if (!Number.isInteger(days) || days < 1 || days > 365) {
      throw new ValidationError("extendTrialDays must be between 1 and 365.");
    }
    const base = existing.rows[0].trial_ends_at && new Date(existing.rows[0].trial_ends_at) > new Date()
      ? new Date(existing.rows[0].trial_ends_at)
      : new Date();
    const nextDate = new Date(base.getTime() + days * 24 * 60 * 60 * 1000);
    updates.push("trial_ends_at = ?");
    params.push(nextDate);
  }

  if (updates.length === 0) throw new ValidationError("No valid fields provided to update.");
  params.push(orgId);
  await pool.query(`UPDATE organizations SET ${updates.join(", ")} WHERE id = ?`, params);

  const updated = await pool.query("SELECT id, name, slug, status, saas_plan, saas_status, trial_ends_at FROM organizations WHERE id = ?", [orgId]);
  const r = updated.rows[0];
  return {
    id: r.id,
    name: r.name,
    slug: r.slug,
    status: r.status,
    saasPlan: r.saas_plan,
    saasStatus: r.saas_status,
    trialEndsAt: r.trial_ends_at,
  };
}

async function listUsers() {
  const { rows } = await pool.query(`
    SELECT
      u.id,
      u.email,
      u.display_name,
      u.status,
      u.last_login_at,
      u.created_at,
      COUNT(DISTINCT om.organization_id) AS org_count
    FROM users u
    LEFT JOIN organization_memberships om ON om.user_id = u.id
    GROUP BY u.id, u.email, u.display_name, u.status, u.last_login_at, u.created_at
    ORDER BY u.id DESC
    LIMIT 200
  `);
  return rows.map((u) => ({
    id: u.id,
    email: u.email,
    displayName: u.display_name,
    status: u.status,
    lastLoginAt: u.last_login_at,
    createdAt: u.created_at,
    orgCount: Number(u.org_count || 0),
  }));
}

async function updateUserStatus(userId, actorUserId, status) {
  if (Number(userId) === Number(actorUserId)) {
    throw new ValidationError("You cannot suspend your own Super Admin account.");
  }
  if (!VALID_USER_STATUSES.has(status)) {
    throw new ValidationError("Invalid user status.");
  }
  const existing = await pool.query("SELECT id FROM users WHERE id = ?", [userId]);
  if (!existing.rows[0]) throw new NotFoundError("User not found.");
  await pool.query("UPDATE users SET status = ? WHERE id = ?", [status, userId]);
  return { id: Number(userId), status };
}

module.exports = {
  getOverview,
  onboardGym,
  updateOrganization,
  listUsers,
  updateUserStatus,
};

const pool = require("../../db/pool");
const { withTransaction } = require("../../db/transaction");
const { hashPassword } = require("../auth/password");
const { AppError, ConflictError, NotFoundError, ValidationError } = require("../../shared/errors");
const { normalizeEmail, validEmail, positiveInteger, validatePassword } = require("../../shared/validation");
const audit = require("../audit/audit.repository");
const accounting = require("../accounting/accounting.service");
const accountRepo = require("../accounting/accounting.repository");
const { toCents, fromCents } = require("../accounting/money");
const billing = require("./saas.billing");
const { SAAS_PLANS } = require("./saas.plans");

const ROLE_TEMPLATES = {
  manager: {
    name: "Gym Manager",
    desc: "Manages daily gym operations, staff, admissions, inventory, POS, and reports",
    perms: [
      "members.read", "members.create", "members.update", "members.status.manage",
      "membership_plans.read", "membership_plans.create", "membership_plans.update",
      "subscriptions.read", "subscriptions.create", "subscriptions.renew",
      "attendance.read", "attendance.check_in", "attendance.check_out", "attendance.correct",
      "admissions.view", "admissions.create", "admissions.edit",
      "customers.read", "customers.create", "customers.ledger.view", "customers.payment.receive",
      "people.read", "people.create", "people.update",
      "employees.read", "employees.create", "employees.update",
      "trainers.read", "trainers.manage", "trainer.plans.manage",
      "products.read", "products.create", "products.update",
      "inventory.read", "inventory.manage", "inventory.adjust", "inventory.transfer",
      "purchasing.read", "purchasing.manage", "purchasing.receive", "purchasing.approve", "purchasing.pay",
      "retail.read", "retail.sell", "pos.sell",
      "vouchers.view", "vouchers.create", "accounting.ledger.view", "accounting.reports.view",
      "cleaner.tasks.read", "cleaner.tasks.manage",
      "reports.view", "reports.financial", "users.read",
    ],
  },
  receptionist: {
    name: "Receptionist / Front Desk",
    desc: "Handles walk-in admissions, QR/desk attendance, and quick POS sales",
    perms: [
      "members.read", "members.create", "members.update",
      "membership_plans.read", "subscriptions.read", "subscriptions.create", "subscriptions.renew",
      "attendance.read", "attendance.check_in", "attendance.check_out",
      "admissions.view", "admissions.create",
      "customers.read", "customers.ledger.view", "customers.payment.receive",
      "products.read", "retail.read", "retail.sell", "pos.sell",
      "cleaner.tasks.read",
    ],
  },
  trainer: {
    name: "Fitness Trainer",
    desc: "Manages assigned members, workout/diet plans, and attendance",
    perms: ["members.read", "attendance.read", "attendance.check_in", "trainers.read", "trainer.plans.manage"],
  },
  cleaner: {
    name: "Cleaner / Housekeeping",
    desc: "Views and completes daily gym cleaning & hygiene checklists",
    perms: ["cleaner.tasks.read", "cleaner.tasks.manage"],
  },
  member: {
    name: "Gym Member",
    desc: "Accesses personal membership card, attendance, receipts, workout plan, games & AI",
    perms: ["member.portal.read"],
  },
};

function slugify(text) {
  return String(text || "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60) || "gym";
}

async function enforceActiveSubscription(organizationId, { checkMemberLimit = false } = {}, db = pool) {
  const { rows } = await db.query(
    `SELECT COALESCE(b.plan_id, o.saas_plan, 'pro') AS plan_id,
            COALESCE(b.status, o.saas_status, 'active') AS status,
            COALESCE(b.trial_ends_at, o.trial_ends_at) AS trial_ends_at
     FROM organizations o
     LEFT JOIN organization_saas_billing b ON b.organization_id = o.id
     WHERE o.id = ?`,
    [organizationId]
  );
  const account = rows[0];
  if (!account) throw new NotFoundError("Organization not found.");
  const plan = SAAS_PLANS[account.plan_id];
  if (!plan || !["trial", "active"].includes(account.status) ||
      (account.status === "trial" && account.trial_ends_at && new Date(account.trial_ends_at).getTime() <= Date.now())) {
    throw new AppError({
      status: 402,
      code: "SAAS_SUBSCRIPTION_INACTIVE",
      message: "Your GymFlow trial or subscription has expired. Please upgrade or renew in Gym SaaS Hub.",
    });
  }
  if (checkMemberLimit && plan.maxMembers !== null) {
    const members = await db.query(
      "SELECT COUNT(*) AS cnt FROM gym_members WHERE organization_id = ? AND status <> 'archived'",
      [organizationId]
    );
    if (Number(members.rows[0]?.cnt || 0) >= plan.maxMembers) {
      throw new AppError({
        status: 402,
        code: "SAAS_MEMBER_LIMIT_REACHED",
        message: `${plan.name} allows up to ${plan.maxMembers} active members. Upgrade your plan in Gym SaaS Hub.`,
      });
    }
  }
  return { account, plan };
}

async function signupGym(body) {
  const gymName = typeof body?.gymName === "string" ? body.gymName.trim() : "";
  const ownerName = typeof body?.ownerName === "string" ? body.ownerName.trim() : "";
  const email = normalizeEmail(body?.email);
  const phone = typeof body?.phone === "string" ? body.phone.trim() : "";
  const password = typeof body?.password === "string" ? body.password : "";
  const plan = typeof body?.plan === "string" ? body.plan : "pro";

  const fields = {};
  if (!gymName || gymName.length > 120) fields.gymName = ["Gym name is required (max 120 chars)."];
  if (!ownerName || ownerName.length > 120) fields.ownerName = ["Owner name is required (max 120 chars)."];
  if (!validEmail(email)) fields.email = ["Enter a valid email address."];
  if (!SAAS_PLANS[plan]) fields.plan = ["Select a valid SaaS plan."];
  if (phone.length > 40) fields.phone = ["Phone must be 40 characters or fewer."];
  const pwErr = validatePassword(password);
  if (pwErr) fields.password = [pwErr];
  if (Object.keys(fields).length) throw new ValidationError(fields);

  const passwordHash = await hashPassword(password);

  return withTransaction(async (db) => {
    const existingUser = await db.query("SELECT id FROM users WHERE email = ?", [email]);
    if (existingUser.rowCount) throw new ConflictError("An account with this email already exists.");

    const slug = `${slugify(gymName)}-${Date.now().toString(36).slice(-4)}`;
    const trialEnds = new Date(Date.now() + 14 * 86400 * 1000);

    const orgRes = await db.query(
      "INSERT INTO organizations (name, slug, saas_plan, saas_status, trial_ends_at, owner_email) VALUES (?, ?, ?, 'trial', ?, ?)",
      [gymName, slug, plan, trialEnds, email]
    );
    const organizationId = orgRes.insertId;

    const userRes = await db.query(
      "INSERT INTO users (email, display_name, phone, status) VALUES (?, ?, ?, 'active')",
      [email, ownerName, phone || null]
    );
    const userId = userRes.insertId;

    await db.query("INSERT INTO user_credentials (user_id, password_hash) VALUES (?, ?)", [userId, passwordHash]);

    const memRes = await db.query(
      "INSERT INTO organization_memberships (organization_id, user_id, status, display_name_override, phone_override) VALUES (?, ?, 'active', ?, ?)",
      [organizationId, userId, ownerName, phone || null]
    );
    const membershipId = memRes.insertId;

    const adminRoleRes = await db.query(
      "INSERT INTO roles (organization_id, `key`, name, description, is_system) VALUES (?, 'admin', 'Admin', 'Full gym owner access', TRUE)",
      [organizationId]
    );
    const adminRoleId = adminRoleRes.insertId;
    await db.query("INSERT INTO role_permissions (role_id, permission_id) SELECT ?, id FROM permissions", [adminRoleId]);
    await db.query("INSERT INTO membership_roles (organization_membership_id, role_id, organization_id) VALUES (?, ?, ?)", [membershipId, adminRoleId, organizationId]);

    for (const [key, cfg] of Object.entries(ROLE_TEMPLATES)) {
      const rRes = await db.query(
        "INSERT INTO roles (organization_id, `key`, name, description, is_system) VALUES (?, ?, ?, ?, TRUE)",
        [organizationId, key, cfg.name, cfg.desc]
      );
      if (cfg.perms.length) {
        await db.query(
          `INSERT IGNORE INTO role_permissions (role_id, permission_id)
           SELECT ?, id FROM permissions WHERE \`key\` IN (${cfg.perms.map(() => "?").join(",")})`,
          [rRes.insertId, ...cfg.perms]
        );
      }
    }
    const ledgers = [
      ["REV-MEMBERSHIP", "Membership Revenue", "revenue", "income", "membership_revenue", false],
      ["CASH-MAIN", "Main Cash", "cash", "asset", "main_cash", false],
      ["AR-CONTROL", "Accounts Receivable", "other", "asset", "accounts_receivable", true],
      ["AP-CONTROL", "Accounts Payable", "liability", "liability", "accounts_payable", true],
      ["EMP-PAY-CONTROL", "Employee Payables", "liability", "liability", "employee_payables", true],
      ["SALES-REV", "Retail & Service Sales", "revenue", "income", "sales_revenue", false],
      ["COGS", "Cost of Goods Sold", "expense", "expense", "cogs", false],
      ["INV-ASSET", "Inventory Asset", "other", "asset", "inventory_asset", false],
    ];
    const ledgerIds = {};
    for (const [code, name, type, category, systemKey, control] of ledgers) {
      const lRes = await db.query(
        `INSERT INTO accounting_ledgers
         (organization_id, code, name, ledger_type, account_category, system_key, is_system, is_control_account)
         VALUES (?, ?, ?, ?, ?, ?, TRUE, ?)`,
        [organizationId, code, name, type, category, systemKey, control]
      );
      ledgerIds[systemKey] = lRes.insertId;
    }
    await db.query("INSERT INTO inventory_locations (organization_id, code, name) VALUES (?, 'MAIN', 'Main Gym Floor')", [organizationId]);
    for (const mapping of ["inventory_asset", "cogs", "sales_revenue"]) {
      await db.query("INSERT INTO inventory_account_mappings (organization_id, mapping_key, ledger_id) VALUES (?, ?, ?)",
        [organizationId, mapping, ledgerIds[mapping]]);
    }
    for (const [zoneName, shiftLabel] of [["Cardio & Treadmill Floor", "Morning"], ["Free Weights Area", "Morning"], ["Locker Room & Washrooms", "Evening"]]) {
      await db.query(
        "INSERT INTO facility_cleaning_tasks (organization_id, zone_name, shift_label, task_date) VALUES (?, ?, ?, UTC_DATE())",
        [organizationId, zoneName, shiftLabel]
      );
    }
    await db.query("INSERT INTO organization_saas_billing (organization_id, plan_id, status, trial_ends_at) VALUES (?, ?, 'trial', ?)", [organizationId, plan, trialEnds]);

    return {
      organization: { id: organizationId, name: gymName, slug, plan, status: "trial", trialEndsAt: trialEnds },
      user: { id: userId, email, displayName: ownerName },
    };
  });
}

async function getSaasPlan(organizationId) {
  const [{ rows }, invRes] = await Promise.all([
    pool.query(
      `SELECT o.id, o.name, o.slug,
        COALESCE(b.plan_id, o.saas_plan, 'pro') AS plan,
        COALESCE(b.status, o.saas_status, 'active') AS status,
        COALESCE(b.trial_ends_at, o.trial_ends_at) AS trialEndsAt,
        b.current_period_end AS currentPeriodEnd,
        (SELECT COUNT(*) FROM gym_members m WHERE m.organization_id = o.id AND m.status <> 'archived') AS memberCount,
        (SELECT COUNT(*) FROM organization_memberships om WHERE om.organization_id = o.id AND om.status = 'active') AS staffCount
       FROM organizations o
       LEFT JOIN organization_saas_billing b ON b.organization_id = o.id
       WHERE o.id = ?`,
      [organizationId]
    ),
    pool.query(
      `SELECT id, invoice_number AS invoiceNumber, plan_id AS planId, amount, currency, status,
              provider_ref AS providerRef, period_start AS periodStart, period_end AS periodEnd, paid_at AS paidAt
       FROM saas_invoices WHERE organization_id = ? ORDER BY id DESC LIMIT 20`,
      [organizationId]
    ),
  ]);
  if (!rows[0]) throw new NotFoundError("Organization not found.");
  const current = rows[0];
  current.maxMembers = SAAS_PLANS[current.plan]?.maxMembers ?? null;
  return { current, plans: Object.values(SAAS_PLANS), invoices: invRes.rows };
}

async function recordPaidPlanChange(organizationId, planId, providerRef = null) {
  const plan = SAAS_PLANS[planId];
  if (!plan) throw new ValidationError({ plan: ["Select a valid SaaS plan."] });
  const now = new Date();
  const periodEnd = new Date(now.getTime() + 30 * 86400 * 1000);
  const invoiceNumber = `INV-${now.getUTCFullYear()}-${Date.now().toString().slice(-6)}`;
  const ref = providerRef || `LOCAL-${Date.now().toString(36).toUpperCase()}`;

  await withTransaction(async (db) => {
    await db.query("UPDATE organizations SET saas_plan = ?, saas_status = 'active', trial_ends_at = NULL WHERE id = ?", [planId, organizationId]);
    await db.query(
      `INSERT INTO organization_saas_billing (organization_id, plan_id, status, trial_ends_at, current_period_end)
       VALUES (?, ?, 'active', NULL, ?)
       ON DUPLICATE KEY UPDATE plan_id = VALUES(plan_id), status = 'active', trial_ends_at = NULL, current_period_end = VALUES(current_period_end)`,
      [organizationId, planId, periodEnd]
    );
    await db.query(
      `INSERT INTO saas_invoices (organization_id, invoice_number, plan_id, amount, currency, status, provider_ref, period_start, period_end, paid_at)
       VALUES (?, ?, ?, ?, ?, 'paid', ?, ?, ?, ?)`,
      [organizationId, invoiceNumber, planId, plan.priceMonthly, plan.currency, ref, now, periodEnd, now]
    );
  });
  return getSaasPlan(organizationId);
}

async function upgradeSaasPlan(organizationId, planId) {
  if (!SAAS_PLANS[planId]) throw new ValidationError({ plan: ["Select a valid SaaS plan."] });
  const { rows } = await pool.query("SELECT name FROM organizations WHERE id = ?", [organizationId]);
  if (!rows[0]) throw new NotFoundError("Organization not found.");
  if (process.env.SAFEPAY_SECRET_KEY?.trim() && process.env[`SAFEPAY_PLAN_${planId.toUpperCase()}`]?.trim()) {
    return billing.createCheckout({ organizationId, planId, organizationName: rows[0].name });
  }
  return recordPaidPlanChange(organizationId, planId);
}

async function renewSaasPlan(organizationId) {
  const { rows } = await pool.query(
    "SELECT COALESCE(b.plan_id, o.saas_plan, 'pro') AS plan_id FROM organizations o LEFT JOIN organization_saas_billing b ON b.organization_id = o.id WHERE o.id = ?",
    [organizationId]
  );
  if (!rows[0]) throw new NotFoundError("Organization not found.");
  return recordPaidPlanChange(organizationId, rows[0].plan_id, `RENEW-${Date.now().toString(36).toUpperCase()}`);
}

async function cancelSaasPlan(organizationId) {
  await withTransaction(async (db) => {
    await db.query("UPDATE organizations SET saas_status = 'cancelled' WHERE id = ?", [organizationId]);
    await db.query(
      `INSERT INTO organization_saas_billing (organization_id, plan_id, status)
       SELECT id, COALESCE(saas_plan, 'pro'), 'cancelled' FROM organizations WHERE id = ?
       ON DUPLICATE KEY UPDATE status = 'cancelled', pending_plan_id = NULL`,
      [organizationId]
    );
  });
  return getSaasPlan(organizationId);
}

async function hireStaff({ organizationId, actorUserId, data, requestId }) {
  const roleKey = typeof data?.roleKey === "string" ? data.roleKey.trim() : "";
  const fullName = typeof data?.fullName === "string" ? data.fullName.trim() : "";
  const email = normalizeEmail(data?.email);
  const phone = typeof data?.phone === "string" ? data.phone.trim() : "";
  const password = typeof data?.password === "string" ? data.password : "";
  const jobTitle = typeof data?.jobTitle === "string" ? data.jobTitle.trim() : "";
  const baseSalary = Number(data?.baseSalary || 0);

  const fields = {};
  if (!["manager", "receptionist", "trainer", "cleaner"].includes(roleKey)) {
    fields.roleKey = ["Select manager, receptionist, trainer, or cleaner."];
  }
  if (!fullName) fields.fullName = ["Full name is required."];
  if (!validEmail(email)) fields.email = ["Valid email is required."];
  const pwErr = validatePassword(password);
  if (pwErr) fields.password = [pwErr];
  if (Object.keys(fields).length) throw new ValidationError(fields);

  const parts = fullName.split(/\s+/);
  const firstName = parts[0];
  const lastName = parts.slice(1).join(" ") || "-";
  const passwordHash = await hashPassword(password);

  return withTransaction(async (db) => {
    await enforceActiveSubscription(organizationId, {}, db);
    const existing = await db.query("SELECT id FROM users WHERE email = ?", [email]);
    if (existing.rowCount) throw new ConflictError("Email already exists.");

    const roleRes = await db.query(
      "SELECT id, name FROM roles WHERE organization_id = ? AND `key` = ?",
      [organizationId, roleKey]
    );
    if (!roleRes.rowCount) throw new ConflictError(`Role '${roleKey}' is not configured in this organization.`);
    const role = roleRes.rows[0];

    const uRes = await db.query(
      "INSERT INTO users (email, display_name, phone, status) VALUES (?, ?, ?, 'active')",
      [email, fullName, phone || null]
    );
    const userId = uRes.insertId;
    await db.query("INSERT INTO user_credentials (user_id, password_hash) VALUES (?, ?)", [userId, passwordHash]);

    const omRes = await db.query(
      "INSERT INTO organization_memberships (organization_id, user_id, status, display_name_override, phone_override) VALUES (?, ?, 'active', ?, ?)",
      [organizationId, userId, fullName, phone || null]
    );
    const membershipId = omRes.insertId;
    await db.query(
      "INSERT INTO membership_roles (organization_membership_id, role_id, organization_id) VALUES (?, ?, ?)",
      [membershipId, role.id, organizationId]
    );

    const pRes = await db.query(
      "INSERT INTO people (organization_id, user_id, first_name, last_name, email, phone, status) VALUES (?, ?, ?, ?, ?, ?, 'active')",
      [organizationId, userId, firstName, lastName, email, phone || null]
    );
    const personId = pRes.insertId;

    const empRes = await db.query(
      "INSERT INTO employee_profiles (organization_id, person_id, job_title, hire_date, employment_type, base_salary, is_trainer, status) VALUES (?, ?, ?, UTC_DATE(), 'full_time', ?, ?, 'active')",
      [organizationId, personId, jobTitle || role.name, baseSalary, roleKey === "trainer" ? 1 : 0]
    );
    const employeeId = empRes.insertId;

    if (roleKey === "trainer") {
      await db.query(
        "INSERT INTO trainer_profiles (organization_id, employee_id, specializations, experience_years, status) VALUES (?, ?, ?, ?, 'active')",
        [organizationId, employeeId, data.specializations || "Strength & Conditioning", Number(data.experienceYears || 1)]
      );
    }

    await audit.record({
      organizationId,
      actorUserId,
      targetUserId: userId,
      eventType: "staff.hired",
      metadata: { roleKey, employeeId, fullName },
      requestId,
    }, db);

    return { userId, employeeId, personId, fullName, email, roleKey, roleName: role.name };
  });
}

async function createMemberPortalAccount({ organizationId, actorUserId, data, requestId }) {
  const memberId = positiveInteger(data?.memberId);
  const email = normalizeEmail(data?.email);
  const password = typeof data?.password === "string" ? data.password : "";
  const fields = {};
  if (!memberId) fields.memberId = ["Select a valid gym member."];
  if (!validEmail(email)) fields.email = ["Valid email is required."];
  const pwErr = validatePassword(password);
  if (pwErr) fields.password = [pwErr];
  if (Object.keys(fields).length) throw new ValidationError(fields);

  const passwordHash = await hashPassword(password);

  return withTransaction(async (db) => {
    await enforceActiveSubscription(organizationId, {}, db);
    const mRes = await db.query(
      "SELECT id, first_name, last_name, phone, user_id FROM gym_members WHERE organization_id = ? AND id = ?",
      [organizationId, memberId]
    );
    const member = mRes.rows[0];
    if (!member) throw new NotFoundError("Member not found.");
    if (member.user_id) throw new ConflictError("Member already has a portal login.");

    const existing = await db.query("SELECT id FROM users WHERE email = ?", [email]);
    if (existing.rowCount) throw new ConflictError("Email already exists.");

    const roleRes = await db.query(
      "SELECT id FROM roles WHERE organization_id = ? AND `key` = 'member'",
      [organizationId]
    );
    if (!roleRes.rowCount) throw new ConflictError("Member role is not configured.");

    const fullName = `${member.first_name} ${member.last_name}`.trim();
    const uRes = await db.query(
      "INSERT INTO users (email, display_name, phone, status) VALUES (?, ?, ?, 'active')",
      [email, fullName, member.phone || null]
    );
    const userId = uRes.insertId;
    await db.query("INSERT INTO user_credentials (user_id, password_hash) VALUES (?, ?)", [userId, passwordHash]);

    const omRes = await db.query(
      "INSERT INTO organization_memberships (organization_id, user_id, status, display_name_override, phone_override) VALUES (?, ?, 'active', ?, ?)",
      [organizationId, userId, fullName, member.phone || null]
    );
    const membershipId = omRes.insertId;
    await db.query(
      "INSERT INTO membership_roles (organization_membership_id, role_id, organization_id) VALUES (?, ?, ?)",
      [membershipId, roleRes.rows[0].id, organizationId]
    );
    await db.query("UPDATE gym_members SET user_id = ?, email = COALESCE(email, ?) WHERE organization_id = ? AND id = ?",
      [userId, email, organizationId, memberId]);

    await audit.record({ organizationId, actorUserId, targetUserId: userId, eventType: "member.portal_created", metadata: { memberId }, requestId }, db);
    return { memberId, userId, email, fullName };
  });
}

async function listCleaningTasks(organizationId, taskDate) {
  const dateFilter = /^\d{4}-\d{2}-\d{2}$/.test(taskDate || "") ? taskDate : null;
  const { rows } = await pool.query(
    `SELECT t.*, u.display_name AS completed_by_name
     FROM facility_cleaning_tasks t
     LEFT JOIN users u ON u.id = t.completed_by_user_id
     WHERE t.organization_id = ? AND t.task_date = ${dateFilter ? "?" : "UTC_DATE()"}
     ORDER BY FIELD(t.status, 'pending', 'in_progress', 'completed'), t.shift_label, t.id`,
    dateFilter ? [organizationId, dateFilter] : [organizationId]
  );
  return rows;
}

async function addCleaningTask(organizationId, data) {
  const zoneName = typeof data?.zoneName === "string" ? data.zoneName.trim() : "";
  const shiftLabel = typeof data?.shiftLabel === "string" && data.shiftLabel.trim() ? data.shiftLabel.trim() : "Morning";
  if (!zoneName || zoneName.length > 120) throw new ValidationError({ zoneName: ["Zone name is required."] });
  const res = await pool.query(
    "INSERT INTO facility_cleaning_tasks (organization_id, zone_name, shift_label, task_date) VALUES (?, ?, ?, UTC_DATE())",
    [organizationId, zoneName, shiftLabel]
  );
  const { rows } = await pool.query("SELECT * FROM facility_cleaning_tasks WHERE organization_id = ? AND id = ?", [organizationId, res.insertId]);
  return rows[0];
}

async function updateCleaningTask(organizationId, taskId, userId, data) {
  const status = data?.status;
  if (!["pending", "in_progress", "completed"].includes(status)) {
    throw new ValidationError({ status: ["Status must be pending, in_progress, or completed."] });
  }
  const notes = typeof data?.notes === "string" ? data.notes.trim().slice(0, 500) : null;
  const res = await pool.query(
    `UPDATE facility_cleaning_tasks
     SET status = ?, notes = COALESCE(?, notes),
         completed_by_user_id = IF(? = 'completed', ?, NULL),
         completed_at = IF(? = 'completed', CURRENT_TIMESTAMP(3), NULL)
     WHERE organization_id = ? AND id = ?`,
    [status, notes, status, userId, status, organizationId, taskId]
  );
  if (!res.rowCount) throw new NotFoundError("Cleaning task not found.");
  const { rows } = await pool.query(
    "SELECT t.*, u.display_name AS completed_by_name FROM facility_cleaning_tasks t LEFT JOIN users u ON u.id = t.completed_by_user_id WHERE t.id = ?",
    [taskId]
  );
  return rows[0];
}

async function listFitnessPlans(organizationId, memberId) {
  const { rows } = await pool.query(
    `SELECT p.*, CONCAT(m.first_name, ' ', m.last_name) AS member_name, m.member_number, u.display_name AS trainer_name
     FROM member_fitness_plans p
     JOIN gym_members m ON m.organization_id = p.organization_id AND m.id = p.member_id
     LEFT JOIN users u ON u.id = p.trainer_user_id
     WHERE p.organization_id = ? ${memberId ? "AND p.member_id = ?" : ""}
     ORDER BY p.created_at DESC LIMIT 100`,
    memberId ? [organizationId, memberId] : [organizationId]
  );
  return rows;
}

async function createFitnessPlan(organizationId, trainerUserId, data) {
  const memberId = positiveInteger(data?.memberId);
  const goal = typeof data?.goal === "string" ? data.goal.trim() : "";
  const workoutPlan = typeof data?.workoutPlan === "string" ? data.workoutPlan.trim() : "";
  const dietPlan = typeof data?.dietPlan === "string" ? data.dietPlan.trim() : "";
  const fields = {};
  if (!memberId) fields.memberId = ["Select a member."];
  if (!goal) fields.goal = ["Goal is required."];
  if (!workoutPlan) fields.workoutPlan = ["Workout plan is required."];
  if (!dietPlan) fields.dietPlan = ["Diet plan is required."];
  if (Object.keys(fields).length) throw new ValidationError(fields);

  const mRes = await pool.query("SELECT id FROM gym_members WHERE organization_id = ? AND id = ?", [organizationId, memberId]);
  if (!mRes.rowCount) throw new NotFoundError("Member not found.");

  await pool.query("UPDATE member_fitness_plans SET status = 'archived' WHERE organization_id = ? AND member_id = ? AND status = 'active'", [organizationId, memberId]);
  const res = await pool.query(
    `INSERT INTO member_fitness_plans (organization_id, member_id, trainer_user_id, goal, calories_target, protein_target_g, workout_plan, diet_plan, notes, status)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'active')`,
    [organizationId, memberId, trainerUserId, goal,
      data.caloriesTarget ? Number(data.caloriesTarget) : null,
      data.proteinTargetG ? Number(data.proteinTargetG) : null, workoutPlan, dietPlan, data.notes || null]
  );
  const { rows } = await pool.query("SELECT * FROM member_fitness_plans WHERE organization_id = ? AND id = ?", [organizationId, res.insertId]);
  return rows[0];
}

async function getMemberPortal(organizationId, userId) {
  const { rows: members } = await pool.query(
    "SELECT * FROM gym_members WHERE organization_id = ? AND user_id = ? LIMIT 1",
    [organizationId, userId]
  );
  if (!members.length) {
    return { linked: false, message: "Your account is not linked to a gym member profile yet. Ask the front desk to link your member ID." };
  }
  const member = members[0];
  const [subs, attendance, payments, plans, progress] = await Promise.all([
    pool.query(
      `SELECT id, plan_name_snapshot AS planName, price_amount_snapshot AS price, currency_code_snapshot AS currency,
              start_on AS startOn, end_on AS endOn, cancelled_at AS cancelledAt
       FROM member_subscriptions WHERE organization_id = ? AND member_id = ? ORDER BY end_on DESC LIMIT 5`,
      [organizationId, member.id]
    ),
    pool.query(
      "SELECT id, business_date AS date, checked_in_at AS checkedInAt, checked_out_at AS checkedOutAt FROM attendance_check_ins WHERE organization_id = ? AND member_id = ? ORDER BY checked_in_at DESC LIMIT 20",
      [organizationId, member.id]
    ),
    pool.query(
      `SELECT p.id, p.payment_date AS paymentDate, p.amount, p.payment_mode AS paymentMode, p.reference_number AS referenceNumber, v.voucher_number AS voucherNumber
       FROM accounting_payments p
       LEFT JOIN accounting_vouchers v ON v.transaction_id = p.receipt_transaction_id
       WHERE p.organization_id = ? AND p.member_id = ? ORDER BY p.payment_date DESC LIMIT 20`,
      [organizationId, member.id]
    ),
    pool.query(
      `SELECT p.*, u.display_name AS trainerName FROM member_fitness_plans p
       LEFT JOIN users u ON u.id = p.trainer_user_id
       WHERE p.organization_id = ? AND p.member_id = ? AND p.status = 'active' ORDER BY p.created_at DESC LIMIT 1`,
      [organizationId, member.id]
    ),
    pool.query(
      `SELECT id, log_date AS logDate, weight_kg AS weightKg, body_fat_pct AS bodyFatPct, bmi, notes
       FROM member_progress_logs
       WHERE organization_id = ? AND member_id = ?
       ORDER BY log_date DESC, id DESC LIMIT 20`,
      [organizationId, member.id]
    ),
  ]);

  return {
    linked: true,
    member: {
      id: member.id,
      memberNumber: member.member_number,
      fullName: `${member.first_name} ${member.last_name}`.trim(),
      email: member.email,
      phone: member.phone,
      status: member.status,
      joinedOn: member.joined_on,
    },
    subscription: subs.rows[0] || null,
    attendance: attendance.rows,
    payments: payments.rows,
    fitnessPlan: plans.rows[0] || null,
    progressLogs: progress.rows,
  };
}

async function getPosCatalog(organizationId) {
  const [items, locations, ledgers, members] = await Promise.all([
    pool.query(
      `SELECT p.id, p.sku, p.name, p.category, p.item_type AS itemType, p.unit, p.price,
              COALESCE(SUM(b.quantity), 0) AS stockQuantity
       FROM products p
       LEFT JOIN inventory_balances b ON b.organization_id = p.organization_id AND b.product_id = p.id
       WHERE p.organization_id = ? AND p.status = 'active'
       GROUP BY p.id ORDER BY p.item_type, p.name`,
      [organizationId]
    ),
    pool.query("SELECT id, code, name FROM inventory_locations WHERE organization_id = ? AND status = 'active' ORDER BY id", [organizationId]),
    pool.query("SELECT id, code, name, ledger_type FROM accounting_ledgers WHERE organization_id = ? AND ledger_type IN ('cash', 'bank') AND status = 'active' ORDER BY code", [organizationId]),
    pool.query("SELECT id, member_number, CONCAT(first_name, ' ', last_name) AS fullName FROM gym_members WHERE organization_id = ? AND status = 'active' ORDER BY id DESC LIMIT 100", [organizationId]),
  ]);
  return { items: items.rows, locations: locations.rows, ledgers: ledgers.rows, members: members.rows };
}

async function posSell({ organizationId, actorUserId, data, requestId }) {
  const linesInput = Array.isArray(data?.lines) ? data.lines : [];
  if (!linesInput.length) throw new ValidationError({ lines: ["Add at least one product or service."] });
  const paymentLedgerId = positiveInteger(data?.paymentLedgerId);
  if (!paymentLedgerId) throw new ValidationError({ paymentLedgerId: ["Select a cash or bank account."] });
  const locationId = positiveInteger(data?.locationId);
  const idempotencyKey = typeof data?.idempotencyKey === "string" && data.idempotencyKey.trim()
    ? data.idempotencyKey.trim()
    : `pos-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

  return withTransaction(async (db) => {
    await enforceActiveSubscription(organizationId, {}, db);
    const cash = await accountRepo.findLedger(organizationId, paymentLedgerId, db, true);
    if (!cash || !["cash", "bank"].includes(cash.ledger_type)) {
      throw new ValidationError({ paymentLedgerId: ["Select a valid cash or bank ledger."] });
    }
    const revRes = await db.query(
      "SELECT l.* FROM inventory_account_mappings m JOIN accounting_ledgers l ON l.organization_id = m.organization_id AND l.id = m.ledger_id WHERE m.organization_id = ? AND m.mapping_key = 'sales_revenue'",
      [organizationId]
    );
    const revenue = revRes.rows[0] || (await accountRepo.findSystemLedger(organizationId, "membership_revenue", db, true));
    if (!revenue) throw new ConflictError("Sales revenue ledger is not configured.");

    const cogsRes = await db.query(
      "SELECT l.* FROM inventory_account_mappings m JOIN accounting_ledgers l ON l.organization_id = m.organization_id AND l.id = m.ledger_id WHERE m.organization_id = ? AND m.mapping_key = 'cogs'",
      [organizationId]
    );
    const invRes = await db.query(
      "SELECT l.* FROM inventory_account_mappings m JOIN accounting_ledgers l ON l.organization_id = m.organization_id AND l.id = m.ledger_id WHERE m.organization_id = ? AND m.mapping_key = 'inventory_asset'",
      [organizationId]
    );

    let totalCents = 0;
    let costCents = 0;
    const resolved = [];

    for (const item of linesInput) {
      const qty = Number(item.quantity);
      if (!Number.isFinite(qty) || qty <= 0) throw new ValidationError({ lines: ["Quantity must be positive."] });
      const pRes = await db.query("SELECT * FROM products WHERE organization_id = ? AND id = ? AND status = 'active' FOR UPDATE", [organizationId, item.productId]);
      const p = pRes.rows[0];
      if (!p) throw new NotFoundError("Product or service not found.");

      const priceCents = toCents(p.price);
      totalCents += Math.round(qty * priceCents);
      let unitCost = 0;

      if ((p.item_type || "product") === "product") {
        if (!locationId) throw new ValidationError({ locationId: ["Select a stock location for physical products."] });
        const bRes = await db.query(
          "SELECT * FROM inventory_balances WHERE organization_id = ? AND location_id = ? AND product_id = ? FOR UPDATE",
          [organizationId, locationId, p.id]
        );
        const bal = bRes.rows[0];
        if (!bal || Number(bal.quantity) < qty) {
          throw new ConflictError(`Insufficient stock for ${p.name}.`);
        }
        unitCost = Number(bal.average_cost);
        costCents += Math.round(qty * unitCost * 100);
      }

      resolved.push({ p, qty, priceCents, unitCost });
    }

    const entries = [
      { ledgerId: cash.id, debit: fromCents(totalCents), credit: "0", description: "POS sale receipt" },
      { ledgerId: revenue.id, debit: "0", credit: fromCents(totalCents), description: "POS revenue" },
    ];
    if (costCents > 0 && cogsRes.rows[0] && invRes.rows[0]) {
      entries.push({ ledgerId: cogsRes.rows[0].id, debit: fromCents(costCents), credit: "0", description: "COGS" });
      entries.push({ ledgerId: invRes.rows[0].id, debit: "0", credit: fromCents(costCents), description: "Inventory out" });
    }

    const saleDate = new Date().toISOString().slice(0, 10);
    const posted = await accounting.postTransaction({
      organizationId,
      actorUserId,
      transactionDate: saleDate,
      description: `POS Sale (${resolved.map((r) => `${r.p.name} x${r.qty}`).join(", ")})`,
      transactionType: "retail_sale",
      voucherType: "RV",
      sourceType: "retail_sale",
      sourceId: "0",
      idempotencyKey,
      entries,
      db,
    });

    const saleNumber = `POS-${Date.now()}-${Math.random().toString(36).slice(2, 6).toUpperCase()}`;
    let fallbackLocId = locationId || (await db.query("SELECT id FROM inventory_locations WHERE organization_id = ? LIMIT 1", [organizationId])).rows[0]?.id;
    if (!fallbackLocId) {
      const locRes = await db.query("INSERT INTO inventory_locations (organization_id, code, name) VALUES (?, 'MAIN', 'Main Gym Floor')", [organizationId]);
      fallbackLocId = locRes.insertId;
    }
    const saleRes = await db.query(
      "INSERT INTO retail_sales (organization_id, sale_number, location_id, total, cost_total, transaction_id, idempotency_key, created_by_user_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
      [organizationId, saleNumber, fallbackLocId, fromCents(totalCents), fromCents(costCents), posted.transactionId, idempotencyKey, actorUserId]
    );
    const saleId = saleRes.insertId;
    await db.query("UPDATE accounting_transactions SET source_id = ? WHERE id = ?", [String(saleId), posted.transactionId]);

    for (const r of resolved) {
      if ((r.p.item_type || "product") === "product" && locationId) {
        await db.query(
          "UPDATE inventory_balances SET quantity = quantity - ? WHERE organization_id = ? AND location_id = ? AND product_id = ?",
          [r.qty, organizationId, locationId, r.p.id]
        );
        await db.query(
          "INSERT INTO inventory_movements (organization_id, location_id, product_id, movement_type, quantity_delta, unit_cost, source_type, source_id, created_by_user_id) VALUES (?, ?, ?, 'sale', ?, ?, 'retail_sale', ?, ?)",
          [organizationId, locationId, r.p.id, -r.qty, r.unitCost, saleId, actorUserId]
        );
      }
      await db.query(
        "INSERT INTO retail_sale_lines (organization_id, sale_id, product_id, quantity, unit_price, unit_cost, line_total) VALUES (?, ?, ?, ?, ?, ?, ?)",
        [organizationId, saleId, r.p.id, r.qty, fromCents(r.priceCents), r.unitCost, fromCents(Math.round(r.qty * r.priceCents))]
      );
    }

    await audit.record({ organizationId, actorUserId, eventType: "pos.sale_posted", metadata: { saleId, total: fromCents(totalCents) }, requestId }, db);

    return {
      id: saleId,
      saleNumber,
      voucherNumber: posted.voucherNumber,
      transactionId: posted.transactionId,
      saleDate,
      total: Number(fromCents(totalCents)),
      items: resolved.map((r) => ({ name: r.p.name, itemType: r.p.item_type || "product", quantity: r.qty, unitPrice: Number(fromCents(r.priceCents)), lineTotal: Number(fromCents(Math.round(r.qty * r.priceCents))) })),
    };
  });
}

async function getAlerts(organizationId) {
  const [expiring, lowStock, cleaning] = await Promise.all([
    pool.query(
      `SELECT m.id, m.member_number, CONCAT(m.first_name, ' ', m.last_name) AS fullName, m.phone,
              s.plan_name_snapshot AS planName, s.end_on AS endOn,
              DATEDIFF(s.end_on, UTC_DATE()) AS daysLeft
       FROM member_subscriptions s
       JOIN gym_members m ON m.organization_id = s.organization_id AND m.id = s.member_id
       WHERE s.organization_id = ? AND s.cancelled_at IS NULL AND s.end_on <= DATE_ADD(UTC_DATE(), INTERVAL 7 DAY)
       ORDER BY s.end_on ASC LIMIT 20`,
      [organizationId]
    ),
    pool.query(
      `SELECT p.id, p.name, p.sku, p.reorder_level, COALESCE(SUM(b.quantity), 0) AS stock
       FROM products p
       LEFT JOIN inventory_balances b ON b.organization_id = p.organization_id AND b.product_id = p.id
       WHERE p.organization_id = ? AND p.status = 'active' AND p.item_type = 'product'
       GROUP BY p.id HAVING stock <= p.reorder_level LIMIT 20`,
      [organizationId]
    ),
    pool.query(
      `SELECT COUNT(*) AS total, SUM(CASE WHEN status = 'completed' THEN 1 ELSE 0 END) AS completed
       FROM facility_cleaning_tasks WHERE organization_id = ? AND task_date = UTC_DATE()`,
      [organizationId]
    ),
  ]);
  return {
    expiringSubscriptions: expiring.rows,
    lowStockProducts: lowStock.rows,
    cleaningSummary: { total: Number(cleaning.rows[0]?.total || 0), completed: Number(cleaning.rows[0]?.completed || 0) },
  };
}

async function quickCheckIn({ organizationId, actorUserId, code, requestId }) {
  const raw = String(code || "").trim();
  if (!raw) throw new ValidationError({ code: ["Enter or scan a member number or ID."] });
  const numericMatch = raw.match(/^(?:MEM-)?0*(\d+)$/i);
  const memberIdHint = numericMatch ? Number(numericMatch[1]) : null;
  const { rows: members } = await pool.query(
    `SELECT id, member_number AS memberNumber, CONCAT(first_name, ' ', last_name) AS fullName, status
     FROM gym_members
     WHERE organization_id = ? AND (member_number = ? OR (? IS NOT NULL AND id = ?))
     LIMIT 1`,
    [organizationId, raw, memberIdHint, memberIdHint]
  );
  const member = members[0];
  if (!member) throw new NotFoundError("No matching member found for that code.");
  if (member.status !== "active") {
    throw new ConflictError(`Member ${member.fullName} is ${member.status} and cannot check in.`);
  }
  const { rows: subs } = await pool.query(
    `SELECT id, plan_name_snapshot AS planName, end_on AS endOn
     FROM member_subscriptions
     WHERE organization_id = ? AND member_id = ? AND cancelled_at IS NULL AND end_on >= UTC_DATE()
     ORDER BY end_on DESC LIMIT 1`,
    [organizationId, member.id]
  );
  const activeSub = subs[0];
  if (!activeSub) {
    throw new ConflictError(`Member ${member.fullName} (#${member.memberNumber}) has no active subscription.`);
  }
  return withTransaction(async (db) => {
    const { rows: existing } = await db.query(
      "SELECT id FROM attendance_check_ins WHERE organization_id = ? AND member_id = ? AND business_date = UTC_DATE() LIMIT 1",
      [organizationId, member.id]
    );
    if (existing.length) {
      throw new ConflictError(`${member.fullName} (#${member.memberNumber}) is already checked in today.`);
    }
    const { insertId } = await db.query(
      `INSERT INTO attendance_check_ins (organization_id, member_id, subscription_id, checked_in_by_user_id, business_date)
       VALUES (?, ?, ?, ?, UTC_DATE())`,
      [organizationId, member.id, activeSub.id, actorUserId]
    );
    await audit.record({
      organizationId,
      actorUserId,
      eventType: "attendance.checked_in",
      metadata: { memberId: member.id, checkInId: insertId, via: "quick_scan" },
      requestId,
    }, db);
    return { checkInId: insertId, member, subscription: activeSub };
  });
}

async function listProgressLogs(organizationId, memberId) {
  const params = [organizationId];
  let sql = `SELECT l.id, l.member_id AS memberId, l.log_date AS logDate, l.weight_kg AS weightKg,
                    l.body_fat_pct AS bodyFatPct, l.bmi, l.notes,
                    CONCAT(m.first_name, ' ', m.last_name) AS memberName, m.member_number AS memberNumber,
                    u.display_name AS trainerName
             FROM member_progress_logs l
             JOIN gym_members m ON m.organization_id = l.organization_id AND m.id = l.member_id
             LEFT JOIN users u ON u.id = l.recorded_by_user_id
             WHERE l.organization_id = ?`;
  if (memberId) {
    sql += " AND l.member_id = ?";
    params.push(positiveInteger(memberId));
  }
  sql += " ORDER BY l.log_date DESC, l.id DESC LIMIT 50";
  const { rows } = await pool.query(sql, params);
  return rows;
}

async function addProgressLog(organizationId, userId, data) {
  const memberId = positiveInteger(data?.memberId);
  if (!memberId) throw new ValidationError({ memberId: ["Select a member."] });
  const weightKg = Number(data?.weightKg);
  if (!Number.isFinite(weightKg) || weightKg <= 0 || weightKg > 400) {
    throw new ValidationError({ weightKg: ["Enter a valid weight in kg."] });
  }
  const bodyFatPct = data?.bodyFatPct !== undefined && data?.bodyFatPct !== "" && data?.bodyFatPct !== null ? Number(data.bodyFatPct) : null;
  const bmi = data?.bmi !== undefined && data?.bmi !== "" && data?.bmi !== null ? Number(data.bmi) : null;
  const logDate = typeof data?.logDate === "string" && /^\d{4}-\d{2}-\d{2}$/.test(data.logDate) ? data.logDate : new Date().toISOString().slice(0, 10);
  const notes = typeof data?.notes === "string" && data.notes.trim() ? data.notes.trim() : null;

  const { insertId } = await pool.query(
    `INSERT INTO member_progress_logs (organization_id, member_id, recorded_by_user_id, log_date, weight_kg, body_fat_pct, bmi, notes)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    [organizationId, memberId, userId, logDate, weightKg, bodyFatPct, bmi, notes]
  );
  const { rows } = await pool.query(
    `SELECT l.id, l.member_id AS memberId, l.log_date AS logDate, l.weight_kg AS weightKg,
            l.body_fat_pct AS bodyFatPct, l.bmi, l.notes,
            CONCAT(m.first_name, ' ', m.last_name) AS memberName, m.member_number AS memberNumber
     FROM member_progress_logs l
     JOIN gym_members m ON m.organization_id = l.organization_id AND m.id = l.member_id
     WHERE l.id = ? LIMIT 1`,
    [insertId]
  );
  return rows[0];
}

async function getCleanerShift(organizationId, userId) {
  const [todayRes, historyRes] = await Promise.all([
    pool.query(
      `SELECT id, shift_date AS shiftDate, clocked_in_at AS clockedInAt, clocked_out_at AS clockedOutAt
       FROM cleaner_shifts
       WHERE organization_id = ? AND user_id = ? AND shift_date = UTC_DATE()
       ORDER BY id DESC LIMIT 1`,
      [organizationId, userId]
    ),
    pool.query(
      `SELECT id, shift_date AS shiftDate, clocked_in_at AS clockedInAt, clocked_out_at AS clockedOutAt
       FROM cleaner_shifts
       WHERE organization_id = ? AND user_id = ?
       ORDER BY shift_date DESC, id DESC LIMIT 10`,
      [organizationId, userId]
    ),
  ]);
  return { today: todayRes.rows[0] || null, history: historyRes.rows };
}

async function toggleCleanerShift(organizationId, userId, action) {
  if (action === "clock_in") {
    const { rows: open } = await pool.query(
      "SELECT id FROM cleaner_shifts WHERE organization_id = ? AND user_id = ? AND shift_date = UTC_DATE() AND clocked_out_at IS NULL LIMIT 1",
      [organizationId, userId]
    );
    if (open.length) throw new ConflictError("You are already clocked in for today's shift.");
    await pool.query(
      "INSERT INTO cleaner_shifts (organization_id, user_id, shift_date, clocked_in_at) VALUES (?, ?, UTC_DATE(), CURRENT_TIMESTAMP(3))",
      [organizationId, userId]
    );
  } else if (action === "clock_out") {
    const { rows: open } = await pool.query(
      "SELECT id FROM cleaner_shifts WHERE organization_id = ? AND user_id = ? AND shift_date = UTC_DATE() AND clocked_out_at IS NULL ORDER BY id DESC LIMIT 1",
      [organizationId, userId]
    );
    if (!open.length) throw new ConflictError("No active shift found to clock out from.");
    await pool.query(
      "UPDATE cleaner_shifts SET clocked_out_at = CURRENT_TIMESTAMP(3) WHERE id = ?",
      [open[0].id]
    );
  } else {
    throw new ValidationError({ action: ["Action must be clock_in or clock_out."] });
  }
  return getCleanerShift(organizationId, userId);
}

module.exports = {
  enforceActiveSubscription,
  signupGym,
  getSaasPlan,
  upgradeSaasPlan,
  renewSaasPlan,
  cancelSaasPlan,
  hireStaff,
  createMemberPortalAccount,
  listCleaningTasks,
  addCleaningTask,
  updateCleaningTask,
  listFitnessPlans,
  createFitnessPlan,
  getMemberPortal,
  getPosCatalog,
  posSell,
  getAlerts,
  quickCheckIn,
  listProgressLogs,
  addProgressLog,
  getCleanerShift,
  toggleCleanerShift,
};

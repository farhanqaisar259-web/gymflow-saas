const express = require("express");
const requireAuth = require("../../middleware/authenticate");
const requireCsrf = require("../../middleware/csrf");
const requireOrganization = require("../../middleware/require-organization");
const requirePermission = require("../../middleware/require-permission");
const { sendData } = require("../../shared/responses");
const { positiveInteger } = require("../../shared/validation");
const { ValidationError } = require("../../shared/errors");
const persistentRateLimit = require("../../middleware/persistent-rate-limit");
const service = require("./saas.service");
const billing = require("./saas.billing");

const router = express.Router();

// Public SaaS Gym Owner Signup
router.post("/signup", persistentRateLimit({ windowMs: 60 * 60 * 1000, limit: 5 }), async (req, res, next) => {
  try {
    const data = await service.signupGym(req.body);
    return sendData(res, data, 201);
  } catch (err) {
    return next(err);
  }
});

// Authenticated + Organization-scoped routes
router.use(requireAuth, requireOrganization);

router.get("/plan", async (req, res, next) => {
  try {
    return sendData(res, await service.getSaasPlan(req.organization.id));
  } catch (err) {
    return next(err);
  }
});

router.post("/upgrade", requireCsrf, requirePermission("roles.read"), async (req, res, next) => {
  try {
    return sendData(res, await service.upgradeSaasPlan(req.organization.id, req.body?.plan));
  } catch (err) {
    return next(err);
  }
});

router.post("/renew", requireCsrf, requirePermission("roles.read"), async (req, res, next) => {
  try {
    return sendData(res, await service.renewSaasPlan(req.organization.id));
  } catch (err) {
    return next(err);
  }
});

router.post("/cancel", requireCsrf, requirePermission("roles.read"), async (req, res, next) => {
  try {
    return sendData(res, await service.cancelSaasPlan(req.organization.id));
  } catch (err) {
    return next(err);
  }
});

async function webhook(req, res, next) {
  try {
    await billing.handleWebhook(req.body, req.get("x-sfpy-signature"));
    return res.status(200).send("OK");
  } catch (error) {
    return next(error);
  }
}

router.get("/alerts", async (req, res, next) => {
  try {
    return sendData(res, await service.getAlerts(req.organization.id));
  } catch (err) {
    return next(err);
  }
});

router.post("/hire-staff", requireCsrf, requirePermission("users.create"), async (req, res, next) => {
  try {
    const result = await service.hireStaff({
      organizationId: req.organization.id,
      actorUserId: req.user.id,
      data: req.body,
      requestId: res.locals.requestId,
    });
    return sendData(res, result, 201);
  } catch (err) {
    return next(err);
  }
});

router.post("/member-portal-account", requireCsrf, requirePermission("members.create"), async (req, res, next) => {
  try {
    const result = await service.createMemberPortalAccount({
      organizationId: req.organization.id,
      actorUserId: req.user.id,
      data: req.body,
      requestId: res.locals.requestId,
    });
    return sendData(res, result, 201);
  } catch (err) {
    return next(err);
  }
});

// Cleaner Workspace
router.get("/cleaning-tasks", requirePermission("cleaner.tasks.read"), async (req, res, next) => {
  try {
    return sendData(res, await service.listCleaningTasks(req.organization.id, req.query.date));
  } catch (err) {
    return next(err);
  }
});

router.post("/cleaning-tasks", requireCsrf, requirePermission("cleaner.tasks.manage"), async (req, res, next) => {
  try {
    return sendData(res, await service.addCleaningTask(req.organization.id, req.body), 201);
  } catch (err) {
    return next(err);
  }
});

router.patch("/cleaning-tasks/:taskId", requireCsrf, requirePermission("cleaner.tasks.manage"), async (req, res, next) => {
  try {
    const taskId = positiveInteger(req.params.taskId);
    if (!taskId) throw new ValidationError({ taskId: ["Invalid task ID."] });
    return sendData(res, await service.updateCleaningTask(req.organization.id, taskId, req.user.id, req.body));
  } catch (err) {
    return next(err);
  }
});

// Trainer Fitness Plans
router.get("/fitness-plans", requirePermission("trainers.read"), async (req, res, next) => {
  try {
    const memberId = req.query.memberId ? positiveInteger(req.query.memberId) : null;
    if (req.query.memberId && !memberId) throw new ValidationError({ memberId: ["Invalid member ID."] });
    return sendData(res, await service.listFitnessPlans(req.organization.id, memberId));
  } catch (err) {
    return next(err);
  }
});

router.post("/fitness-plans", requireCsrf, requirePermission("trainer.plans.manage"), async (req, res, next) => {
  try {
    return sendData(res, await service.createFitnessPlan(req.organization.id, req.user.id, req.body), 201);
  } catch (err) {
    return next(err);
  }
});

// Member Portal
router.get("/member-portal", async (req, res, next) => {
  try {
    return sendData(res, await service.getMemberPortal(req.organization.id, req.user.id));
  } catch (err) {
    return next(err);
  }
});

// Fast Retail & Service POS
router.get("/pos/catalog", requirePermission("retail.read"), async (req, res, next) => {
  try {
    return sendData(res, await service.getPosCatalog(req.organization.id));
  } catch (err) {
    return next(err);
  }
});

router.post("/pos/sell", requireCsrf, requirePermission("retail.sell"), async (req, res, next) => {
  try {
    const result = await service.posSell({
      organizationId: req.organization.id,
      actorUserId: req.user.id,
      data: req.body,
      requestId: res.locals.requestId,
    });
    return sendData(res, result, 201);
  } catch (err) {
    return next(err);
  }
});

// Quick Scan / Member-Number Check-In
router.post("/quick-checkin", requireCsrf, requirePermission("attendance.check_in"), async (req, res, next) => {
  try {
    const result = await service.quickCheckIn({
      organizationId: req.organization.id,
      actorUserId: req.user.id,
      code: req.body?.code,
      requestId: res.locals.requestId,
    });
    return sendData(res, result, 201);
  } catch (err) {
    return next(err);
  }
});

// Trainer Progress Logs
router.get("/progress-logs", requirePermission("trainers.read"), async (req, res, next) => {
  try {
    return sendData(res, await service.listProgressLogs(req.organization.id, req.query.memberId));
  } catch (err) {
    return next(err);
  }
});

router.post("/progress-logs", requireCsrf, requirePermission("trainer.plans.manage"), async (req, res, next) => {
  try {
    return sendData(res, await service.addProgressLog(req.organization.id, req.user.id, req.body), 201);
  } catch (err) {
    return next(err);
  }
});

// Cleaner Shift Clock-In / Clock-Out
router.get("/cleaner-shift", requirePermission("cleaner.tasks.read"), async (req, res, next) => {
  try {
    return sendData(res, await service.getCleanerShift(req.organization.id, req.user.id));
  } catch (err) {
    return next(err);
  }
});

router.post("/cleaner-shift", requireCsrf, requirePermission("cleaner.tasks.manage"), async (req, res, next) => {
  try {
    return sendData(res, await service.toggleCleanerShift(req.organization.id, req.user.id, req.body?.action), 201);
  } catch (err) {
    return next(err);
  }
});

module.exports = router;
module.exports.webhook = webhook;

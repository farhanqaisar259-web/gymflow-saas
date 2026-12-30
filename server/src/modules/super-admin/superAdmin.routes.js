const express = require("express");
const requireAuth = require("../../middleware/authenticate");
const requireCsrf = require("../../middleware/csrf");
const { AuthorizationError } = require("../../shared/errors");
const { sendData } = require("../../shared/responses");
const { positiveInteger } = require("../../shared/validation");
const service = require("./superAdmin.service");

const router = express.Router();

function requireSuperAdmin(req, _res, next) {
  if (!req.user?.isSuperAdmin) {
    return next(new AuthorizationError("Super Admin access required."));
  }
  return next();
}

router.use(requireAuth, requireSuperAdmin);

router.get("/overview", async (_req, res, next) => {
  try {
    return sendData(res, await service.getOverview());
  } catch (err) {
    return next(err);
  }
});

router.post("/organizations", requireCsrf, async (req, res, next) => {
  try {
    return sendData(res, await service.onboardGym(req.body), 201);
  } catch (err) {
    return next(err);
  }
});

router.patch("/organizations/:id", requireCsrf, async (req, res, next) => {
  try {
    const id = positiveInteger(req.params.id, "organizationId");
    return sendData(res, await service.updateOrganization(id, req.body));
  } catch (err) {
    return next(err);
  }
});

router.get("/users", async (_req, res, next) => {
  try {
    return sendData(res, await service.listUsers());
  } catch (err) {
    return next(err);
  }
});

router.patch("/users/:id", requireCsrf, async (req, res, next) => {
  try {
    const id = positiveInteger(req.params.id, "userId");
    return sendData(res, await service.updateUserStatus(id, req.user.id, req.body?.status));
  } catch (err) {
    return next(err);
  }
});

module.exports = router;

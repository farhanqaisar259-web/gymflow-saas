const express = require("express");
const authenticate = require("../../middleware/authenticate");
const csrf = require("../../middleware/csrf");
const requirePermission = require("../../middleware/require-permission");
const validate = require("../../middleware/validate");
const controller = require("./plans.controller");
const validation = require("./plans.validation");

const router = express.Router();
router.use(authenticate);
router.get("/", requirePermission("membership_plans.read"), validate(validation.validateList), controller.list);
router.get("/:planId", requirePermission("membership_plans.read"), validate(validation.validatePlanId), controller.show);
router.post("/", csrf, requirePermission("membership_plans.create"), validate(validation.validateBody), controller.create);
router.put("/:planId", csrf, requirePermission("membership_plans.update"), validate(validation.validateUpdate), controller.update);
router.patch("/:planId/status", csrf, requirePermission("membership_plans.status.manage"), validate(validation.validateStatus), controller.updateStatus);

module.exports = router;

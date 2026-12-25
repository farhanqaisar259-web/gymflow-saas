const express = require("express");
const authenticate = require("../../middleware/authenticate");
const csrf = require("../../middleware/csrf");
const requirePermission = require("../../middleware/require-permission");
const validate = require("../../middleware/validate");
const controller = require("./users.controller");
const validation = require("./users.validation");

const router = express.Router();
router.use(authenticate);
router.get("/", requirePermission("users.read"), validate(validation.validateList), controller.list);
router.get("/roles", requirePermission("users.read"), controller.roles);
router.get("/:membershipId", requirePermission("users.read"),
  validate(validation.validateMembership), controller.show);
router.post("/", csrf, requirePermission("users.create"), validate(validation.validateCreate), controller.create);
router.patch("/:membershipId", csrf, requirePermission("users.update"), validate(validation.validateUpdate), controller.update);
router.patch("/:membershipId/status", csrf, requirePermission("users.status.manage"), validate(validation.validateStatus), controller.updateStatus);
router.patch("/:membershipId/role", csrf, requirePermission("users.roles.manage"), validate(validation.validateRole), controller.updateRole);
router.patch("/:membershipId/password", csrf, requirePermission("users.password_reset"), validate(validation.validatePasswordReset), controller.resetPassword);

module.exports = router;

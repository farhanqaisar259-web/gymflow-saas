const express = require("express");
const authenticate = require("../../middleware/authenticate");
const csrf = require("../../middleware/csrf");
const requirePermission = require("../../middleware/require-permission");
const validate = require("../../middleware/validate");
const controller = require("./subscriptions.controller");
const validation = require("./subscriptions.validation");

const router = express.Router({ mergeParams: true });
router.use(authenticate);
router.get("/", requirePermission("subscriptions.read"), validate(validation.validateList), controller.list);
router.get("/:subscriptionId", requirePermission("subscriptions.read"), validate(validation.validateDetail), controller.show);
router.post("/", csrf, requirePermission("subscriptions.create"), validate(validation.validateAssign), controller.assign);
router.post("/:subscriptionId/renew", csrf, requirePermission("subscriptions.renew"), validate(validation.validateRenew), controller.renew);
router.post("/:subscriptionId/cancel", csrf, requirePermission("subscriptions.cancel"), validate(validation.validateDetail), controller.cancel);

module.exports = router;

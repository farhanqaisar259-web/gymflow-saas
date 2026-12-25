const express = require("express");
const authenticate = require("../../middleware/authenticate");
const csrf = require("../../middleware/csrf");
const requirePermission = require("../../middleware/require-permission");
const validate = require("../../middleware/validate");
const controller = require("./admissions.controller");
const validation = require("./admissions.validation");

const router = express.Router();
router.use(authenticate);
router.get("/", requirePermission("admissions.view"), validate(validation.validateList), controller.list);
router.get("/:admissionId", requirePermission("admissions.view"), validate(validation.validateId), controller.show);
router.post("/", csrf, requirePermission("admissions.create"), validate(validation.validateCreate), controller.create);
router.post("/:admissionId/cancel", csrf, requirePermission("admissions.cancel"),
  validate(validation.validateCancel), controller.cancel);
module.exports = router;

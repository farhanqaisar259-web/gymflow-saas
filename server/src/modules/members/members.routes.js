const express = require("express");
const authenticate = require("../../middleware/authenticate");
const csrf = require("../../middleware/csrf");
const requirePermission = require("../../middleware/require-permission");
const validate = require("../../middleware/validate");
const controller = require("./members.controller");
const validation = require("./members.validation");

const router = express.Router();

router.use(authenticate);
router.get("/", requirePermission("members.read"), validate(validation.validateList), controller.list);
router.get(
  "/:memberId",
  requirePermission("members.read"),
  validate(validation.validateMemberId),
  controller.show
);
router.post(
  "/",
  csrf,
  requirePermission("members.create"),
  validate(validation.validateCreate),
  controller.create
);
router.put(
  "/:memberId",
  csrf,
  requirePermission("members.update"),
  validate(validation.validateUpdate),
  controller.update
);
router.patch(
  "/:memberId/status",
  csrf,
  requirePermission("members.status.manage"),
  validate(validation.validateStatus),
  controller.updateStatus
);
router.post(
  "/:memberId/archive",
  csrf,
  requirePermission("members.archive"),
  validate(validation.validateMemberId),
  controller.archive
);

module.exports = router;

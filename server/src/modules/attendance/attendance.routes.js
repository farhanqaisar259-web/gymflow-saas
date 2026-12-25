const express = require("express");
const authenticate = require("../../middleware/authenticate");
const csrf = require("../../middleware/csrf");
const requirePermission = require("../../middleware/require-permission");
const validate = require("../../middleware/validate");
const controller = require("./attendance.controller");
const validation = require("./attendance.validation");

const router = express.Router();
router.use(authenticate);
router.get("/analytics", requirePermission("attendance.read"),
  validate(validation.validateAnalytics), controller.analytics);
router.get("/reports/export.csv", requirePermission("attendance.read"),
  validate(validation.validateExport), controller.exportCsv);
router.get("/reports", requirePermission("attendance.read"),
  validate(validation.validateReport), controller.report);
router.get("/members", requirePermission("attendance.read"),
  validate(validation.validateSearch), controller.searchMembers);
router.get("/members/:memberId/eligibility", requirePermission("attendance.read"),
  validate(validation.validateMember), controller.eligibility);
router.get("/members/:memberId/history", requirePermission("attendance.read"),
  validate(validation.validateHistory), controller.history);
router.get("/check-ins", requirePermission("attendance.read"),
  validate(validation.validateList), controller.list);
router.get("/check-ins/:checkInId", requirePermission("attendance.read"),
  validate(validation.validateRecord), controller.show);
router.post("/check-ins", csrf, requirePermission("attendance.check_in"),
  validate(validation.validateCheckIn), controller.checkIn);
router.post("/check-ins/:checkInId/check-out", csrf, requirePermission("attendance.check_out"),
  validate(validation.validateRecord), controller.checkOut);
router.patch("/check-ins/:checkInId/correction", csrf, requirePermission("attendance.correct"),
  controller.correct);

module.exports = router;

const express = require("express");
const authenticate = require("../../middleware/authenticate");
const csrf = require("../../middleware/csrf");
const requirePermission = require("../../middleware/require-permission");
const validate = require("../../middleware/validate");
const controller = require("./roles.controller");
const validation = require("./roles.validation");

const router = express.Router();
router.use(authenticate);
router.get("/", requirePermission("roles.read"), controller.list);
router.get("/catalog", requirePermission("roles.read"), controller.catalog);
router.get("/:roleId/permissions", requirePermission("roles.read"),
  validate(validation.validateRoleId), controller.permissions);
router.post("/", csrf, requirePermission("roles.create"),
  validate(validation.validateCreate), controller.create);
router.patch("/:roleId", csrf, requirePermission("roles.update"),
  validate(validation.validateUpdate), controller.update);
router.delete("/:roleId", csrf, requirePermission("roles.delete"),
  validate(validation.validateRoleId), controller.remove);
router.put("/:roleId/permissions", csrf, requirePermission("roles.permissions_manage"),
  validate(validation.validatePermissions), controller.updatePermissions);

module.exports = router;

const express = require("express");
const authenticate = require("../../middleware/authenticate");
const csrf = require("../../middleware/csrf");
const requirePermission = require("../../middleware/require-permission");
const validate = require("../../middleware/validate");
const controller = require("./products.controller");
const validation = require("./products.validation");

const router = express.Router();

router.use(authenticate);
router.get("/", requirePermission("products.read"), validate(validation.validateList), controller.list);
router.post("/", csrf, requirePermission("products.create"), validate(validation.validateCreate), controller.create);
router.put("/:id", csrf, requirePermission("products.update"), validate(validation.validateUpdate), controller.update);
router.delete("/:id", csrf, requirePermission("products.delete"), validate(validation.validateDelete), controller.remove);

module.exports = router;

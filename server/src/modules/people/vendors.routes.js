const express = require("express");
const authenticate = require("../../middleware/authenticate");
const csrfProtection = require("../../middleware/csrf");
const requirePermission = require("../../middleware/require-permission");
const controller = require("./people.controller");

const router = express.Router();

router.use(authenticate);

router.get("/", requirePermission("vendors.read"), controller.listVendors);
router.post("/", csrfProtection, requirePermission("vendors.create"), controller.createVendor);

module.exports = router;

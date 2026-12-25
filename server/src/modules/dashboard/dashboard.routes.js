const express = require("express");
const authenticate = require("../../middleware/authenticate");
const requireOrganization = require("../../middleware/require-organization");
const controller = require("./dashboard.controller");

const router = express.Router();

router.get("/", authenticate, requireOrganization, controller.show);

module.exports = router;

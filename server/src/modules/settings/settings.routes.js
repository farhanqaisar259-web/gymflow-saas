const express = require("express");
const authenticate = require("../../middleware/authenticate");
const requireOrganization = require("../../middleware/require-organization");
const requirePermission = require("../../middleware/require-permission");
const csrf = require("../../middleware/csrf");
const { sendData } = require("../../shared/responses");
const appearance = require("./appearance.service");

const router = express.Router();
router.use(authenticate, requireOrganization);
router.get("/appearance", async (req, res) => sendData(res, await appearance.get({ organizationId: req.organization.id })));
router.put("/appearance", csrf, requirePermission("settings.appearance.manage"), async (req, res) =>
  sendData(res, await appearance.update({ organizationId: req.organization.id, actorUserId: req.user.id,
    data: req.body, requestId: res.locals.requestId })));
router.delete("/appearance", csrf, requirePermission("settings.appearance.manage"), async (req, res) =>
  sendData(res, await appearance.reset({ organizationId: req.organization.id, actorUserId: req.user.id,
    requestId: res.locals.requestId })));

module.exports = router;

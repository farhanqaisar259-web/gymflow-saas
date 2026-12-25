const express = require("express");
const authenticate = require("../../middleware/authenticate");
const csrf = require("../../middleware/csrf");
const requireOrganization = require("../../middleware/require-organization");
const validate = require("../../middleware/validate");
const controller = require("./game-results.controller");
const validation = require("./game-results.validation");

const router = express.Router();
router.use(authenticate);
router.get("/leaderboard", requireOrganization,
  validate(validation.validateLeaderboard), controller.leaderboard);
router.post("/results", csrf, requireOrganization,
  validate(validation.validateCreate), controller.create);

module.exports = router;

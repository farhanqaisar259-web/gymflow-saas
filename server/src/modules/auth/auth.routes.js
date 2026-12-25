const express = require("express");
const authenticate = require("../../middleware/authenticate");
const csrf = require("../../middleware/csrf");
const validate = require("../../middleware/validate");
const rateLimit = require("../../middleware/rate-limit");
const controller = require("./auth.controller");
const { validateLogin, validateChangePassword, validateProfile } = require("./auth.validation");

const router = express.Router();
const loginRateLimit = rateLimit({ windowMs: 15 * 60 * 1000, limit: 10 });
router.post("/login", loginRateLimit, validate(validateLogin), controller.login);
router.get("/me", authenticate, controller.me);
router.post("/logout", authenticate, csrf, controller.logout);
router.patch("/profile", authenticate, csrf, validate(validateProfile), controller.updateProfile);
router.post(
  "/change-password",
  authenticate,
  csrf,
  validate(validateChangePassword),
  controller.changePassword
);

module.exports = router;

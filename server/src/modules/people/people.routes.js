const express = require("express");
const authenticate = require("../../middleware/authenticate");
const csrfProtection = require("../../middleware/csrf");
const requirePermission = require("../../middleware/require-permission");
const controller = require("./people.controller");

const router = express.Router();

router.use(authenticate);

// People routes
router.get("/", requirePermission("people.read"), controller.listPeople);
router.get("/:personId", requirePermission("people.read"), controller.getPerson);
router.post("/", csrfProtection, requirePermission("people.create"), controller.createPerson);
router.put("/:personId", csrfProtection, requirePermission("people.update"), controller.updatePerson);
router.post("/:personId/profiles", csrfProtection, requirePermission("people.create"), controller.addProfileToPerson);

module.exports = router;

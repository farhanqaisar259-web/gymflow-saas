const express = require("express");
const authenticate = require("../../middleware/authenticate");
const csrf = require("../../middleware/csrf");
const rateLimit = require("../../middleware/rate-limit");
const requireOrganization = require("../../middleware/require-organization");
const validate = require("../../middleware/validate");
const controller = require("./ai.controller");
const validation = require("./ai.validation");
const config = require("../../config/env");

const router = express.Router();
const messageRateLimit = rateLimit({ windowMs: 60000, limit: 30 });
const actionRateLimit = rateLimit({ windowMs: 60000, limit: 10 });
const voiceSessionRateLimit = rateLimit({
  windowMs: 60000, limit: config.ai.voiceSessionRateLimit,
});
const mediaRateLimit = rateLimit({
  windowMs: 60000, limit: config.ai.mediaRateLimit,
});

router.use(authenticate, requireOrganization);
router.get("/providers", controller.listProviders);
router.post("/actions/:approvalId/confirm", csrf, actionRateLimit,
  validate(validation.validateActionApproval), controller.confirmAction);
router.post("/actions/:approvalId/reject", csrf, actionRateLimit,
  validate(validation.validateActionApproval), controller.rejectAction);
router.get("/conversations", validate(validation.validateList), controller.list);
router.post("/conversations", csrf, validate(validation.validateCreate), controller.create);
router.get("/conversations/:conversationId",
  validate(validation.validateConversation), controller.get);
router.patch("/conversations/:conversationId", csrf,
  validate(validation.validateRename), controller.rename);
router.delete("/conversations/:conversationId", csrf,
  validate(validation.validateConversation), controller.remove);
router.post("/conversations/:conversationId/messages", csrf, messageRateLimit,
  validate(validation.validateMessage), controller.sendMessage);
router.post("/conversations/:conversationId/messages/stream", csrf, messageRateLimit,
  validate(validation.validateMessage), controller.streamMessage);
router.post("/voice/session", csrf, voiceSessionRateLimit,
  validate(validation.validateVoiceSession), controller.createVoiceSession);
router.post("/video/session", csrf, voiceSessionRateLimit,
  validate(validation.validateVideoSession), controller.createVideoSession);
router.delete("/voice/session/:sessionId", csrf,
  validate(validation.validateVoiceSessionEnd), controller.endVoiceSession);
router.post("/conversations/:conversationId/voice/turns", csrf, messageRateLimit,
  validate(validation.validateVoiceTurn), controller.persistVoiceTurn);
router.post("/media", csrf, mediaRateLimit,
  validate(validation.validateMediaGeneration), controller.generateMedia);
router.post("/media/stream", csrf, mediaRateLimit,
  validate(validation.validateMediaGeneration), controller.streamMedia);

router.get("/memories", validate(validation.validateMemoryList), controller.listMemories);
router.post("/memories", csrf, validate(validation.validateMemoryCreate), controller.createMemory);
router.put("/memories/:memoryId", csrf, validate(validation.validateMemoryUpdate), controller.updateMemory);
router.delete("/memories/:memoryId", csrf, validate(validation.validateMemoryDelete), controller.deleteMemory);
router.delete("/memories", csrf, controller.clearMemories);

module.exports = router;

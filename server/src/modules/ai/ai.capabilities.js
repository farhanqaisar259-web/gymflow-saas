const AI_CAPABILITIES = Object.freeze({
  chat: Object.freeze({ key: "chat", enabled: true }),
  agent: Object.freeze({ key: "agent", enabled: true }),
  coach: Object.freeze({ key: "coach", enabled: false }),
  research: Object.freeze({ key: "research", enabled: true }),
  vision: Object.freeze({ key: "vision", enabled: true }),
  voice: Object.freeze({ key: "voice", enabled: true }),
  video: Object.freeze({ key: "video", enabled: true }),
  studio: Object.freeze({ key: "studio", enabled: true }),
});

module.exports = { AI_CAPABILITIES };

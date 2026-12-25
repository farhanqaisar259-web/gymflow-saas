const { createHash } = require("node:crypto");
const config = require("../../config/env");
const { AppError } = require("../../shared/errors");

const REALTIME_CALLS_URL = "https://api.openai.com/v1/realtime/calls";
const MAX_SDP_ANSWER_LENGTH = 65536;

function unavailable() {
  return new AppError({
    status: 503,
    code: "AI_VOICE_UNAVAILABLE",
    message: "GymFlow AI voice is temporarily unavailable. Please try again.",
  });
}

function buildRealtimeSession({ model, transcriptionModel, voice, instructions,
  expiresAtSeconds }) {
  return {
    type: "realtime",
    model,
    output_modalities: ["audio"],
    instructions,
    audio: {
      input: {
        transcription: { model: transcriptionModel },
        turn_detection: {
          type: "server_vad",
          create_response: true,
          interrupt_response: true,
        },
      },
      output: { voice },
    },
    tools: [],
    tool_choice: "none",
    ...(expiresAtSeconds ? { expires_at: expiresAtSeconds } : {}),
  };
}

function safetyIdentifier(organizationId, userId) {
  return createHash("sha256").update(`${organizationId}:${userId}`).digest("hex");
}

function createVoiceProvider(options = {}) {
  const apiKey = options.apiKey ?? config.ai.apiKey;
  const model = options.model || config.ai.realtimeModel;
  const transcriptionModel = options.transcriptionModel ||
    config.ai.realtimeTranscriptionModel;
  const voice = options.voice || config.ai.realtimeVoice;
  const fetchImpl = options.fetchImpl || globalThis.fetch;

  async function createSession({ sdp, instructions, organizationId, userId,
    expiresAtSeconds }) {
    if (!apiKey || typeof fetchImpl !== "function") throw unavailable();
    const form = new FormData();
    form.set("sdp", sdp);
    form.set("session", JSON.stringify(buildRealtimeSession({
      model, transcriptionModel, voice, instructions, expiresAtSeconds,
    })));
    try {
      const response = await fetchImpl(REALTIME_CALLS_URL, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${apiKey}`,
          "OpenAI-Safety-Identifier": safetyIdentifier(organizationId, userId),
        },
        body: form,
        signal: AbortSignal.timeout(15000),
      });
      const answer = await response.text();
      if (!response.ok || !answer || answer.length > MAX_SDP_ANSWER_LENGTH ||
          !answer.trimStart().startsWith("v=0")) throw unavailable();
      return { sdp: answer, model, voice };
    } catch (error) {
      if (error?.code === "AI_VOICE_UNAVAILABLE") throw error;
      throw unavailable();
    }
  }

  return { createSession };
}

module.exports = createVoiceProvider();
module.exports.createVoiceProvider = createVoiceProvider;
module.exports.buildRealtimeSession = buildRealtimeSession;
module.exports.safetyIdentifier = safetyIdentifier;
module.exports.REALTIME_CALLS_URL = REALTIME_CALLS_URL;

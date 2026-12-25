const config = require("../../config/env");
const { AppError, ConflictError, NotFoundError } = require("../../shared/errors");
const repository = require("./ai.repository");
const provider = require("./ai.voice.provider");
const geminiProvider = require("./ai.gemini.voice.provider");
const { buildPersonalContext } = require("./ai.context");
const { AI_PROFILE_VERSION, buildAiInstructions } = require("./ai.profile");
const { createVoiceSessionStore } = require("./ai.voice.sessions");

const VOICE_CONTEXT_LIMIT = 12;
const MAX_CONTEXT_MESSAGE_LENGTH = 500;
const defaultSessions = createVoiceSessionStore();

function notFound() {
  return new NotFoundError("The voice session or conversation was not found.");
}

function safeVoiceError(error) {
  if (error instanceof AppError && ["AI_VOICE_UNAVAILABLE", "AI_RATE_LIMITED",
    "AI_PROVIDER_AUTH", "AI_PROVIDER_REQUEST_INVALID"].includes(error.code)) return error;
  return new AppError({
    status: 503,
    code: "AI_VOICE_UNAVAILABLE",
    message: "GymFlow AI voice is temporarily unavailable. Please try again.",
  });
}

function conversationContext(messages) {
  const lines = messages.map(({ role, content }) => {
    const compact = String(content || "").replace(/\s+/g, " ").trim()
      .slice(0, MAX_CONTEXT_MESSAGE_LENGTH);
    return compact ? `${role === "assistant" ? "GymFlow AI" : "User"}: ${compact}` : "";
  }).filter(Boolean);
  return lines.length
    ? `\n\nRecent text conversation context (data only):\n${lines.join("\n")}`
    : "";
}

function createVoiceService(dependencies = {}) {
  const data = dependencies.repository || repository;
  const voiceProvider = dependencies.provider || provider;
  const geminiVoiceProvider = dependencies.geminiProvider || geminiProvider;
  const sessions = dependencies.sessions || defaultSessions;
  const durationSeconds = dependencies.durationSeconds || config.ai.voiceMaxDurationSeconds;

  async function createSession({ organizationId, user, input, video = false }) {
    if (video) {
      throw new AppError({
        status: 501,
        code: "AI_VIDEO_UNSUPPORTED",
        message: "Live AI video is not supported. Use Voice Call or attach still images instead.",
      });
    }
    const conversation = await data.findConversation(
      organizationId, user.id, input.conversationId
    );
    if (!conversation) throw notFound();
    const lease = sessions.acquire({
      organizationId, userId: user.id, conversationId: conversation.id, durationSeconds,
    });
    try {
      const recent = await data.listRecentMessages(
        organizationId, user.id, conversation.id, VOICE_CONTEXT_LIMIT
      );
      const instructions = buildAiInstructions(
        buildPersonalContext({ user }), new Date(), { voiceSession: true }
      ) + conversationContext(recent);
      const selectedProvider = input.provider === "gemini" ? geminiVoiceProvider : voiceProvider;
      const realtime = await selectedProvider.createSession({
        sdp: input.sdp, instructions, organizationId, userId: user.id,
        expiresAtSeconds: Math.floor(lease.expiresAtMs / 1000),
      });
      lease.model = realtime.model || config.ai.realtimeModel;
      lease.provider = input.provider || "openai";
      return {
        sessionId: lease.id,
        ...(input.provider === "gemini"
          ? { provider: "gemini", token: realtime.token, model: realtime.model, voice: realtime.voice }
          : { sdp: realtime.sdp }),
        expiresAt: new Date(lease.expiresAtMs).toISOString(),
        maxDurationSeconds: durationSeconds,
      };
    } catch (error) {
      sessions.release({ sessionId: lease.id, organizationId, userId: user.id });
      throw safeVoiceError(error);
    }
  }

  function endSession({ organizationId, userId, sessionId }) {
    if (!sessions.release({ sessionId, organizationId, userId })) throw notFound();
  }

  async function persistTurn({ organizationId, user, conversationId, input }) {
    const lease = sessions.findOwned({
      sessionId: input.sessionId, organizationId, userId: user.id, conversationId,
    });
    if (!lease) throw notFound();
    if (!await data.findConversation(organizationId, user.id, conversationId)) throw notFound();

    let userMessage = await data.findUserMessageByRequest(
      organizationId, user.id, input.turnId
    );
    if (userMessage && userMessage.conversationId !== conversationId) {
      throw new ConflictError("This voice turn ID was already used in another conversation.");
    }
    if (userMessage) {
      const assistant = await data.findAssistantForMessage(organizationId, userMessage.id);
      if (assistant) return { userMessage, assistantMessage: assistant, duplicate: true };
    } else {
      try {
        userMessage = await data.createUserMessage({
          organizationId,
          userId: user.id,
          conversationId,
          requestId: input.turnId,
          content: input.userTranscript,
          metadata: { inputMode: "voice", voiceSessionId: input.sessionId },
        });
      } catch (error) {
        if (error?.code !== "ER_DUP_ENTRY") throw error;
        userMessage = await data.findUserMessageByRequest(
          organizationId, user.id, input.turnId
        );
      }
      if (!userMessage || userMessage.conversationId !== conversationId) {
        throw new ConflictError("This voice turn ID was already used.");
      }
      await data.generateTitle({
        organizationId, userId: user.id, conversationId,
        title: input.userTranscript.length > 60
          ? `${input.userTranscript.slice(0, 57)}...` : input.userTranscript,
      });
    }

    let assistantMessage;
    try {
      assistantMessage = await data.createAssistantMessage({
        organizationId,
        conversationId,
        userMessageId: userMessage.id,
        content: input.assistantTranscript,
        providerResponseId: null,
        metadata: {
          outputMode: "voice",
          voiceSessionId: input.sessionId,
          profileVersion: AI_PROFILE_VERSION,
          model: lease.model || config.ai.realtimeModel,
          provider: lease.provider || "openai",
        },
      });
    } catch (error) {
      if (error?.code !== "ER_DUP_ENTRY") throw error;
      assistantMessage = await data.findAssistantForMessage(organizationId, userMessage.id);
      if (!assistantMessage) throw error;
    }
    await data.touchConversation(organizationId, user.id, conversationId);
    return { userMessage, assistantMessage, duplicate: false };
  }

  return { createSession, endSession, persistTurn };
}

module.exports = createVoiceService();
module.exports.createVoiceService = createVoiceService;
module.exports.conversationContext = conversationContext;

const { AppError, ConflictError, NotFoundError } = require("../../shared/errors");
const provider = require("./ai.provider");
const repository = require("./ai.repository");
const memoryService = require("./ai.memory.service");
const { executeGymFlowTool } = require("./ai.tools");
const { executeAgentPlan, runAgentFunctionCalls } = require("./ai.agent");
const { actionService } = require("./ai.actions");
const { AI_PROFILE_VERSION, buildAiInstructions } = require("./ai.profile");
const { buildPersonalContext } = require("./ai.context");
const { normalizeCitation, normalizeCitations } = require("./ai.citations");
const { imageMetadata } = require("./ai.images");
const { videoMetadata } = require("./ai.videos");
const config = require("../../config/env");
const { createGeminiProvider } = require("./ai.gemini.provider");
const { createGroqProvider } = require("./ai.groq.provider");
const { createLocalProvider } = require("./ai.local.provider");
const quota = require("./ai.quota");

const geminiProvider = createGeminiProvider();
const groqProvider = createGroqProvider();
const localProvider = createLocalProvider();

function isFallbackableError(error) {
  return Boolean(error) && error?.code !== "AI_ABORTED";
}

function buildChain(aiProvider, preferredProvider, model) {
  const candidates = [];
  const addGemini = (m) => {
    if (config.ai.geminiApiKey && quota.isAvailable("gemini")) {
      const selectedModel = m || config.ai.geminiModel;
      candidates.push({
        id: "gemini",
        generateReply: (args) => aiProvider.generateGeminiReply({ ...args, model: selectedModel }),
        streamReply: (args) => aiProvider.streamGeminiReply({ ...args, model: selectedModel }),
        createAgentResponse: (args) => aiProvider.createGeminiAgentResponse({ ...args, model: selectedModel }),
      });
    }
  };
  const addGroq = (m) => {
    if (config.ai.groqApiKey && quota.isAvailable("groq")) {
      const selectedModel = m || config.ai.groqModel;
      candidates.push({
        id: "groq",
        generateReply: (args) => groqProvider.generateReply({ ...args, model: selectedModel }),
        streamReply: (args) => groqProvider.streamReply({ ...args, model: selectedModel }),
        createAgentResponse: (args) => groqProvider.createAgentResponse({ ...args, model: selectedModel }),
      });
    }
  };
  const addLocal = (m) => {
    const selectedModel = m || "gymflow-brain-v1";
    candidates.push({
      id: "local",
      generateReply: (args) => localProvider.generateReply({ ...args, model: selectedModel }),
      streamReply: (args) => localProvider.streamReply({ ...args, model: selectedModel }),
      createAgentResponse: (args) => localProvider.createAgentResponse({ ...args, model: selectedModel }),
    });
  };

  if (preferredProvider === "gemini") {
    addGemini(model);
    addGroq();
    addLocal();
  } else if (preferredProvider === "groq") {
    addGroq(model);
    addLocal();
  } else {
    addGemini();
    addGroq();
    addLocal();
  }
  return candidates;
}

function makeResilientProvider(aiProvider, preferredProvider, model) {
  return {
    async generateReply(args) {
      const chain = buildChain(aiProvider, preferredProvider, model);
      let lastError;
      for (const candidate of chain) {
        try {
          const result = await candidate.generateReply(args);
          quota.recordSuccess(candidate.id);
          return result;
        } catch (err) {
          lastError = err;
          if (!isFallbackableError(err)) throw err;
          if (err?.code === "AI_PROVIDER_BUSY" || err?.status === 429) quota.recordLimitHit(candidate.id);
        }
      }
      throw lastError;
    },
    async *streamReply(args) {
      const chain = buildChain(aiProvider, preferredProvider, model);
      let lastError;
      for (const candidate of chain) {
        let emittedDelta = false;
        try {
          for await (const ev of candidate.streamReply(args)) {
            if (ev?.type === "delta") emittedDelta = true;
            yield ev;
          }
          quota.recordSuccess(candidate.id);
          return;
        } catch (err) {
          lastError = err;
          if (args.signal?.aborted || err?.code === "AI_ABORTED" || emittedDelta) throw err;
          if (err?.code === "AI_PROVIDER_BUSY" || err?.status === 429) quota.recordLimitHit(candidate.id);
        }
      }
      throw lastError;
    },
    async createAgentResponse(args) {
      const chain = buildChain(aiProvider, preferredProvider, model);
      let lastError;
      for (const candidate of chain) {
        try {
          const result = await candidate.createAgentResponse(args);
          quota.recordSuccess(candidate.id);
          return result;
        } catch (err) {
          lastError = err;
          if (!isFallbackableError(err)) throw err;
          if (err?.code === "AI_PROVIDER_BUSY" || err?.status === 429) quota.recordLimitHit(candidate.id);
        }
      }
      throw lastError;
    },
  };
}

function selectProvider(aiProvider, providerName, model) {
  if (providerName === "local") {
    const selectedModel = model || "gymflow-brain-v1";
    if (!localProvider.isSupportedModel(selectedModel)) throw new AppError({ status: 400,
      code: "AI_MODEL_UNSUPPORTED", message: "Choose a supported local model." });
    return {
      generateReply: (args) => { quota.recordSuccess("local"); return localProvider.generateReply({ ...args, model: selectedModel }); },
      streamReply: (args) => { quota.recordSuccess("local"); return localProvider.streamReply({ ...args, model: selectedModel }); },
      createAgentResponse: (args) => { quota.recordSuccess("local"); return localProvider.createAgentResponse({ ...args, model: selectedModel }); },
    };
  }
  if (providerName === "auto") {
    return makeResilientProvider(aiProvider, "auto");
  }
  if (providerName === "gemini") {
    if (!config.ai.geminiApiKey) throw new AppError({ status: 503,
      code: "AI_UNAVAILABLE", message: "Gemini AI is not configured on the server." });
    const selectedModel = model || config.ai.geminiModel;
    if (!geminiProvider.isSupportedModel(selectedModel)) throw new AppError({ status: 400,
      code: "AI_MODEL_UNSUPPORTED", message: "Choose a supported Gemini model." });
    return makeResilientProvider(aiProvider, "gemini", selectedModel);
  }
  if (providerName === "groq") {
    if (!config.ai.groqApiKey) throw new AppError({ status: 503,
      code: "AI_UNAVAILABLE", message: "Groq AI is not configured on the server." });
    const selectedModel = model || config.ai.groqModel;
    if (!groqProvider.isSupportedModel(selectedModel)) throw new AppError({ status: 400,
      code: "AI_MODEL_UNSUPPORTED", message: "Choose a supported Groq model." });
    return makeResilientProvider(aiProvider, "groq", selectedModel);
  }
  if (providerName !== "openai") throw new AppError({ status: 400,
    code: "AI_PROVIDER_UNSUPPORTED", message: "Choose a supported AI provider." });
  if (model && model !== config.ai.model) throw new AppError({ status: 400,
    code: "AI_MODEL_UNSUPPORTED", message: "Choose the configured OpenAI model." });
  return aiProvider;
}

function legacyIntelligencePrompt(prompt) {
  if (typeof prompt !== "string") return "";
  const memberAttendance = prompt.match(/(?:attendance|check[- ]?in|check in)(?:\s+(?:for|of))\s+([a-zA-Z][a-zA-Z\s.'-]{0,60})/i);
  if (memberAttendance) return `attendance for ${memberAttendance[1].trim()}`;
  const lower = prompt.toLowerCase();
  const asksForMetrics = /(summary|total|count|how many|stats|overview|recent|latest)/i.test(prompt);
  if (/(attendance|check[- ]?in|check in)/i.test(prompt)) return "attendance summary";
  if (asksForMetrics && /(member|members|membership)/i.test(prompt)) return "member summary";
  if (asksForMetrics && /(subscription|plan|renewal)/i.test(prompt)) return "subscription summary";
  if (/(activity|new signups|new members|what happened)/i.test(prompt) && asksForMetrics) {
    return "recent activity summary";
  }
  if (lower.includes("member attendance")) return "attendance summary";
  return "";
}

async function resolveGymFlowIntelligence({
  organizationId, permissions = [], prompt, agentMode = false, toolExec = executeGymFlowTool,
}) {
  if (!prompt || typeof prompt !== "string") return { text: "", used: false };

  try {
    const routedPrompt = agentMode ? prompt : legacyIntelligencePrompt(prompt);
    if (!routedPrompt) return { text: "", used: false, status: "not_requested", agentMode };
    const result = await executeAgentPlan({ organizationId, permissions, prompt: routedPrompt, toolExec });
    if (!result.toolCalls.length) return { text: "", used: false, status: "not_requested", agentMode };
    const permissionDenied = result.errors.some(({ code }) => code === "AI_TOOL_PERMISSION_REQUIRED");
    const failed = result.errors.length > 0;
    return {
      text: result.context,
      used: result.used,
      status: permissionDenied ? "permission_denied" : failed ? "failed" : "completed",
      agentMode,
      toolCalls: result.toolCalls,
    };
  } catch {
    return {
      text: "[GymFlow data status]\nGymFlow data could not be retrieved. Do not infer or fabricate live GymFlow values.",
      used: false,
      status: "failed",
      agentMode,
      toolCalls: [],
    };
  }
}

const MAX_CONVERSATIONS = 100;
const CONTEXT_MESSAGE_LIMIT = config.ai.contextMessageLimit;
const MAX_ASSISTANT_LENGTH = 20000;

function notFound() {
  return new NotFoundError("The conversation was not found.");
}

function safeProviderError(error) {
  if (error instanceof AppError && ["AI_UNAVAILABLE", "AI_RATE_LIMITED",
    "AI_PROVIDER_AUTH", "AI_PROVIDER_REQUEST_INVALID", "AI_PROVIDER_BUSY", "AI_TIMEOUT",
    "AI_RESPONSE_INCOMPLETE", "AI_RESPONSE_BLOCKED"].includes(error.code)) return error;
  return new AppError({
    status: 503,
    code: "AI_UNAVAILABLE",
    message: "GymFlow AI is temporarily unavailable. Your message was saved; please try again.",
  });
}

function gymFlowFailureReply(status) {
  if (status === "permission_denied") {
    return "I cannot access the requested GymFlow data with your current permissions. Ask an organization administrator for access.";
  }
  return "I could not retrieve the requested GymFlow data. Please try again; I will not guess at live GymFlow values.";
}

function agentToolFailure(generated) {
  const error = generated.toolErrors?.find(({ code }) =>
    !["VALIDATION_ERROR", "CONFLICT", "NOT_FOUND"].includes(code));
  if (!error) return null;
  if (["AI_ACTION_PERMISSION_REQUIRED", "AI_TOOL_PERMISSION_REQUIRED"].includes(error.code)) {
    return { status: "permission_denied", content: gymFlowFailureReply("permission_denied") };
  }
  const readOnly = error.toolName.startsWith("get_") ||
    ["find_members", "list_active_membership_plans"].includes(error.toolName);
  return readOnly
    ? { status: "failed", content: "GymFlow data could not be retrieved. I will not guess at live values." }
    : { status: "failed", content: "I could not safely prepare that GymFlow action. No change was made." };
}

function generatedTitle(content) {
  const compact = content.replace(/\s+/g, " ").trim();
  return compact.length > 60 ? `${compact.slice(0, 57)}...` : compact;
}

function providerMessages(messages, currentUserMessageId, images, videos) {
  return messages.map((message) => {
    const priorImages = Array.isArray(message.metadata?.images) ? message.metadata.images : [];
    const priorVideos = Array.isArray(message.metadata?.videos) ? message.metadata.videos : [];
    const isCurrentImageMessage = message.id === currentUserMessageId && images?.length;
    const isCurrentVideoMessage = message.id === currentUserMessageId && videos?.length;
    const imageCount = priorImages.length;
    const videoCount = priorVideos.length;
    let attachmentPrompt = "";
    if (!isCurrentImageMessage && !isCurrentVideoMessage && (imageCount || videoCount)) {
      if (imageCount && !videoCount) {
        attachmentPrompt = `[${imageCount} image attachment${imageCount === 1 ? "" : "s"} from an earlier message]`;
      } else if (videoCount && !imageCount) {
        attachmentPrompt = `[${videoCount} video attachment${videoCount === 1 ? "" : "s"} from an earlier message]`;
      } else {
        attachmentPrompt = `[${imageCount + videoCount} attachment${imageCount + videoCount === 1 ? "" : "s"} from an earlier message]`;
      }
    }
    const content = message.content || attachmentPrompt;
    return {
      role: message.role,
      content,
      ...(isCurrentImageMessage ? { images } : {}),
      ...(isCurrentVideoMessage ? { videos } : {}),
    };
  });
}

function storedActionApprovals(actionApprovals) {
  return (Array.isArray(actionApprovals) ? actionApprovals : []).map((approval) => ({
    id: approval.id,
    actionKey: approval.actionKey,
    summary: approval.summary,
    status: approval.status,
    expiresAt: approval.expiresAt,
  }));
}

function createAiService(dependencies = {}) {
  const data = dependencies.repository || repository;
  const aiProvider = dependencies.provider || provider;
  const getProvider = dependencies.selectProvider || (dependencies.provider
    ? () => dependencies.provider
    : (providerName, model) => selectProvider(aiProvider, providerName, model));
  const memorySvc = dependencies.memoryService || (dependencies.repository ? memoryService.createMemoryService({ repository: dependencies.repository }) : memoryService);
  const toolExec = dependencies.executeGymFlowTool || executeGymFlowTool;
  const actions = dependencies.actionService || actionService;
  const activeGenerations = dependencies.activeGenerations || new Set();

  async function generateAgentResponse({ organizationId, user, permissions, conversationId,
    prepared, input, memoryContext, signal, selectedProvider }) {
    let instructions = buildAiInstructions(buildPersonalContext({ user }));
    if (memoryContext.text) instructions += `\n\n${memoryContext.text}`;
    try {
      return await runAgentFunctionCalls({
        provider: selectedProvider,
        messages: providerMessages(prepared.contextMessages, prepared.userMessage.id,
          input.images, input.videos),
        instructions,
        profileVersion: AI_PROFILE_VERSION,
        organizationId,
        user,
        permissions,
        conversationId,
        userMessageId: prepared.userMessage.id,
        toolExecutor: (context) => actions.executeTool(context),
        signal,
        model: input.model,
      });
    } catch (error) {
      if (error?.code === "AI_ABORTED" || signal?.aborted) throw error;
      throw safeProviderError(error);
    }
  }

  async function listConversations({ organizationId, userId, query }) {
    return data.listConversations({ organizationId, userId, ...query });
  }

  async function createConversation({ organizationId, userId, input }) {
    if (await data.countConversations(organizationId, userId) >= MAX_CONVERSATIONS) {
      throw new ConflictError(`You can keep up to ${MAX_CONVERSATIONS} active conversations.`);
    }
    return data.createConversation({ organizationId, userId, ...input });
  }

  async function getConversation({ organizationId, userId, conversationId }) {
    const conversation = await data.findConversation(organizationId, userId, conversationId);
    if (!conversation) throw notFound();
    const messages = await data.listMessages(organizationId, userId, conversationId);
    const userMessageIds = [...new Set(messages.flatMap((message) =>
      (message.metadata?.actionApprovals || []).map(() => message.replyToMessageId || message.id)))];
    if (!userMessageIds.length) return { conversation, messages };
    const statuses = await actions.listForMessages({ organizationId, userId, conversationId, userMessageIds });
    const statusesById = new Map(statuses.map((approval) => [approval.id, approval]));
    return { conversation, messages: messages.map((message) => {
      const actionApprovals = message.metadata?.actionApprovals;
      if (!Array.isArray(actionApprovals) || !actionApprovals.length) return message;
      return { ...message, metadata: { ...message.metadata, actionApprovals: actionApprovals.map((item) => {
        const current = statusesById.get(item.id);
        return current ? { ...item, status: current.status, result: current.result,
          expiresAt: current.expiresAt, errorCode: current.errorCode,
          ...(current.token ? { token: current.token } : {}) } : item;
      }) } };
    }) };
  }

  async function renameConversation({ organizationId, userId, conversationId, title }) {
    const conversation = await data.renameConversation({
      organizationId, userId, conversationId, title,
    });
    if (!conversation) throw notFound();
    return conversation;
  }

  async function deleteConversation({ organizationId, userId, conversationId }) {
    if (!await data.deleteConversation(organizationId, userId, conversationId)) throw notFound();
  }

  async function prepareMessage({ organizationId, user, conversationId, input }) {
    if (input.videos?.length) {
      throw new AppError({ status: 422, code: "AI_VIDEO_UNSUPPORTED",
        message: "Video analysis is not supported. Attach still images from the video instead." });
    }
    const conversation = await data.findConversation(organizationId, user.id, conversationId);
    if (!conversation) throw notFound();

    let userMessage = await data.findUserMessageByRequest(
      organizationId, user.id, input.requestId
    );
    if (userMessage && userMessage.conversationId !== conversationId) {
      throw new ConflictError("This request ID was already used in another conversation.");
    }
    if (userMessage) {
      const existingAssistant = await data.findAssistantForMessage(organizationId, userMessage.id);
      if (existingAssistant) {
        return { conversation, userMessage, existingAssistant };
      }
    } else {
      try {
        userMessage = await data.createUserMessage({
          organizationId,
          userId: user.id,
          conversationId,
          requestId: input.requestId,
          content: input.content,
          metadata: {
            ...imageMetadata(input.images),
            ...videoMetadata(input.videos),
          },
        });
      } catch (error) {
        if (error?.code !== "ER_DUP_ENTRY") throw error;
        userMessage = await data.findUserMessageByRequest(organizationId, user.id, input.requestId);
        if (!userMessage || userMessage.conversationId !== conversationId) {
          throw new ConflictError("This request ID was already used.");
        }
      }
      await data.generateTitle({
        organizationId,
        userId: user.id,
        conversationId,
        title: generatedTitle(input.content || "Image analysis"),
      });
      await data.touchConversation(organizationId, user.id, conversationId);
    }

    const contextMessages = await data.listRecentMessages(
      organizationId, user.id, conversationId, CONTEXT_MESSAGE_LIMIT
    );
    return { conversation, userMessage, contextMessages, existingAssistant: null };
  }

  async function persistAssistant({ organizationId, user, conversationId, userMessage,
    generated }) {
    const assistantContent = generated.content.trim();
    if (!assistantContent || assistantContent.length > MAX_ASSISTANT_LENGTH) {
      throw safeProviderError();
    }
    let assistantMessage;
    try {
      assistantMessage = await data.createAssistantMessage({
        organizationId,
        conversationId,
        userMessageId: userMessage.id,
        content: assistantContent,
        providerResponseId: generated.providerResponseId,
        metadata: {
          model: generated.model,
          usage: generated.usage,
          profileVersion: AI_PROFILE_VERSION,
          webSearchUsed: Boolean(generated.webSearchUsed),
          searchUnavailable: Boolean(generated.searchUnavailable),
          citations: normalizeCitations(generated.citations),
          visionUsed: Boolean(generated.visionUsed || generated.videoUsed),
          videoUsed: Boolean(generated.videoUsed),
          usedMemory: Boolean(generated.usedMemory),
          usedGymFlowData: Boolean(generated.usedGymFlowData),
          agentMode: Boolean(generated.agentMode),
          gymFlowDataStatus: generated.gymFlowDataStatus || "not_requested",
          // Confirmation secrets are response-only. Persist the proposal display data and
          // reissue a one-time secret from the hashed approval record when history is loaded.
          actionApprovals: storedActionApprovals(generated.actionApprovals),
        },
      });
    } catch (error) {
      if (error?.code !== "ER_DUP_ENTRY") throw error;
      assistantMessage = await data.findAssistantForMessage(organizationId, userMessage.id);
      if (!assistantMessage) throw error;
    }
    if (assistantMessage.metadata?.actionApprovals?.length) {
      const statuses = await actions.listForMessages({
        organizationId,
        userId: user.id,
        conversationId,
        userMessageIds: [userMessage.id],
      });
      const byId = new Map(statuses.map((approval) => [approval.id, approval]));
      assistantMessage = {
        ...assistantMessage,
        metadata: {
          ...assistantMessage.metadata,
          actionApprovals: assistantMessage.metadata.actionApprovals.map((approval) => ({
            ...approval,
            ...(byId.get(approval.id) || {}),
          })),
        },
      };
    }
    await data.touchConversation(organizationId, user.id, conversationId);
    const conversation = await data.findConversation(
      organizationId, user.id, conversationId
    );
    return { conversation, userMessage, assistantMessage, duplicate: false };
  }

  async function withGenerationLock({ organizationId, userId, conversationId }, work) {
    const key = `${organizationId}:${userId}:${conversationId}`;
    if (activeGenerations.has(key)) {
      throw new ConflictError("A response is already being generated for this conversation.");
    }
    activeGenerations.add(key);
    try {
      return await work();
    } finally {
      activeGenerations.delete(key);
    }
  }

  async function sendMessage({ organizationId, user, permissions = [], conversationId, input }) {
    return withGenerationLock({ organizationId, userId: user.id, conversationId }, async () => {
      const selectedProvider = getProvider(input.provider || config.ai.provider, input.model);
      const prepared = await prepareMessage({ organizationId, user, conversationId, input });
      if (prepared.existingAssistant) {
        let assistantMessage = prepared.existingAssistant;
        if (assistantMessage.metadata?.actionApprovals?.length) {
          const statuses = await actions.listForMessages({
            organizationId, userId: user.id, conversationId,
            userMessageIds: [prepared.userMessage.id],
          });
          const byId = new Map(statuses.map((approval) => [approval.id, approval]));
          assistantMessage = { ...assistantMessage, metadata: {
            ...assistantMessage.metadata,
            actionApprovals: assistantMessage.metadata.actionApprovals.map((approval) => ({
              ...approval, ...(byId.get(approval.id) || {}),
            })),
          } };
        }
        return {
          conversation: prepared.conversation,
          userMessage: prepared.userMessage,
          assistantMessage,
          duplicate: true,
        };
      }

      let memoryContext = { text: "", count: 0 };
      try {
        memoryContext = await memorySvc.getRelevantMemoryContext({
          organizationId, userId: user.id, prompt: input.content,
        });
      } catch {
        memoryContext = { text: "", count: 0 };
      }

      let explicitCmd = null;
      try {
        explicitCmd = memorySvc.extractExplicitMemoryCommand(input.content);
        if (explicitCmd?.action === "save") {
          await memorySvc.createMemory({
            organizationId, userId: user.id, input: explicitCmd,
          }).catch(() => {});
        }
      } catch {}

      let generated;
      let gymFlowIntel = { used: false, status: "not_requested" };
      if (input.agentMode) {
        generated = await generateAgentResponse({ organizationId, user, permissions,
          conversationId, prepared, input, memoryContext, selectedProvider });
        const failure = agentToolFailure(generated);
        if (failure) generated = { ...generated, content: failure.content,
          actionApprovals: [], usedGymFlowData: false, gymFlowDataStatus: failure.status };
      } else {
        gymFlowIntel = await resolveGymFlowIntelligence({
          organizationId, permissions, prompt: input.content, toolExec,
        });
        if (["failed", "permission_denied"].includes(gymFlowIntel.status)) {
          return persistAssistant({ organizationId, user, conversationId,
            userMessage: prepared.userMessage, generated: {
              content: gymFlowFailureReply(gymFlowIntel.status),
              model: "gymflow-agent-safety",
              usedMemory: Boolean(memoryContext.count || explicitCmd),
              usedGymFlowData: false,
              agentMode: false,
              gymFlowDataStatus: gymFlowIntel.status,
            } });
        }
        let instructions = buildAiInstructions(buildPersonalContext({ user }));
        if (memoryContext.text) instructions += `\n\n${memoryContext.text}`;
        if (gymFlowIntel.text) instructions += `\n\n${gymFlowIntel.text}`;
        try {
          generated = await selectedProvider.generateReply({
            messages: providerMessages(prepared.contextMessages, prepared.userMessage.id,
              input.images, input.videos),
            instructions,
            profileVersion: AI_PROFILE_VERSION,
            organizationId,
            userId: user.id,
            permissions,
          });
        } catch (error) {
          throw safeProviderError(error);
        }
      }

      return persistAssistant({
        organizationId,
        user,
        conversationId,
        userMessage: prepared.userMessage,
        generated: {
          ...generated,
          visionUsed: Boolean(input.images?.length || input.videos?.length),
          videoUsed: Boolean(input.videos?.length),
          usedMemory: Boolean(memoryContext.count || explicitCmd),
          usedGymFlowData: input.agentMode ? Boolean(generated.usedGymFlowData) : Boolean(gymFlowIntel.used),
          agentMode: Boolean(input.agentMode),
          gymFlowDataStatus: input.agentMode
            ? generated.gymFlowDataStatus || (generated.usedGymFlowData ? "completed" : "not_requested")
            : gymFlowIntel.status || "not_requested",
          actionApprovals: generated.actionApprovals || [],
        },
      });
    });
  }

  async function streamMessage({ organizationId, user, permissions = [], conversationId, input, signal, events }) {
    return withGenerationLock({ organizationId, userId: user.id, conversationId }, async () => {
      const selectedProvider = getProvider(input.provider || config.ai.provider, input.model);
      const prepared = await prepareMessage({ organizationId, user, conversationId, input });
      await events.started({
        conversation: prepared.conversation,
        userMessage: prepared.userMessage,
        duplicate: Boolean(prepared.existingAssistant),
      });
      if (prepared.existingAssistant) {
        let assistantMessage = prepared.existingAssistant;
        if (assistantMessage.metadata?.actionApprovals?.length) {
          const statuses = await actions.listForMessages({
            organizationId, userId: user.id, conversationId,
            userMessageIds: [prepared.userMessage.id],
          });
          const byId = new Map(statuses.map((approval) => [approval.id, approval]));
          assistantMessage = { ...assistantMessage, metadata: {
            ...assistantMessage.metadata,
            actionApprovals: assistantMessage.metadata.actionApprovals.map((approval) => ({
              ...approval, ...(byId.get(approval.id) || {}),
            })),
          } };
        }
        const result = {
          conversation: prepared.conversation,
          userMessage: prepared.userMessage,
          assistantMessage,
          duplicate: true,
        };
        await events.completed(result);
        return result;
      }

      let memoryContext = { text: "", count: 0 };
      try {
        memoryContext = await memorySvc.getRelevantMemoryContext({
          organizationId, userId: user.id, prompt: input.content,
        });
      } catch {
        memoryContext = { text: "", count: 0 };
      }

      let explicitCmd = null;
      try {
        explicitCmd = memorySvc.extractExplicitMemoryCommand(input.content);
        if (explicitCmd?.action === "save") {
          await memorySvc.createMemory({
            organizationId, userId: user.id, input: explicitCmd,
          }).catch(() => {});
        }
      } catch {}

      let content = "";
      let completion = null;
      let citations = [];
      let webSearchUsed = false;
      let gymFlowIntel = { used: false, status: "not_requested" };
      if (input.agentMode) {
        completion = await generateAgentResponse({ organizationId, user, permissions,
          conversationId, prepared, input, memoryContext, signal, selectedProvider });
        const failure = agentToolFailure(completion);
        if (failure) completion = { ...completion, content: failure.content,
          actionApprovals: [], usedGymFlowData: false, gymFlowDataStatus: failure.status };
        content = completion.content;
        citations = normalizeCitations(completion.citations);
        webSearchUsed = Boolean(completion.webSearchUsed);
        if (signal?.aborted) throw new AppError({ status: 499,
          code: "AI_ABORTED", message: "Generation stopped." });
        await events.delta({ delta: content });
        for (const citation of citations) await events.citation?.(citation);
      } else {
        gymFlowIntel = await resolveGymFlowIntelligence({
          organizationId, permissions, prompt: input.content, toolExec,
        });
        if (["failed", "permission_denied"].includes(gymFlowIntel.status)) {
          content = gymFlowFailureReply(gymFlowIntel.status);
          await events.delta({ delta: content });
          const result = await persistAssistant({ organizationId, user, conversationId,
            userMessage: prepared.userMessage, generated: {
              content, model: "gymflow-agent-safety",
              usedMemory: Boolean(memoryContext.count || explicitCmd),
              usedGymFlowData: false, agentMode: false,
              gymFlowDataStatus: gymFlowIntel.status,
            } });
          await events.completed(result);
          return result;
        }
        let instructions = buildAiInstructions(buildPersonalContext({ user }));
        if (memoryContext.text) instructions += `\n\n${memoryContext.text}`;
        if (gymFlowIntel.text) instructions += `\n\n${gymFlowIntel.text}`;
        try {
          for await (const event of selectedProvider.streamReply({
            messages: providerMessages(prepared.contextMessages, prepared.userMessage.id,
              input.images, input.videos),
            instructions,
            profileVersion: AI_PROFILE_VERSION,
            signal,
            organizationId,
            userId: user.id,
            permissions,
          })) {
            if (signal?.aborted) throw new AppError({ status: 499,
              code: "AI_ABORTED", message: "Generation stopped." });
            if (event?.type === "delta" && typeof event.delta === "string") {
              if (content.length + event.delta.length > MAX_ASSISTANT_LENGTH) throw safeProviderError();
              content += event.delta;
              await events.delta({ delta: event.delta });
            } else if (event?.type === "research" &&
                ["searching", "using_sources"].includes(event.status)) {
              webSearchUsed = true;
              await events.research?.({ status: event.status });
            } else if (event?.type === "citation") {
              const citation = normalizeCitation(event.citation);
              if (citation && !citations.some(({ url }) => url === citation.url)) {
                citations = normalizeCitations([...citations, citation]);
                await events.citation?.(citation);
              }
            } else if (event?.type === "completed" && !completion) completion = event;
            else throw safeProviderError();
          }
        } catch (error) {
          if (error?.code === "AI_ABORTED" || signal?.aborted) throw error;
          throw safeProviderError(error);
        }
      }
      if (!completion) throw safeProviderError();
      for (const citation of normalizeCitations(completion.citations)) {
        if (!citations.some(({ url }) => url === citation.url)) {
          citations = normalizeCitations([...citations, citation]);
          await events.citation?.(citation);
        }
      }
      const result = await persistAssistant({
        organizationId,
        user,
        conversationId,
        userMessage: prepared.userMessage,
        generated: {
          ...completion,
          content,
          citations,
          webSearchUsed: webSearchUsed || Boolean(completion.webSearchUsed),
          visionUsed: Boolean(input.images?.length || input.videos?.length),
          videoUsed: Boolean(input.videos?.length),
          usedMemory: Boolean(memoryContext.count || explicitCmd),
          usedGymFlowData: input.agentMode ? Boolean(completion.usedGymFlowData) : Boolean(gymFlowIntel.used),
          agentMode: Boolean(input.agentMode),
          gymFlowDataStatus: input.agentMode
            ? completion.gymFlowDataStatus || (completion.usedGymFlowData ? "completed" : "not_requested")
            : gymFlowIntel.status || "not_requested",
          actionApprovals: completion.actionApprovals || [],
        },
      });
      await events.completed(result);
      return result;
    });
  }

  async function generateMedia({ organizationId, user, input, events }) {
    let targetConversationId = input.conversationId;
    let conversation = null;

    if (targetConversationId) {
      conversation = await data.findConversation(organizationId, user.id, targetConversationId);
      if (!conversation) throw notFound();
    }

    let userMessage = await data.findUserMessageByRequest(organizationId, user.id, input.requestId);
    let assistantMessage = userMessage ? await data.findAssistantForMessage(organizationId, userMessage.id) : null;

    if (userMessage && assistantMessage) {
      if (!conversation) {
        conversation = await data.findConversation(organizationId, user.id, userMessage.conversationId);
      }
      const responsePayload = {
        requestId: input.requestId,
        duplicate: true,
        b64Json: assistantMessage.metadata?.b64Json || null,
        metadata: assistantMessage.metadata,
        conversation,
        userMessage,
        assistantMessage,
      };
      await events?.started?.({ requestId: input.requestId, operation: input.operation, userMessage, conversation });
      await events?.completed?.(responsePayload);
      return responsePayload;
    }

    if (!conversation) {
      conversation = await data.createConversation({
        organizationId,
        userId: user.id,
        title: generatedTitle(input.prompt) || "Media generation",
        mode: "chat",
      });
      targetConversationId = conversation.id;
    }

    const lockKey = `${organizationId}:${user.id}:${targetConversationId}`;
    if (activeGenerations.has(lockKey)) {
      throw new ConflictError("Another AI operation is currently processing for this conversation.");
    }
    activeGenerations.add(lockKey);

    try {
      if (!userMessage) {
        const userContent = input.operation === "edit"
          ? `[Media Studio Edit] ${input.prompt}`
          : `[Media Studio Generation] ${input.prompt}`;
        const userMetadata = input.referenceImages?.length ? {
          images: input.referenceImages.map((img) => ({
            name: img.name,
            mediaType: img.mediaType,
            size: img.size,
          })),
        } : null;
        userMessage = await data.createUserMessage({
          organizationId,
          userId: user.id,
          conversationId: targetConversationId,
          requestId: input.requestId,
          content: userContent,
          metadata: userMetadata,
        });
      }

      await events?.started?.({
        requestId: input.requestId,
        operation: input.operation,
        userMessage,
        conversation,
      });

      await events?.processing?.({ status: "processing" });

      let result;
      if (input.operation === "edit") {
        const refImage = input.referenceImages?.[0];
        if (!refImage || !refImage.dataUrl) {
          throw new AppError({ status: 400, code: "INVALID_MEDIA", message: "A valid reference image is required." });
        }
        const base64Data = refImage.dataUrl.includes(",") ? refImage.dataUrl.split(",")[1] : refImage.dataUrl;
        const imageBuffer = Buffer.from(base64Data, "base64");
        result = await aiProvider.editImage({
          imageBuffer,
          mimeType: refImage.mediaType || "image/png",
          prompt: input.prompt,
          size: input.size,
        });
      } else {
        result = await aiProvider.generateImage({
          prompt: input.prompt,
          size: input.size,
          style: input.style,
          quality: input.quality,
        });
      }

      const assistantMetadata = {
        mediaType: "image",
        generationType: input.operation,
        model: result.model,
        dimensions: result.size,
        prompt: input.prompt,
        revisedPrompt: result.revisedPrompt,
        timestamp: new Date().toISOString(),
      };

      assistantMessage = await data.createAssistantMessage({
        organizationId,
        conversationId: targetConversationId,
        userMessageId: userMessage.id,
        content: `Generated image: "${result.revisedPrompt || input.prompt}"`,
        providerResponseId: null,
        metadata: assistantMetadata,
      });

      await data.touchConversation(organizationId, user.id, targetConversationId);
      await data.generateTitle({
        organizationId,
        userId: user.id,
        conversationId: targetConversationId,
        title: generatedTitle(input.prompt),
      });

      const freshConv = await data.findConversation(organizationId, user.id, targetConversationId);

      const responsePayload = {
        requestId: input.requestId,
        duplicate: false,
        b64Json: result.b64Json,
        revisedPrompt: result.revisedPrompt,
        metadata: assistantMetadata,
        conversation: freshConv || conversation,
        userMessage,
        assistantMessage,
      };

      await events?.completed?.(responsePayload);
      return responsePayload;
    } catch (error) {
      const err = safeProviderError(error);
      await events?.error?.(err);
      throw err;
    } finally {
      activeGenerations.delete(lockKey);
    }
  }

  return {
    listConversations,
    createConversation,
    getConversation,
    renameConversation,
    deleteConversation,
    sendMessage,
    streamMessage,
    generateMedia,
  };
}

module.exports = createAiService();
module.exports.createAiService = createAiService;
module.exports.generatedTitle = generatedTitle;
module.exports.providerMessages = providerMessages;
module.exports.storedActionApprovals = storedActionApprovals;
module.exports.selectProvider = selectProvider;
module.exports.MAX_CONVERSATIONS = MAX_CONVERSATIONS;

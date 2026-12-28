const { sendData } = require("../../shared/responses");
const service = require("./ai.service");
const voiceService = require("./ai.voice.service");
const { actionService } = require("./ai.actions");
const { openEventStream, writeEvent, publicStreamError } = require("./ai.stream");
const config = require("../../config/env");
const { GEMINI_MODELS } = require("./ai.gemini.provider");
const { GROQ_MODELS } = require("./ai.groq.provider");
const { LOCAL_MODELS } = require("./ai.local.provider");
const { getQuotaSnapshot } = require("./ai.quota");

function listProviders(_req, res) {
  const quota = getQuotaSnapshot();
  return sendData(res, {
    defaultProvider: config.ai.provider,
    providers: [
      { id: "auto", label: "Auto (Gemini → Groq → Local)", configured: true,
        models: ["auto-smart"] },
      { id: "gemini", label: `Google Gemini (${quota.gemini.remainingPct}% left)`, configured: Boolean(config.ai.geminiApiKey),
        models: GEMINI_MODELS },
      { id: "groq", label: `Groq Fast LLM (${quota.groq.remainingPct}% left)`, configured: Boolean(config.ai.groqApiKey),
        models: GROQ_MODELS },
      { id: "local", label: "GymFlow Local Brain (100% Free)", configured: true,
        models: LOCAL_MODELS },
      { id: "openai", label: "OpenAI", configured: Boolean(config.ai.apiKey),
        models: [config.ai.model] },
    ],
    quota,
    contextMessages: config.ai.contextMessageLimit,
  });
}

async function list(req, res) {
  const result = await service.listConversations({
    organizationId: req.organization.id,
    userId: req.user.id,
    query: req.validated.query,
  });
  return sendData(res, result.items, 200, {
    page: req.validated.query.page,
    pageSize: req.validated.query.pageSize,
    total: result.total,
  });
}

async function create(req, res) {
  const result = await service.createConversation({
    organizationId: req.organization.id,
    userId: req.user.id,
    input: req.validated.body,
  });
  return sendData(res, result, 201);
}

async function get(req, res) {
  const result = await service.getConversation({
    organizationId: req.organization.id,
    userId: req.user.id,
    conversationId: req.validated.params.conversationId,
  });
  return sendData(res, result);
}

async function rename(req, res) {
  const result = await service.renameConversation({
    organizationId: req.organization.id,
    userId: req.user.id,
    conversationId: req.validated.params.conversationId,
    title: req.validated.body.title,
  });
  return sendData(res, result);
}

async function remove(req, res) {
  await service.deleteConversation({
    organizationId: req.organization.id,
    userId: req.user.id,
    conversationId: req.validated.params.conversationId,
  });
  return res.status(204).end();
}

async function sendMessage(req, res) {
  const result = await service.sendMessage({
    organizationId: req.organization.id,
    user: req.user,
    permissions: req.organization.permissions,
    conversationId: req.validated.params.conversationId,
    input: req.validated.body,
  });
  return sendData(res, result, result.duplicate ? 200 : 201);
}

async function streamMessage(req, res, next) {
  const abortController = new AbortController();
  let opened = false;
  let finished = false;
  let heartbeat;
  const disconnect = () => {
    if (!finished) abortController.abort();
  };
  req.once("aborted", disconnect);
  res.once("close", disconnect);

  try {
    await service.streamMessage({
      organizationId: req.organization.id,
      user: req.user,
      permissions: req.organization.permissions,
      conversationId: req.validated.params.conversationId,
      input: req.validated.body,
      signal: abortController.signal,
      events: {
        started(data) {
          if (abortController.signal.aborted) return;
          openEventStream(res);
          opened = true;
          writeEvent(res, "message.started", data);
          heartbeat = setInterval(() => {
            if (!res.destroyed && !res.writableEnded) { res.write(": keepalive\n\n"); res.flush?.(); }
          }, 15000);
          heartbeat.unref?.();
        },
        delta(data) {
          if (!abortController.signal.aborted) writeEvent(res, "message.delta", data);
        },
        research(data) {
          if (!abortController.signal.aborted) writeEvent(res, "research.status", data);
        },
        citation(data) {
          if (!abortController.signal.aborted) writeEvent(res, "message.citation", data);
        },
        completed(data) {
          if (!abortController.signal.aborted) writeEvent(res, "message.completed", data);
        },
      },
    });
    finished = true;
    if (!res.writableEnded) res.end();
  } catch (error) {
    const cancelled = abortController.signal.aborted || error?.code === "AI_ABORTED";
    if (cancelled) {
      finished = true;
      if (!res.writableEnded && !res.destroyed) res.end();
    } else if (opened) {
      writeEvent(res, "message.error", publicStreamError(error));
      finished = true;
      if (!res.writableEnded) res.end();
    } else {
      return next(error);
    }
  } finally {
    clearInterval(heartbeat);
    req.off("aborted", disconnect);
    res.off("close", disconnect);
  }
}

async function createVoiceSession(req, res) {
  res.set("Cache-Control", "no-store");
  const result = await voiceService.createSession({
    organizationId: req.organization.id,
    user: req.user,
    input: req.validated.body,
  });
  return sendData(res, result, 201);
}

async function createVideoSession(req, res) {
  const result = await voiceService.createSession({
    organizationId: req.organization.id,
    user: req.user,
    input: req.validated.body,
    video: true,
  });
  return sendData(res, result, 201);
}

async function endVoiceSession(req, res) {
  voiceService.endSession({
    organizationId: req.organization.id,
    userId: req.user.id,
    sessionId: req.validated.params.sessionId,
  });
  return res.status(204).end();
}

async function persistVoiceTurn(req, res) {
  const result = await voiceService.persistTurn({
    organizationId: req.organization.id,
    user: req.user,
    conversationId: req.validated.params.conversationId,
    input: req.validated.body,
  });
  return sendData(res, result, result.duplicate ? 200 : 201);
}

async function confirmAction(req, res) {
  const result = await actionService.confirm({
    organizationId: req.organization.id,
    user: req.user,
    permissions: req.organization.permissions,
    approvalId: req.validated.params.approvalId,
    token: req.validated.body.token,
    requestId: res.locals.requestId,
  });
  return sendData(res, result, 201);
}

async function rejectAction(req, res) {
  const result = await actionService.reject({
    organizationId: req.organization.id,
    user: req.user,
    approvalId: req.validated.params.approvalId,
    token: req.validated.body.token,
  });
  return sendData(res, result);
}

async function generateMedia(req, res) {
  const result = await service.generateMedia({
    organizationId: req.organization.id,
    user: req.user,
    input: req.validated.body,
  });
  return sendData(res, result, result.duplicate ? 200 : 201);
}

async function streamMedia(req, res, next) {
  const abortController = new AbortController();
  let opened = false;
  let finished = false;
  const disconnect = () => {
    if (!finished) abortController.abort();
  };
  req.once("aborted", disconnect);
  res.once("close", disconnect);

  try {
    await service.generateMedia({
      organizationId: req.organization.id,
      user: req.user,
      input: req.validated.body,
      signal: abortController.signal,
      events: {
        started(data) {
          if (abortController.signal.aborted) return;
          openEventStream(res);
          opened = true;
          writeEvent(res, "generation.started", data);
        },
        processing(data) {
          if (!abortController.signal.aborted) writeEvent(res, "generation.processing", data);
        },
        completed(data) {
          if (!abortController.signal.aborted) writeEvent(res, "generation.completed", data);
        },
      },
    });
    finished = true;
    if (!res.writableEnded) res.end();
  } catch (error) {
    const cancelled = abortController.signal.aborted || error?.code === "AI_ABORTED";
    if (cancelled) {
      finished = true;
      if (!res.writableEnded && !res.destroyed) res.end();
    } else if (opened) {
      writeEvent(res, "generation.error", publicStreamError(error));
      finished = true;
      if (!res.writableEnded) res.end();
    } else {
      return next(error);
    }
  } finally {
    req.off("aborted", disconnect);
    res.off("close", disconnect);
  }
}

const memoryService = require("./ai.memory.service");

async function listMemories(req, res) {
  const result = await memoryService.listMemories({
    organizationId: req.organization.id,
    userId: req.user.id,
    query: req.validated.query,
  });
  return sendData(res, result.items, 200, { total: result.total });
}

async function createMemory(req, res) {
  const result = await memoryService.createMemory({
    organizationId: req.organization.id,
    userId: req.user.id,
    input: req.validated.body,
  });
  return sendData(res, result, 201);
}

async function updateMemory(req, res) {
  const result = await memoryService.updateMemory({
    organizationId: req.organization.id,
    userId: req.user.id,
    memoryId: req.validated.params.memoryId,
    input: req.validated.body,
  });
  return sendData(res, result);
}

async function deleteMemory(req, res) {
  await memoryService.deleteMemory({
    organizationId: req.organization.id,
    userId: req.user.id,
    memoryId: req.validated.params.memoryId,
  });
  return res.status(204).end();
}

async function clearMemories(req, res) {
  const result = await memoryService.clearMemories({
    organizationId: req.organization.id,
    userId: req.user.id,
  });
  return sendData(res, result);
}

module.exports = {
  listProviders, list, create, get, rename, remove, sendMessage, streamMessage,
  createVoiceSession, createVideoSession, endVoiceSession, persistVoiceTurn,
  confirmAction, rejectAction,
  generateMedia, streamMedia,
  listMemories, createMemory, updateMemory, deleteMemory, clearMemories,
};

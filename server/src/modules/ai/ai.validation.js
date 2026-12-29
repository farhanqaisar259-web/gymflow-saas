const { ValidationError } = require("../../shared/errors");
const { positiveInteger, validId, validUuid } = require("../../shared/validation");
const { validateImages } = require("./ai.images");
const { validateVideos } = require("./ai.videos");

const MAX_TITLE_LENGTH = 160;
const MAX_MESSAGE_LENGTH = 8000;
const MAX_CONTEXT_MESSAGE_LENGTH = 200;
const MAX_ASSISTANT_LENGTH = 20000;
const MAX_SDP_LENGTH = 65536;

function bodyObject(req) {
  if (!req.body || typeof req.body !== "object" || Array.isArray(req.body)) {
    throw new ValidationError({ body: ["A JSON object is required."] });
  }
  return req.body;
}

function rejectUnknown(body, allowed, fields) {
  if (Object.keys(body).some((key) => !allowed.has(key))) {
    fields.body = ["The request contains unsupported fields."];
  }
}

function titleValue(value, { optional = false } = {}) {
  if (optional && (value === undefined || value === null || value === "")) return "";
  if (typeof value !== "string") return null;
  const title = value.trim().replace(/\s+/g, " ");
  return title && title.length <= MAX_TITLE_LENGTH ? title : null;
}

function conversationId(req, fields) {
  const id = positiveInteger(req.params?.conversationId);
  if (!id) fields.conversationId = ["Select a valid conversation."];
  return id;
}

function validateList(req) {
  const fields = {};
  const page = positiveInteger(req.query.page ?? 1, 1000000);
  const pageSize = positiveInteger(req.query.pageSize ?? 50, 100);
  if (!page) fields.page = ["Page must be between 1 and 1,000,000."];
  if (!pageSize) fields.pageSize = ["Page size must be between 1 and 100."];
  if (Object.keys(fields).length) throw new ValidationError(fields);
  return { query: { page, pageSize } };
}

function validateCreate(req) {
  const body = bodyObject(req);
  const fields = {};
  rejectUnknown(body, new Set(["title", "mode"]), fields);
  const title = titleValue(body.title, { optional: true });
  if (title === null) fields.title = [`Title must be ${MAX_TITLE_LENGTH} characters or fewer.`];
  const mode = body.mode ?? "chat";
  if (mode !== "chat") fields.mode = ["Only chat mode is available."];
  if (Object.keys(fields).length) throw new ValidationError(fields);
  return { body: { title: title || "New conversation", mode } };
}

function validateConversation(req) {
  const fields = {};
  const id = conversationId(req, fields);
  if (Object.keys(fields).length) throw new ValidationError(fields);
  return { params: { conversationId: id } };
}

function validateRename(req) {
  const body = bodyObject(req);
  const fields = {};
  const id = conversationId(req, fields);
  rejectUnknown(body, new Set(["title"]), fields);
  const title = titleValue(body.title);
  if (!title) fields.title = [`Title is required and must be ${MAX_TITLE_LENGTH} characters or fewer.`];
  if (Object.keys(fields).length) throw new ValidationError(fields);
  return { params: { conversationId: id }, body: { title } };
}

function validateMessage(req) {
  const body = bodyObject(req);
  const fields = {};
  const id = conversationId(req, fields);
  rejectUnknown(body, new Set(["requestId", "content", "images", "videos", "agentMode", "provider", "model"]), fields);
  if (!validUuid(body.requestId)) fields.requestId = ["Request ID must be a valid UUID."];
  if (body.agentMode !== undefined && typeof body.agentMode !== "boolean") {
    fields.agentMode = ["Agent mode must be a boolean."];
  }
  const provider = body.provider === undefined ? undefined : body.provider;
  if (provider !== undefined && !["auto", "openai", "gemini", "groq", "local"].includes(provider)) {
    fields.provider = ["Choose a supported AI provider."];
  }
  const model = body.model === undefined ? undefined : body.model;
  if (model !== undefined && (typeof model !== "string" || !/^[A-Za-z0-9._:/-]{1,100}$/.test(model))) {
    fields.model = ["Choose a valid AI model identifier."];
  }
  const content = typeof body.content === "string" ? body.content.trim() : "";
  const images = validateImages(body.images);
  const videos = validateVideos(body.videos);
  if (videos.length) {
    fields.videos = ["Video analysis is not supported. Attach still images from the video instead."];
  }
  if ((!content && !images.length && !videos.length) || content.length > MAX_MESSAGE_LENGTH) {
    fields.content = [`Message text, an image, or a video is required; text must be ${MAX_MESSAGE_LENGTH.toLocaleString()} characters or fewer.`];
  }
  if (Object.keys(fields).length) throw new ValidationError(fields);
  return { params: { conversationId: id }, body: {
    requestId: body.requestId,
    content,
    agentMode: body.agentMode === true,
    ...(provider ? { provider } : {}),
    ...(model ? { model } : {}),
    images,
    ...(videos.length ? { videos } : {}),
  } };
}

function validateVoiceSession(req) {
  const body = bodyObject(req);
  const fields = {};
  rejectUnknown(body, new Set(["conversationId", "sdp", "provider"]), fields);
  if (body.provider !== undefined && !["gemini", "openai"].includes(body.provider)) {
    fields.provider = ["Choose a supported voice provider."];
  }
  if (!validId(body.conversationId)) {
    fields.conversationId = ["Select a valid conversation."];
  }
  const sdp = typeof body.sdp === "string" ? body.sdp.trim() : "";
  if (body.provider === "gemini" && body.sdp !== undefined) {
    fields.sdp = ["Gemini Live does not accept a WebRTC SDP offer."];
  } else if (body.provider !== "gemini" && (!sdp || sdp.length > MAX_SDP_LENGTH || !/^v=0(?:\r?\n)/.test(sdp))) {
    fields.sdp = ["A valid bounded WebRTC SDP offer is required."];
  }
  if (Object.keys(fields).length) throw new ValidationError(fields);
  return { body: { conversationId: body.conversationId,
    ...(body.provider === "gemini" ? {} : { sdp }),
    ...(body.provider ? { provider: body.provider } : {}),
  } };
}

function validateVideoSession(req) {
  return validateVoiceSession(req);
}

function validateVoiceSessionEnd(req) {
  const fields = {};
  const sessionId = req.params?.sessionId;
  if (!validUuid(sessionId)) fields.sessionId = ["Select a valid voice session."];
  if (Object.keys(fields).length) throw new ValidationError(fields);
  return { params: { sessionId } };
}

function transcript(value, maximum) {
  if (typeof value !== "string") return null;
  const content = value.trim();
  return content && content.length <= maximum ? content : null;
}

function validateVoiceTurn(req) {
  const body = bodyObject(req);
  const fields = {};
  const id = conversationId(req, fields);
  rejectUnknown(body, new Set([
    "sessionId", "turnId", "userTranscript", "assistantTranscript",
  ]), fields);
  if (!validUuid(body.sessionId)) fields.sessionId = ["Select a valid voice session."];
  if (!validUuid(body.turnId)) fields.turnId = ["Turn ID must be a valid UUID."];
  const userTranscript = transcript(body.userTranscript, MAX_MESSAGE_LENGTH);
  const assistantTranscript = transcript(body.assistantTranscript, MAX_ASSISTANT_LENGTH);
  if (!userTranscript) {
    fields.userTranscript = [`User transcript must be 1-${MAX_MESSAGE_LENGTH} characters.`];
  }
  if (!assistantTranscript) {
    fields.assistantTranscript = [
      `Assistant transcript must be 1-${MAX_ASSISTANT_LENGTH} characters.`,
    ];
  }
  if (Object.keys(fields).length) throw new ValidationError(fields);
  return { params: { conversationId: id }, body: {
    sessionId: body.sessionId, turnId: body.turnId, userTranscript, assistantTranscript,
  } };
}

const MAX_PROMPT_LENGTH = 1000;
const ALLOWED_SIZES = new Set(["1024x1024", "1024x1792", "1792x1024", "512x512", "256x256"]);
const ALLOWED_OPERATIONS = new Set(["generate", "edit"]);
const ALLOWED_STYLES = new Set(["vivid", "natural"]);
const ALLOWED_QUALITIES = new Set(["standard", "hd"]);

function validateMediaGeneration(req) {
  const body = bodyObject(req);
  const fields = {};
  rejectUnknown(body, new Set([
    "requestId", "conversationId", "operation", "prompt", "size", "style", "quality", "referenceImage",
  ]), fields);

  if (!validUuid(body.requestId)) {
    fields.requestId = ["Request ID must be a valid UUID."];
  }
  if (body.conversationId !== undefined && body.conversationId !== null && body.conversationId !== "" && !validId(body.conversationId)) {
    fields.conversationId = ["Select a valid conversation."];
  }

  const operation = body.operation || "generate";
  if (!ALLOWED_OPERATIONS.has(operation)) {
    fields.operation = ["Operation must be 'generate' or 'edit'."];
  }

  const prompt = typeof body.prompt === "string" ? body.prompt.trim() : "";
  if (!prompt || prompt.length > MAX_PROMPT_LENGTH) {
    fields.prompt = [`Prompt is required and must be ${MAX_PROMPT_LENGTH} characters or fewer.`];
  }

  const size = body.size || "1024x1024";
  if (!ALLOWED_SIZES.has(size)) {
    fields.size = ["Size must be a supported resolution."];
  }

  const style = body.style ? String(body.style).toLowerCase() : undefined;
  if (style && !ALLOWED_STYLES.has(style)) {
    fields.style = ["Style must be 'vivid' or 'natural'."];
  }

  const quality = body.quality ? String(body.quality).toLowerCase() : undefined;
  if (quality && !ALLOWED_QUALITIES.has(quality)) {
    fields.quality = ["Quality must be 'standard' or 'hd'."];
  }

  let referenceImages = [];
  if (operation === "edit") {
    if (!body.referenceImage) {
      fields.referenceImage = ["A reference image is required for image editing."];
    } else {
      const inputArr = Array.isArray(body.referenceImage) ? body.referenceImage : [body.referenceImage];
      if (inputArr.length > 1) {
        fields.referenceImage = ["At most one reference image is supported."];
      } else {
        referenceImages = validateImages(inputArr);
      }
    }
  }

  if (Object.keys(fields).length) throw new ValidationError(fields);

  return {
    body: {
      requestId: body.requestId,
      conversationId: body.conversationId || null,
      operation,
      prompt,
      size,
      style,
      quality,
      referenceImages,
    },
  };
}

const ALLOWED_MEMORY_CATEGORIES = new Set([
  "profile", "preferences", "goals", "routines", "interests", "context", "ai_preferences",
]);
const MAX_MEMORY_KEY_LENGTH = 120;
const MAX_MEMORY_VALUE_LENGTH = 1000;

function validateMemoryList(req) {
  const fields = {};
  const category = req.query?.category ? String(req.query.category).toLowerCase() : undefined;
  if (category && !ALLOWED_MEMORY_CATEGORIES.has(category)) {
    fields.category = ["Select a valid memory category."];
  }
  if (Object.keys(fields).length) throw new ValidationError(fields);
  return { query: { category } };
}

function validateMemoryCreate(req) {
  const body = bodyObject(req);
  const fields = {};
  rejectUnknown(body, new Set(["category", "memoryKey", "memoryValue", "importance"]), fields);

  const category = body.category ? String(body.category).toLowerCase() : "context";
  if (!ALLOWED_MEMORY_CATEGORIES.has(category)) {
    fields.category = ["Select a valid memory category."];
  }

  const memoryKey = typeof body.memoryKey === "string" ? body.memoryKey.trim() : "";
  if (!memoryKey || memoryKey.length > MAX_MEMORY_KEY_LENGTH) {
    fields.memoryKey = [`Memory title/key is required and must be ${MAX_MEMORY_KEY_LENGTH} characters or fewer.`];
  }

  const memoryValue = typeof body.memoryValue === "string" ? body.memoryValue.trim() : "";
  if (!memoryValue || memoryValue.length > MAX_MEMORY_VALUE_LENGTH) {
    fields.memoryValue = [`Memory description is required and must be ${MAX_MEMORY_VALUE_LENGTH} characters or fewer.`];
  }

  if (Object.keys(fields).length) throw new ValidationError(fields);
  return {
    body: {
      category,
      memoryKey,
      memoryValue,
      importance: Number.isInteger(body.importance) ? body.importance : 1,
    },
  };
}

function validateMemoryUpdate(req) {
  const body = bodyObject(req);
  const fields = {};
  const memoryId = positiveInteger(req.params?.memoryId);
  if (!memoryId) fields.memoryId = ["Select a valid memory."];

  rejectUnknown(body, new Set(["category", "memoryKey", "memoryValue", "importance"]), fields);

  const category = body.category ? String(body.category).toLowerCase() : undefined;
  if (category && !ALLOWED_MEMORY_CATEGORIES.has(category)) {
    fields.category = ["Select a valid memory category."];
  }

  const memoryKey = typeof body.memoryKey === "string" ? body.memoryKey.trim() : undefined;
  if (memoryKey !== undefined && (!memoryKey || memoryKey.length > MAX_MEMORY_KEY_LENGTH)) {
    fields.memoryKey = [`Memory title/key must be 1-${MAX_MEMORY_KEY_LENGTH} characters.`];
  }

  const memoryValue = typeof body.memoryValue === "string" ? body.memoryValue.trim() : undefined;
  if (memoryValue !== undefined && (!memoryValue || memoryValue.length > MAX_MEMORY_VALUE_LENGTH)) {
    fields.memoryValue = [`Memory description must be 1-${MAX_MEMORY_VALUE_LENGTH} characters.`];
  }

  if (Object.keys(fields).length) throw new ValidationError(fields);
  return {
    params: { memoryId },
    body: { category, memoryKey, memoryValue, importance: body.importance },
  };
}

function validateMemoryDelete(req) {
  const fields = {};
  const memoryId = positiveInteger(req.params?.memoryId);
  if (!memoryId) fields.memoryId = ["Select a valid memory."];
  if (Object.keys(fields).length) throw new ValidationError(fields);
  return { params: { memoryId } };
}

function validateActionApproval(req) {
  const body = bodyObject(req);
  const fields = {};
  const approvalId = positiveInteger(req.params?.approvalId);
  if (!approvalId) fields.approvalId = ["Select a valid action approval."];
  rejectUnknown(body, new Set(["token"]), fields);
  if (typeof body.token !== "string" || !/^[A-Za-z0-9_-]{43}$/.test(body.token)) {
    fields.token = ["A valid action approval token is required."];
  }
  if (Object.keys(fields).length) throw new ValidationError(fields);
  return { params: { approvalId }, body: { token: body.token } };
}

module.exports = {
  MAX_MESSAGE_LENGTH,
  MAX_CONTEXT_MESSAGE_LENGTH,
  MAX_TITLE_LENGTH,
  MAX_PROMPT_LENGTH,
  validateList,
  validateCreate,
  validateConversation,
  validateRename,
  validateMessage,
  validateVoiceSession,
  validateVideoSession,
  validateVoiceSessionEnd,
  validateVoiceTurn,
  validateMediaGeneration,
  validateMemoryList,
  validateMemoryCreate,
  validateMemoryUpdate,
  validateMemoryDelete,
  validateActionApproval,
};

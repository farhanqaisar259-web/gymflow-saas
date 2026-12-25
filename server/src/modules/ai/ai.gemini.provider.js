const config = require("../../config/env");
const { randomUUID } = require("node:crypto");
const { setTimeout: delay } = require("node:timers/promises");
const { AppError } = require("../../shared/errors");
const { normalizeCitation, normalizeCitations } = require("./ai.citations");

const GEMINI_MODELS = Object.freeze([
  "gemini-3.8-flash",
  "gemini-3.7-flash",
  "gemini-3.6-flash",
  "gemini-3.5-flash",
  "gemini-3.5-flash-lite",
]);
const API_ROOT = "https://generativelanguage.googleapis.com/v1beta/models";
const MAX_OUTPUT_TOKENS = 65536;

function unavailable() {
  return new AppError({ status: 503, code: "AI_UNAVAILABLE",
    message: "Gemini AI is temporarily unavailable. Your message was saved; please try again." });
}

function aborted() {
  return new AppError({ status: 499, code: "AI_ABORTED", message: "Generation stopped." });
}

function providerResponseError(response) {
  const status = response.status;
  if (status === 429) return new AppError({ status: 429, code: "AI_RATE_LIMITED",
    message: "Gemini has reached a rate or quota limit. Check Google AI Studio project limits, or try again later." });
  if (status === 401 || status === 403) return new AppError({ status: 502,
    code: "AI_PROVIDER_AUTH", message: "Gemini rejected the configured credentials or project access." });
  if (status === 400) return new AppError({ status: 502, code: "AI_PROVIDER_REQUEST_INVALID",
    message: "Gemini rejected the request configuration. Check model and API compatibility." });
  if ([502, 503, 504].includes(status)) return new AppError({ status: 503, code: "AI_PROVIDER_BUSY",
    message: "Google Gemini is temporarily overloaded or unavailable. Your message was saved; please try again later." });
  return new AppError({ status: 503, code: "AI_UNAVAILABLE",
    message: "Gemini AI is temporarily unavailable. Your message was saved; please try again." });
}

function isSafeProviderError(error) {
  return ["AI_UNAVAILABLE", "AI_RATE_LIMITED", "AI_PROVIDER_AUTH",
    "AI_PROVIDER_REQUEST_INVALID", "AI_PROVIDER_BUSY", "AI_TIMEOUT", "AI_RESPONSE_INCOMPLETE",
    "AI_RESPONSE_BLOCKED"].includes(error?.code);
}

function incomplete() {
  return new AppError({ status: 502, code: "AI_RESPONSE_INCOMPLETE",
    message: "Gemini ended the response before it was complete. Your message was saved; please retry or request a shorter answer." });
}

function checkResult(result) {
  if (result?.error) throw providerResponseError({ status: result.error.code });
  const reason = result?.candidates?.[0]?.finishReason;
  if (result?.promptFeedback?.blockReason || ["SAFETY", "RECITATION", "BLOCKLIST", "PROHIBITED_CONTENT", "SPII", "IMAGE_SAFETY"].includes(reason)) {
    throw new AppError({ status: 422, code: "AI_RESPONSE_BLOCKED",
      message: "Gemini could not answer this request because of its content restrictions. Please rephrase your message." });
  }
  if (reason && reason !== "STOP") throw incomplete();
}

function publicText(result) {
  return (result?.candidates?.[0]?.content?.parts || [])
    .filter((part) => !part.thought && typeof part.text === "string").map((part) => part.text).join("");
}

function isSupportedModel(model) {
  return GEMINI_MODELS.includes(model);
}

function geminiPart(message) {
  const parts = [];
  if (message.content) parts.push({ text: String(message.content) });
  for (const image of Array.isArray(message.images) ? message.images : []) {
    const match = /^data:([^;,]+);base64,([A-Za-z0-9+/]*={0,2})$/.exec(image?.dataUrl || "");
    if (match) parts.push({ inlineData: { mimeType: match[1], data: match[2] } });
  }
  return parts.length ? parts : [{ text: " " }];
}

function geminiContents(messages, continuation = []) {
  const contents = (Array.isArray(messages) ? messages : []).map((message) => ({
    role: message.role === "assistant" ? "model" : "user",
    parts: geminiPart(message),
  }));
  const pendingCalls = new Map();
  for (const item of Array.isArray(continuation) ? continuation : []) {
    if (item?.type === "gemini_model_content" && item.content) {
      contents.push(item.content);
      for (const part of item.content.parts || []) {
        if (part.functionCall?.id) pendingCalls.set(part.functionCall.id, part.functionCall.name);
      }
    } else if (item?.type === "function_call_output") {
      const name = pendingCalls.get(item.call_id);
      if (!name) throw unavailable();
      contents.push({ role: "user", parts: [{
        functionResponse: { id: item.call_id, name, response: { result: item.output } },
      }] });
    }
  }
  return contents;
}

function geminiSchema(schema = {}) {
  const result = {};
  if (typeof schema.description === "string") result.description = schema.description;
  if (typeof schema.type === "string") result.type = schema.type.toUpperCase();
  else if (Array.isArray(schema.type)) result.type = schema.type.find((type) => type !== "null")?.toUpperCase() || "STRING";
  if (Array.isArray(schema.enum)) result.enum = schema.enum;
  if (schema.properties && typeof schema.properties === "object") {
    result.properties = Object.fromEntries(Object.entries(schema.properties)
      .map(([key, value]) => [key, geminiSchema(value)]));
  }
  if (Array.isArray(schema.required)) result.required = schema.required;
  if (schema.items) result.items = geminiSchema(schema.items);
  // Gemini's FunctionDeclaration Schema is a restricted OpenAPI subset and rejects
  // `additionalProperties` in the REST payload. GymFlow still enforces the same
  // closed argument allowlists when it validates and executes every tool call.
  return result;
}

function geminiTools(tools) {
  const declarations = [];
  for (const tool of Array.isArray(tools) ? tools : []) {
    const fn = tool?.function || tool;
    if (tool?.type === "function" && fn?.name) {
      declarations.push({ name: fn.name, description: fn.description || "GymFlow operation",
        parameters: geminiSchema(fn.parameters) });
    } else if (tool?.type === "web_search") {
      // Gemini 3 allows Google Search grounding to be combined with declared functions.
      declarations.push({ googleSearch: {} });
    }
  }
  return declarations.length ? [{ functionDeclarations: declarations.filter((item) => item.name) },
    ...(declarations.some((item) => item.googleSearch) ? [{ googleSearch: {} }] : [])] : undefined;
}

function usageMetadata(usage) {
  if (!usage) return null;
  const inputTokens = Number.isSafeInteger(usage.promptTokenCount) ? usage.promptTokenCount : null;
  const outputTokens = Number.isSafeInteger(usage.candidatesTokenCount) ? usage.candidatesTokenCount : null;
  const totalTokens = Number.isSafeInteger(usage.totalTokenCount) ? usage.totalTokenCount : null;
  return { inputTokens, outputTokens, totalTokens };
}

function citationsFrom(response) {
  const grounding = response?.candidates?.[0]?.groundingMetadata;
  const citations = (grounding?.groundingChunks || []).map((chunk) => ({
    url: chunk?.web?.uri,
    title: chunk?.web?.title,
  }));
  return normalizeCitations(citations.map(normalizeCitation).filter(Boolean));
}

function createGeminiProvider(options = {}) {
  const apiKey = options.apiKey ?? config.ai.geminiApiKey;
  const defaultModel = options.model || config.ai.geminiModel;
  const maxOutputTokens = options.maxOutputTokens || config.ai.geminiMaxOutputTokens;
  const fetchImpl = options.fetchImpl || globalThis.fetch;
  const requestTimeoutMs = options.timeout || 60000;
  const retryDelayMs = options.retryDelayMs ?? 500;
  const diagnostic = options.onDiagnostic || ((event) => console.warn("[gemini]", JSON.stringify(event)));

  function wrapError(error, signal) {
    if (error?.code === "AI_ABORTED" || signal?.aborted) return aborted();
    if (isSafeProviderError(error)) return error;
    const timedOut = error?.name === "TimeoutError";
    diagnostic({ event: timedOut ? "timeout" : "transport_or_stream_failure" });
    return timedOut ? new AppError({ status: 504, code: "AI_TIMEOUT",
      message: "Gemini took too long to respond. Your message was saved; please try again later." }) : incomplete();
  }

  async function request(model, contents, { instructions, tools, signal, stream = false,
    fallbackWithoutGrounding = false, searchUnavailable = false } = {}) {
    if (!apiKey || typeof fetchImpl !== "function" || !isSupportedModel(model)) throw unavailable();
    const url = `${API_ROOT}/${encodeURIComponent(model)}:${stream ? "streamGenerateContent?alt=sse" : "generateContent"}`;
    const body = {
      contents,
      ...(instructions ? { systemInstruction: { parts: [{ text: instructions }] } } : {}),
      generationConfig: { maxOutputTokens: Math.min(maxOutputTokens, MAX_OUTPUT_TOKENS) },
      ...(tools?.length ? { tools } : {}),
    };
    const timeoutSignal = AbortSignal.timeout(requestTimeoutMs);
    const requestSignal = signal ? AbortSignal.any([signal, timeoutSignal]) : timeoutSignal;
    const requestOptions = {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-goog-api-key": apiKey,
        ...(stream ? { Accept: "text/event-stream" } : {}) },
      body: JSON.stringify(body),
      signal: requestSignal,
    };
    let response = await fetchImpl(url, requestOptions);
    // Retry only a rejected HTTP request, never after streaming starts, never 429.
    if ([502, 503, 504].includes(response.status)) {
      diagnostic({ event: "transient_http_retry", status: response.status });
      try { await response.body?.cancel(); } catch {}
      await delay(retryDelayMs, undefined, { signal: requestSignal });
      response = await fetchImpl(url, requestOptions);
    }
    if (!response.ok) {
      // Search grounding can have a separate quota from ordinary text generation. Keep
      // basic chat usable when only that optional feature is exhausted.
      const onlyGrounding = Array.isArray(tools) && tools.length === 1 &&
        Object.keys(tools[0] || {}).length === 1 && tools[0].googleSearch;
      if ([400, 429].includes(response.status) && fallbackWithoutGrounding && onlyGrounding) {
        diagnostic({ event: "grounding_fallback", status: response.status });
        try { await response.body?.cancel(); } catch {}
        return request(model, contents, { instructions: `${instructions || ""}\nWeb Search is unavailable for this response. Do not claim to verify current facts; disclose this limitation for time-sensitive questions.`,
          signal, stream, searchUnavailable: true });
      }
      diagnostic({ event: "http_failure", status: response.status });
      try { await response.body?.cancel(); } catch {}
      throw providerResponseError(response);
    }
    return { response, searchUnavailable };
  }

  async function generateReply({ messages, instructions, profileVersion, model = defaultModel, signal }) {
    try {
      const { response, searchUnavailable } = await request(model, geminiContents(messages), {
        instructions, signal, tools: [{ googleSearch: {} }], fallbackWithoutGrounding: true,
      });
      const result = await response.json();
      checkResult(result);
      const candidate = result?.candidates?.[0];
      const content = publicText(result).trim();
      if (!content) throw unavailable();
      return { content, providerResponseId: null, model, usage: usageMetadata(result.usageMetadata),
        citations: citationsFrom(result), webSearchUsed: Boolean(candidate?.groundingMetadata), searchUnavailable };
    } catch (error) {
      throw wrapError(error, signal);
    }
  }

  async function *streamReply({ messages, instructions, profileVersion, model = defaultModel, signal }) {
    try {
      const { response, searchUnavailable } = await request(model, geminiContents(messages), {
        instructions, signal, stream: true, tools: [{ googleSearch: {} }], fallbackWithoutGrounding: true,
      });
      if (!response.body?.getReader) throw unavailable();
      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";
      let fullText = "";
      let usage = null;
      let stopped = false;
      let webSearchUsed = false;
      let citations = [];
      function *consume(block) {
        const data = block.split(/\r?\n/).filter((line) => line.startsWith("data:"))
          .map((line) => line.slice(5).trim()).join("\n");
        if (!data || data === "[DONE]") return;
        const result = JSON.parse(data);
        checkResult(result);
        const candidate = result?.candidates?.[0];
        if (candidate?.finishReason === "STOP") stopped = true;
        if (result.usageMetadata) usage = usageMetadata(result.usageMetadata);
        const text = publicText(result);
        if (text) { fullText += text; yield { type: "delta", delta: text }; }
        if (candidate?.groundingMetadata) {
          webSearchUsed = true;
          yield { type: "research", status: "using_sources" };
          const next = citationsFrom(result).filter((item) => !citations.some(({ url }) => url === item.url));
          citations = normalizeCitations([...citations, ...next]);
          for (const citation of next) yield { type: "citation", citation };
        }
      }
      try {
        while (true) {
          if (signal?.aborted) throw aborted();
          const { done, value } = await reader.read();
          buffer += decoder.decode(value || new Uint8Array(), { stream: !done });
          let match;
          while ((match = /\r?\n\r?\n/.exec(buffer))) {
            const block = buffer.slice(0, match.index);
            buffer = buffer.slice(match.index + match[0].length);
            yield* consume(block);
          }
          if (buffer.length > 2 * 1024 * 1024) throw incomplete();
          if (done) break;
        }
        if (buffer.trim()) yield* consume(buffer);
      } finally {
        try { await reader.cancel(); } catch {}
        reader.releaseLock();
      }
      if (!fullText.trim() || !stopped) throw incomplete();
      yield { type: "completed", providerResponseId: null, model,
        usage, citations, webSearchUsed, searchUnavailable };
    } catch (error) {
      throw wrapError(error, signal);
    }
  }

  async function createAgentResponse({ messages, continuation = [], instructions,
    profileVersion, tools, signal, model = defaultModel }) {
    try {
      const bodyTools = geminiTools(tools);
      const { response } = await request(model, geminiContents(messages, continuation), {
        instructions, signal, tools: bodyTools,
      });
      const result = await response.json();
      checkResult(result);
      const candidate = result?.candidates?.[0];
      const modelContent = candidate?.content ? structuredClone(candidate.content) : null;
      const calls = [];
      for (const part of modelContent?.parts || []) {
        if (!part.functionCall) continue;
        const callId = part.functionCall.id || randomUUID();
        part.functionCall.id = callId;
        calls.push({ callId, name: part.functionCall.name,
          arguments: JSON.stringify(part.functionCall.args || {}) });
      }
      const content = publicText(result).trim();
      if (!content && !calls.length) throw unavailable();
      return { content, calls,
        output: calls.length ? [{ type: "gemini_model_content", content: modelContent }] : [],
        providerResponseId: null, model, usage: usageMetadata(result.usageMetadata),
        citations: citationsFrom(result), webSearchUsed: Boolean(candidate?.groundingMetadata) };
    } catch (error) {
      throw wrapError(error, signal);
    }
  }

  return { generateReply, streamReply, createAgentResponse, isSupportedModel };
}

module.exports = { createGeminiProvider, GEMINI_MODELS, isSupportedModel,
  geminiContents, geminiSchema, geminiTools, usageMetadata, citationsFrom };

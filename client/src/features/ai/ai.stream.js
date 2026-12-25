import { normalizeAiCitation } from "./ai.citations.js";

export class AiStreamError extends Error {
  constructor(message, code = "AI_STREAM_ERROR") {
    super(message);
    this.name = "AiStreamError";
    this.code = code;
  }
}

function parseEvent(block) {
  let event = "";
  const data = [];
  for (const line of block.split(/\r?\n/)) {
    if (!line || line.startsWith(":")) continue;
    const separator = line.indexOf(":");
    const field = separator === -1 ? line : line.slice(0, separator);
    const value = separator === -1 ? "" : line.slice(separator + 1).replace(/^ /, "");
    if (field === "event") event = value;
    if (field === "data") data.push(value);
  }
  if (!event && !data.length && block.split(/\r?\n/).every((line) => !line || line.startsWith(":"))) return null;
  if (!event || !data.length) throw new AiStreamError("The AI response stream was malformed.");
  let payload;
  try {
    payload = JSON.parse(data.join("\n"));
  } catch {
    throw new AiStreamError("The AI response stream was malformed.");
  }
  return { event, payload };
}

export async function consumeAiStream(body, onEvent = () => {}) {
  if (!body?.getReader) throw new AiStreamError("The browser could not read the AI response stream.");
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  let started = false;
  let completed = null;
  try {
    while (true) {
      const { done, value } = await reader.read();
      buffer += decoder.decode(value || new Uint8Array(), { stream: !done });
      let boundary = buffer.search(/\r?\n\r?\n/);
      while (boundary !== -1) {
        const block = buffer.slice(0, boundary);
        const separator = /^\r\n\r\n/.test(buffer.slice(boundary)) ? 4 : 2;
        buffer = buffer.slice(boundary + separator);
        if (block.trim()) {
          const parsed = parseEvent(block);
          if (!parsed) { boundary = buffer.search(/\r?\n\r?\n/); continue; }
          if (!["message.started", "message.delta", "message.citation", "message.completed",
            "message.error", "research.status"]
            .includes(parsed.event)) {
            throw new AiStreamError("The AI response stream contained an unsupported event.");
          }
          if (completed || (parsed.event !== "message.started" && !started) ||
              (parsed.event === "message.started" && started)) {
            throw new AiStreamError("The AI response stream lifecycle was invalid.");
          }
          if (parsed.event === "message.delta" && typeof parsed.payload?.delta !== "string") {
            throw new AiStreamError("The AI response stream was malformed.");
          }
          if (parsed.event === "research.status" &&
              !["searching", "using_sources"].includes(parsed.payload?.status)) {
            throw new AiStreamError("The AI response stream was malformed.");
          }
          if (parsed.event === "message.citation") {
            const citation = normalizeAiCitation(parsed.payload);
            if (!citation) throw new AiStreamError("The AI response stream was malformed.");
            parsed.payload = citation;
          }
          if (parsed.event === "message.error") {
            throw new AiStreamError(
              parsed.payload?.message || "The AI response could not be completed.",
              parsed.payload?.code
            );
          }
          if (parsed.event === "message.started") started = true;
          await onEvent(parsed.event, parsed.payload);
          if (parsed.event === "message.completed") completed = parsed.payload;
        }
        boundary = buffer.search(/\r?\n\r?\n/);
      }
      if (done) break;
    }
    if (buffer.trim() || !completed) {
      throw new AiStreamError("The AI response ended before completion.");
    }
    return completed;
  } finally {
    reader.releaseLock();
  }
}

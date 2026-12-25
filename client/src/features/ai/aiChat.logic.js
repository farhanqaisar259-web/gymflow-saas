import { normalizeAiCitation, normalizeAiCitations } from "./ai.citations.js";

export const AI_MESSAGE_LIMIT = 8000;

export const AI_CAPABILITIES = Object.freeze([
  Object.freeze({ key: "chat", label: "Chat", enabled: true }),
  Object.freeze({ key: "agent", label: "Agent", enabled: true }),
  Object.freeze({ key: "coach", label: "Coach", enabled: false }),
  Object.freeze({ key: "research", label: "Web research", enabled: true }),
  Object.freeze({ key: "vision", label: "Vision", enabled: true }),
  Object.freeze({ key: "voice", label: "Voice", enabled: true }),
  Object.freeze({ key: "video", label: "Video", enabled: false }),
  Object.freeze({ key: "studio", label: "Studio", enabled: true }),
]);

export function normalizeAiDraft(value) {
  const content = typeof value === "string" ? value.trim() : "";
  return content && content.length <= AI_MESSAGE_LIMIT ? content : "";
}

export function getAiConversationView({ loading, error, conversations }) {
  if (loading) return "loading";
  if (error) return "error";
  if (!conversations.length) return "empty";
  return "ready";
}

export function upsertAiConversation(conversations, conversation) {
  if (!conversation) return conversations;
  return [conversation, ...conversations.filter(({ id }) => id !== conversation.id)]
    .sort((first, second) => String(second.updatedAt).localeCompare(String(first.updatedAt)));
}

export function mergeAiExchange(messages, exchange) {
  const incoming = [exchange?.userMessage, exchange?.assistantMessage].filter(Boolean);
  if (!incoming.length) return messages;
  const incomingIds = new Set(incoming.map(({ id }) => id));
  const requestId = exchange.userMessage?.clientRequestId;
  const retained = messages.filter((message) =>
    !incomingIds.has(message.id) &&
    (!requestId || message.clientRequestId !== requestId) &&
    (!requestId || message.streamRequestId !== requestId)
  );
  return [...retained, ...incoming].sort((first, second) => {
    const time = new Date(first.createdAt).getTime() - new Date(second.createdAt).getTime();
    if (time) return time;
    if (first.role !== second.role) return first.role === "user" ? -1 : 1;
    return String(first.id).localeCompare(String(second.id));
  });
}

export function beginAiStream(messages, { userMessage, requestId, conversationId }) {
  const streamingMessage = {
    id: `stream-${requestId}`,
    conversationId,
    role: "assistant",
    content: "",
    streamRequestId: requestId,
    deliveryState: "streaming",
    researchStatus: "",
    citations: [],
    createdAt: new Date(new Date(userMessage.createdAt).getTime() + 1).toISOString(),
  };
  return mergeAiExchange(messages, { userMessage }).concat(streamingMessage);
}

export function updateAiResearchStatus(messages, requestId, status) {
  if (!["searching", "using_sources"].includes(status)) return messages;
  return messages.map((message) => message.streamRequestId === requestId
    ? { ...message, researchStatus: status }
    : message);
}

export function appendAiCitation(messages, requestId, value) {
  const citation = normalizeAiCitation(value);
  if (!citation) return messages;
  return messages.map((message) => message.streamRequestId === requestId
    ? { ...message, citations: normalizeAiCitations([...(message.citations || []), citation]) }
    : message);
}

export function appendAiStreamDelta(messages, requestId, delta) {
  if (typeof delta !== "string" || !delta) return messages;
  return messages.map((message) => message.streamRequestId === requestId
    ? { ...message, content: `${message.content}${delta}` }
    : message);
}

export function acknowledgeAiStream(messages, userMessage, requestId) {
  return messages.map((message) => message.clientRequestId === requestId
    ? { ...userMessage, localImages: message.localImages }
    : message);
}

export function failAiStream(messages, requestId, deliveryState = "failed") {
  return messages
    .filter((message) => message.streamRequestId !== requestId)
    .map((message) => message.clientRequestId === requestId
      ? { ...message, deliveryState }
      : message);
}

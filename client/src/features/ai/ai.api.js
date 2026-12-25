import { apiRequest, apiStream } from "../../api/client.js";
import { consumeAiStream } from "./ai.stream.js";

export async function listAiConversations(organizationId, { page = 1, pageSize = 100 } = {}) {
  return apiRequest(`/ai/conversations?page=${page}&pageSize=${pageSize}`, { organizationId });
}

export async function getAiProviders(organizationId) {
  const response = await apiRequest("/ai/providers", { organizationId });
  return response.data;
}

export async function createAiConversation(organizationId, input = {}) {
  const response = await apiRequest("/ai/conversations", {
    method: "POST",
    organizationId,
    body: { mode: "chat", ...input },
  });
  return response.data;
}

export async function getAiConversation(organizationId, conversationId) {
  const response = await apiRequest(`/ai/conversations/${conversationId}`, { organizationId });
  return response.data;
}

export async function renameAiConversation(organizationId, conversationId, title) {
  const response = await apiRequest(`/ai/conversations/${conversationId}`, {
    method: "PATCH",
    organizationId,
    body: { title },
  });
  return response.data;
}

export async function deleteAiConversation(organizationId, conversationId) {
  return apiRequest(`/ai/conversations/${conversationId}`, {
    method: "DELETE",
    organizationId,
  });
}

export async function sendAiMessage(organizationId, conversationId, input) {
  const response = await apiRequest(`/ai/conversations/${conversationId}/messages`, {
    method: "POST",
    organizationId,
    body: input,
  });
  return response.data;
}

export async function streamAiMessage(organizationId, conversationId, input,
  { signal, onEvent } = {}) {
  const response = await apiStream(`/ai/conversations/${conversationId}/messages/stream`, {
    method: "POST",
    organizationId,
    body: input,
    signal,
  });
  return consumeAiStream(response.body, onEvent);
}

export async function confirmAiAction(organizationId, approvalId, token) {
  const response = await apiRequest(`/ai/actions/${approvalId}/confirm`, {
    method: "POST",
    organizationId,
    body: { token },
  });
  return response.data;
}

export async function rejectAiAction(organizationId, approvalId, token) {
  const response = await apiRequest(`/ai/actions/${approvalId}/reject`, {
    method: "POST",
    organizationId,
    body: { token },
  });
  return response.data;
}

export async function createAiVoiceSession(organizationId, conversationId, sdp, provider = "openai") {
  const response = await apiRequest("/ai/voice/session", {
    method: "POST",
    organizationId,
    body: { conversationId, ...(provider === "gemini" ? { provider } : { sdp }) },
  });
  return response.data;
}

export async function createAiVideoSession(organizationId, conversationId, sdp) {
  const response = await apiRequest("/ai/video/session", {
    method: "POST",
    organizationId,
    body: { conversationId, sdp },
  });
  return response.data;
}

export async function endAiVoiceSession(organizationId, sessionId) {
  return apiRequest(`/ai/voice/session/${sessionId}`, {
    method: "DELETE",
    organizationId,
  });
}

export async function persistAiVoiceTurn(organizationId, conversationId, input) {
  const response = await apiRequest(`/ai/conversations/${conversationId}/voice/turns`, {
    method: "POST",
    organizationId,
    body: input,
  });
  return response.data;
}

export async function generateAiMedia(organizationId, input) {
  const response = await apiRequest("/ai/media", {
    method: "POST",
    organizationId,
    body: input,
  });
  return response.data;
}

export async function streamAiMedia(organizationId, input, { signal, onEvent } = {}) {
  const response = await apiStream("/ai/media/stream", {
    method: "POST",
    organizationId,
    body: input,
    signal,
  });
  return consumeAiStream(response.body, onEvent);
}

export async function listAiMemories(organizationId, { category } = {}) {
  const param = category ? `?category=${encodeURIComponent(category)}` : "";
  const response = await apiRequest(`/ai/memories${param}`, { organizationId });
  return response.data;
}

export async function createAiMemory(organizationId, input) {
  const response = await apiRequest("/ai/memories", {
    method: "POST",
    organizationId,
    body: input,
  });
  return response.data;
}

export async function updateAiMemory(organizationId, memoryId, input) {
  const response = await apiRequest(`/ai/memories/${memoryId}`, {
    method: "PUT",
    organizationId,
    body: input,
  });
  return response.data;
}

export async function deleteAiMemory(organizationId, memoryId) {
  return apiRequest(`/ai/memories/${memoryId}`, {
    method: "DELETE",
    organizationId,
  });
}

export async function clearAiMemories(organizationId) {
  const response = await apiRequest("/ai/memories", {
    method: "DELETE",
    organizationId,
  });
  return response.data;
}

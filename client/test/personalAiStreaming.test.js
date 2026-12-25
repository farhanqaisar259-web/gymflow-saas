import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { AiStreamError, consumeAiStream } from "../src/features/ai/ai.stream.js";
import {
  acknowledgeAiStream,
  appendAiStreamDelta,
  beginAiStream,
  failAiStream,
  mergeAiExchange,
} from "../src/features/ai/aiChat.logic.js";

const encoder = new TextEncoder();
const pageSource = fs.readFileSync(
  new URL("../src/features/ai/PersonalAiPage.jsx", import.meta.url), "utf8"
);
const apiSource = fs.readFileSync(new URL("../src/features/ai/ai.api.js", import.meta.url), "utf8");
const clientSource = fs.readFileSync(new URL("../src/api/client.js", import.meta.url), "utf8");
const cssSource = fs.readFileSync(new URL("../src/features/ai/ai.css", import.meta.url), "utf8");

function bodyFrom(chunks) {
  return new ReadableStream({
    start(controller) {
      for (const chunk of chunks) controller.enqueue(encoder.encode(chunk));
      controller.close();
    },
  });
}

function event(name, data) {
  return `event: ${name}\ndata: ${JSON.stringify(data)}\n\n`;
}

test("SSE keepalive comments are ignored without weakening event validation", async () => {
  const events = [];
  const result = await consumeAiStream(bodyFrom([
    ": keepalive\r\n\r\n", event("message.started", {}),
    ": keepalive\n\n", event("message.completed", { done: true }), ": keepalive\n\n",
  ]), (name) => events.push(name));
  assert.deepEqual(result, { done: true });
  assert.deepEqual(events, ["message.started", "message.completed"]);
});

test("SSE parser renders multiple text deltas incrementally and completes once", async () => {
  const exchange = {
    conversation: { id: "conversation-1" },
    userMessage: { id: "user-1", role: "user", content: "Hi", clientRequestId: "request-1" },
    assistantMessage: { id: "assistant-1", role: "assistant", content: "Hello world" },
    duplicate: false,
  };
  const source = event("message.started", { userMessage: exchange.userMessage }) +
    event("message.delta", { delta: "Hello" }) +
    event("message.delta", { delta: " world" }) +
    event("message.completed", exchange);
  const seen = [];
  const completed = await consumeAiStream(bodyFrom([
    source.slice(0, 17), source.slice(17, 63), source.slice(63),
  ]), (name, data) => seen.push([name, data]));
  assert.deepEqual(seen.map(([name]) => name), [
    "message.started", "message.delta", "message.delta", "message.completed",
  ]);
  assert.equal(seen.filter(([name]) => name === "message.delta")
    .map(([, data]) => data.delta).join(""), "Hello world");
  assert.equal(completed.assistantMessage.id, "assistant-1");
});

test("SSE parser rejects server errors, malformed JSON, invalid lifecycle, and truncation", async () => {
  await assert.rejects(() => consumeAiStream(bodyFrom([
    event("message.started", {}) + event("message.error", {
      code: "AI_UNAVAILABLE", message: "Safe retry message",
    }),
  ])), (error) => {
    assert.equal(error.code, "AI_UNAVAILABLE");
    assert.equal(error.message, "Safe retry message");
    return true;
  });
  for (const source of [
    "event: message.started\ndata: {bad}\n\n",
    event("message.delta", { delta: "before start" }),
    event("message.started", {}),
    event("message.started", {}) + event("message.delta", { wrong: true }),
    event("unknown.event", {}),
  ]) await assert.rejects(() => consumeAiStream(bodyFrom([source])), AiStreamError);
});

test("stream reader propagates browser cancellation and releases its lock", async () => {
  let released = false;
  const abortError = new DOMException("Stopped", "AbortError");
  const body = { getReader: () => ({
    read: async () => { throw abortError; },
    releaseLock: () => { released = true; },
  }) };
  await assert.rejects(() => consumeAiStream(body), { name: "AbortError" });
  assert.equal(released, true);
});

test("stream state appends deltas and finalizes without duplicate messages", () => {
  const requestId = "request-1";
  const optimistic = { id: "pending", conversationId: "conversation-1", role: "user",
    content: "Hi", clientRequestId: requestId, createdAt: "2026-01-01T00:00:00Z" };
  let messages = beginAiStream([], {
    userMessage: optimistic, requestId, conversationId: "conversation-1",
  });
  assert.deepEqual(messages.map(({ role }) => role), ["user", "assistant"]);
  assert.equal(messages[1].deliveryState, "streaming");
  const persistedUser = { ...optimistic, id: "user-1" };
  messages = acknowledgeAiStream(messages, persistedUser, requestId);
  messages = appendAiStreamDelta(messages, requestId, "Hello");
  messages = appendAiStreamDelta(messages, requestId, " world");
  assert.equal(messages[1].content, "Hello world");
  messages = mergeAiExchange(messages, {
    userMessage: persistedUser,
    assistantMessage: { id: "assistant-1", conversationId: "conversation-1",
      role: "assistant", content: "Hello world", replyToMessageId: "user-1",
      createdAt: "2026-01-01T00:00:01Z" },
  });
  assert.deepEqual(messages.map(({ id }) => id), ["user-1", "assistant-1"]);
  assert.equal(messages.filter(({ role }) => role === "assistant").length, 1);
});

test("failed or cancelled stream removes temporary assistant and keeps retryable user", () => {
  const requestId = "request-2";
  const userMessage = { id: "user-2", conversationId: "conversation-1", role: "user",
    content: "Retry me", clientRequestId: requestId, createdAt: "2026-01-01T00:00:00Z" };
  const messages = beginAiStream([], {
    userMessage, requestId, conversationId: "conversation-1",
  });
  const failed = failAiStream(messages, requestId, "failed");
  const cancelled = failAiStream(messages, requestId, "cancelled");
  assert.equal(failed.length, 1);
  assert.equal(failed[0].deliveryState, "failed");
  assert.equal(cancelled.length, 1);
  assert.equal(cancelled[0].deliveryState, "cancelled");
});

test("Personal AI uses streaming by default with stop, retry, recovery, and auto-scroll UX", () => {
  for (const pattern of [
    /streamAiMessage\(/, /new AbortController\(\)/, /streamAbortRef\.current\?\.abort\(\)/,
    /aria-label="Stop generating"/, /Stop generating/, /message\.delta/,
    /appendAiStreamDelta/, /mergeAiExchange/, /failAiStream/, /Retry response/,
    /setSending\(false\)/, /scrollIntoView/, /disabled=\{sending/,
  ]) assert.match(pageSource, pattern);
  assert.match(cssSource, /ai-stream-cursor/);
  assert.match(cssSource, /prefers-reduced-motion/);
});

test("streaming API retains shared auth, organization, CSRF, and AbortSignal behavior", () => {
  assert.match(apiSource, /messages\/stream/);
  assert.match(apiSource, /signal/);
  assert.match(apiSource, /consumeAiStream/);
  assert.match(clientSource, /Accept", "text\/event-stream"/);
  assert.match(clientSource, /X-Organization-Id/);
  assert.match(clientSource, /X-CSRF-Token/);
  assert.match(clientSource, /credentials: "include"/);
});

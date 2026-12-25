import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import {
  citationsForMessage,
  normalizeAiCitation,
  normalizeAiCitations,
} from "../src/features/ai/ai.citations.js";
import { consumeAiStream, AiStreamError } from "../src/features/ai/ai.stream.js";
import {
  appendAiCitation,
  appendAiStreamDelta,
  beginAiStream,
  mergeAiExchange,
  updateAiResearchStatus,
} from "../src/features/ai/aiChat.logic.js";

const encoder = new TextEncoder();

function bodyFrom(chunks) {
  let index = 0;
  return new ReadableStream({
    pull(controller) {
      if (index === chunks.length) return controller.close();
      controller.enqueue(encoder.encode(chunks[index++]));
    },
  });
}

const source = {
  url: "https://example.gov/current",
  title: "Official current information",
  startIndex: 8,
  endIndex: 11,
};

test("client citation normalization permits HTTPS and rejects injection schemes", () => {
  assert.deepEqual(normalizeAiCitation(source), source);
  assert.equal(normalizeAiCitation({ ...source, url: "javascript:alert(1)" }), null);
  assert.equal(normalizeAiCitation({ ...source, url: "http://example.com" }), null);
  assert.equal(normalizeAiCitation({ ...source, url: "https://u:p@example.com" }), null);
  assert.equal(normalizeAiCitation({ title: "Missing URL" }), null);
  assert.deepEqual(normalizeAiCitations([source, source]), [source]);
});

test("research SSE streams status, text, citations, and one completed response", async () => {
  const events = [];
  const completed = await consumeAiStream(bodyFrom([
    "event: message.started\ndata: {\"userMessage\":{}}\n\n",
    "event: research.status\ndata: {\"status\":\"searching\"}\n\n",
    "event: message.delta\ndata: {\"delta\":\"Current \"}\n\n",
    `event: message.citation\ndata: ${JSON.stringify(source)}\n\n`,
    "event: research.status\ndata: {\"status\":\"using_sources\"}\n\n",
    "event: message.delta\ndata: {\"delta\":\"answer\"}\n\n",
    `event: message.completed\ndata: ${JSON.stringify({ assistantMessage: {
      id: "assistant-1", role: "assistant", content: "Current answer",
      metadata: { citations: [source], webSearchUsed: true },
    } })}\n\n`,
  ]), (event, payload) => events.push([event, payload]));
  assert.deepEqual(events.map(([event]) => event), [
    "message.started", "research.status", "message.delta", "message.citation",
    "research.status", "message.delta", "message.completed",
  ]);
  assert.equal(events.find(([event]) => event === "message.citation")[1].url, source.url);
  assert.equal(completed.assistantMessage.metadata.citations.length, 1);
});

test("research SSE rejects unsafe citations and unsupported status values", async () => {
  for (const block of [
    "event: message.citation\ndata: {\"url\":\"javascript:alert(1)\",\"title\":\"Bad\"}\n\n",
    "event: research.status\ndata: {\"status\":\"internal_reasoning\"}\n\n",
  ]) {
    await assert.rejects(() => consumeAiStream(bodyFrom([
      "event: message.started\ndata: {}\n\n", block,
      "event: message.completed\ndata: {}\n\n",
    ])), AiStreamError);
  }
});

test("research stream state updates progressively and finalizes without duplication", () => {
  const requestId = "request-1";
  const user = { id: "pending", role: "user", content: "Latest news?",
    clientRequestId: requestId, createdAt: "2026-01-01T00:00:00Z" };
  let messages = beginAiStream([], { userMessage: user, requestId, conversationId: "c1" });
  messages = updateAiResearchStatus(messages, requestId, "searching");
  messages = appendAiStreamDelta(messages, requestId, "Current answer");
  messages = appendAiCitation(messages, requestId, source);
  messages = appendAiCitation(messages, requestId, source);
  const temporary = messages.find(({ streamRequestId }) => streamRequestId === requestId);
  assert.equal(temporary.researchStatus, "searching");
  assert.equal(temporary.content, "Current answer");
  assert.deepEqual(temporary.citations, [source]);
  messages = mergeAiExchange(messages, {
    userMessage: { ...user, id: "user-1" },
    assistantMessage: { id: "assistant-1", role: "assistant", content: "Current answer",
      replyToMessageId: "user-1", metadata: { citations: [source], webSearchUsed: true },
      createdAt: "2026-01-01T00:00:01Z" },
  });
  assert.deepEqual(messages.map(({ id }) => id), ["user-1", "assistant-1"]);
  assert.deepEqual(citationsForMessage(messages[1]), [source]);
});

test("normal and reopened messages render only their persisted citation metadata", () => {
  assert.deepEqual(citationsForMessage({ role: "assistant", metadata: { citations: [] } }), []);
  assert.deepEqual(citationsForMessage({ role: "assistant", metadata: {
    citations: [source, { ...source, url: "javascript:alert(1)" }],
  } }), [source]);
});

test("Personal AI renders safe source links and user-facing research status without raw HTML", async () => {
  const page = await readFile(new URL("../src/features/ai/PersonalAiPage.jsx", import.meta.url), "utf8");
  assert.match(page, /Searching the web\.\.\./);
  assert.match(page, /Using web sources\.\.\./);
  assert.match(page, /Web research used/);
  assert.match(page, /className="ai-sources"/);
  assert.match(page, /target="_blank"/);
  assert.match(page, /rel="noopener noreferrer"/);
  assert.match(page, /citationsForMessage/);
  assert.doesNotMatch(page, /dangerouslySetInnerHTML/);
  assert.doesNotMatch(page, /tool_call|reasoning_summary/);
});

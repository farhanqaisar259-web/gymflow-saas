import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import {
  AI_CAPABILITIES,
  AI_MESSAGE_LIMIT,
  getAiConversationView,
  mergeAiExchange,
  normalizeAiDraft,
  upsertAiConversation,
} from "../src/features/ai/aiChat.logic.js";

const appSource = fs.readFileSync(new URL("../src/App.jsx", import.meta.url), "utf8");
const layoutSource = fs.readFileSync(new URL("../src/layouts/AppLayout.jsx", import.meta.url), "utf8");
const pageSource = fs.readFileSync(
  new URL("../src/features/ai/PersonalAiPage.jsx", import.meta.url), "utf8"
);
const apiSource = fs.readFileSync(new URL("../src/features/ai/ai.api.js", import.meta.url), "utf8");
const cssSource = fs.readFileSync(new URL("../src/features/ai/ai.css", import.meta.url), "utf8");

test("Personal AI has a protected route and nested-route-aware sidebar item", () => {
  assert.match(appSource, /path="\/ai" element=\{<PersonalAiPage \/>\}/);
  assert.ok(layoutSource.includes('<NavigationLink end={false} icon="sparkles"'));
  assert.ok(layoutSource.includes('to="/ai">Personal AI</NavigationLink>'));
});

test("Personal AI exposes supported chat, agent, research, vision, voice, and studio capabilities honestly", () => {
  assert.deepEqual(AI_CAPABILITIES.find(({ key }) => key === "chat"), {
    key: "chat", label: "Chat", enabled: true,
  });
  assert.equal(AI_CAPABILITIES.find(({ key }) => key === "agent").enabled, true);
  assert.equal(AI_CAPABILITIES.find(({ key }) => key === "research").enabled, true);
  assert.equal(AI_CAPABILITIES.find(({ key }) => key === "vision").enabled, true);
  assert.equal(AI_CAPABILITIES.find(({ key }) => key === "voice").enabled, true);
  assert.equal(AI_CAPABILITIES.find(({ key }) => key === "video").enabled, false);
  assert.equal(AI_CAPABILITIES.find(({ key }) => key === "studio").enabled, true);
  assert.ok(AI_CAPABILITIES.filter(({ key }) => !["chat", "agent", "research", "vision", "voice", "studio"].includes(key))
    .every(({ enabled }) => !enabled));
  for (const key of ["agent", "research", "vision", "voice", "studio"]) {
    assert.ok(AI_CAPABILITIES.some((capability) => capability.key === key));
  }
  assert.match(pageSource, /!capability\.enabled && <small>Later<\/small>/);
});

test("chat state helpers cover loading, errors, empty history, and bounded drafts", () => {
  assert.equal(getAiConversationView({ loading: true, error: "", conversations: [] }), "loading");
  assert.equal(getAiConversationView({ loading: false, error: "failed", conversations: [] }), "error");
  assert.equal(getAiConversationView({ loading: false, error: "", conversations: [] }), "empty");
  assert.equal(getAiConversationView({ loading: false, error: "", conversations: [{}] }), "ready");
  assert.equal(normalizeAiDraft("  Hello  "), "Hello");
  assert.equal(normalizeAiDraft("x".repeat(AI_MESSAGE_LIMIT + 1)), "");
  assert.equal(normalizeAiDraft(null), "");
});

test("conversation updates remain unique and newest-first", () => {
  const conversations = [
    { id: "a", title: "Old", updatedAt: "2026-01-01T00:00:00Z" },
    { id: "b", title: "Second", updatedAt: "2026-01-02T00:00:00Z" },
  ];
  const result = upsertAiConversation(conversations, {
    id: "a", title: "Renamed", updatedAt: "2026-01-03T00:00:00Z",
  });
  assert.deepEqual(result.map(({ id }) => id), ["a", "b"]);
  assert.equal(result[0].title, "Renamed");
  assert.equal(result.filter(({ id }) => id === "a").length, 1);
});

test("message exchange replaces optimistic user data and renders user before assistant", () => {
  const requestId = "request-1";
  const current = [{ id: "pending", role: "user", content: "Hello",
    clientRequestId: requestId, createdAt: "2026-01-01T00:00:00Z" }];
  const result = mergeAiExchange(current, {
    userMessage: { id: "user-1", role: "user", content: "Hello",
      clientRequestId: requestId, createdAt: "2026-01-01T00:00:01Z" },
    assistantMessage: { id: "assistant-1", role: "assistant", content: "Hi",
      replyToMessageId: "user-1", createdAt: "2026-01-01T00:00:02Z" },
  });
  assert.deepEqual(result.map(({ id }) => id), ["user-1", "assistant-1"]);
  assert.equal(result.find(({ role }) => role === "assistant").content, "Hi");
});

test("Personal AI page implements complete interaction and accessible state surfaces", () => {
  for (const pattern of [
    /New Chat/, /ConversationListItem/, /openRename/, /confirmDelete/,
    /ChatMessage/, /ai-message--\$\{message\.role\}/,
    /Loading conversations/, /Loading messages/, /No conversations yet/,
    /ErrorState/, /Retry response/, /crypto\.randomUUID\(\)/,
    /event\.key === "Enter" && !event\.shiftKey/,
    /scrollIntoView/, /aria-live="polite"/, /aria-label="Send message"/,
    /maxLength=\{AI_MESSAGE_LIMIT\}/, /disabled=\{sending/,
    /aria-pressed=\{agentMode\}/, /agentMode, provider, model, images: serializedImages/,
    /gymFlowDataStatus === "permission_denied"/, /gymFlowDataStatus === "failed"/,
    /message\.metadata\?\.agentMode/,
  ]) assert.match(pageSource, pattern);
  assert.match(cssSource, /@media \(max-width:/);
  assert.match(cssSource, /prefers-reduced-motion/);
});

test("dedicated AI API layer uses the shared authenticated client for all endpoints", () => {
  assert.match(apiSource, /import \{ apiRequest, apiStream \} from "\.\.\/\.\.\/api\/client\.js"/);
  for (const name of ["listAiConversations", "createAiConversation", "getAiConversation",
    "renameAiConversation", "deleteAiConversation", "sendAiMessage", "streamAiMessage"]) {
    assert.match(apiSource, new RegExp(`export async function ${name}`));
  }
  assert.match(apiSource, /organizationId/);
  assert.match(apiSource, /getAiProviders/);
  assert.doesNotMatch(apiSource, /userId|organization_id|user_id/);
});

test("Personal AI sends a server-validated provider/model selection and persists it per organization", () => {
  assert.match(pageSource, /Choose AI provider and model/);
  assert.match(pageSource, /gymflow:ai:model:/);
  assert.match(pageSource, /provider, model, images: serializedImages/);
  assert.match(pageSource, /requestError\?\.fields/);
  assert.match(pageSource, /Voice calls use the selected provider's separately configured Live model/);
  assert.match(pageSource, /provider=\{selectedModel.provider\}/);
});

test("agent write proposals use explicit approval controls and shared mutation APIs", () => {
  for (const name of ["confirmAiAction", "rejectAiAction"]) {
    assert.match(apiSource, new RegExp(`export async function ${name}`));
  }
  assert.match(apiSource, /\/ai\/actions\/\$\{approvalId\}\/confirm/);
  assert.match(apiSource, /\/ai\/actions\/\$\{approvalId\}\/reject/);
  assert.match(pageSource, /function ActionApprovalCard/);
  assert.match(pageSource, /Confirm action/);
  assert.match(pageSource, /Rejected — no change was made/);
  assert.match(pageSource, /Expired — ask the agent for a new proposal/);
  assert.match(pageSource, /Failed — this proposal cannot be replayed/);
  assert.match(pageSource, /GymFlow confirmed the action successfully/);
  assert.match(pageSource, /localStorage\.setItem\(`gymflow:ai:agent:/);
  assert.match(cssSource, /\.ai-action-card--completed/);
});

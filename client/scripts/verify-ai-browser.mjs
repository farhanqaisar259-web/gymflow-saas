// Isolated full-stack browser test: real auth/CSRF/routes/service, in-memory data,
// fake Google responses + fake microphone. --live-text enables ONE real chat turn.
// No production login/session/database is read or changed; no Smart Actions run.
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { randomUUID } from "node:crypto";
import { spawn } from "node:child_process";
import { readFile, writeFile, mkdtemp, mkdir } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(new URL("../../server/package.json", import.meta.url));
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const serverPath = (file) => path.join(root, "server/src", file);
const poolPath = require.resolve(serverPath("db/pool.js"));
require.cache[poolPath] = { id: poolPath, filename: poolPath, loaded: true, exports: {
  query() { throw new Error("Database access is forbidden in browser verification."); },
  connect() { throw new Error("Database access is forbidden in browser verification."); }, end: async () => {},
} };
const express = require("express");
const { createToken, hashToken } = require(serverPath("modules/auth/tokens.js"));
const config = require(serverPath("config/env.js"));
const { createGeminiProvider } = require(serverPath("modules/ai/ai.gemini.provider.js"));
const live = process.argv.includes("--live-text");
const user = { id: randomUUID(), displayName: "AI Test User", email: "ai-test@example.invalid" };
const organization = { id: randomUUID(), name: "Isolated AI Test", permissions: [] };
const sessionToken = createToken(), csrfToken = createToken();
const authRepository = require(serverPath("modules/auth/auth.repository.js"));
authRepository.findSession = async (hash) => hash === hashToken(sessionToken) ? {
  id: user.id, display_name: user.displayName, email: user.email,
  session_id: randomUUID(), csrf_hash: hashToken(csrfToken), expires_at: new Date(Date.now() + 600000),
} : null;
authRepository.getOrganizationAccess = async (uid, org) => uid === user.id && org === organization.id ? organization : null;
let conversation = { id: randomUUID(), title: "Isolated chat", mode: "chat", messageCount: 0,
  createdAt: new Date().toISOString(), updatedAt: new Date().toISOString() };
const messages = [];
const repository = {
  findConversation: async (org, uid, id) => org === organization.id && uid === user.id && id === conversation.id ? conversation : null,
  listConversations: async () => ({ items: [conversation], total: 1 }),
  listMessages: async () => messages, listRecentMessages: async () => messages,
  findUserMessageByRequest: async (_org, _uid, id) => messages.find((item) => item.clientRequestId === id) || null,
  findAssistantForMessage: async (_org, id) => messages.find((item) => item.replyToMessageId === id) || null,
  createUserMessage: async ({ requestId, content, metadata }) => {
    const message = { id: randomUUID(), conversationId: conversation.id, clientRequestId: requestId,
      role: "user", content, metadata, createdAt: new Date().toISOString() }; messages.push(message); return message;
  },
  createAssistantMessage: async ({ userMessageId, content, metadata }) => {
    const message = { id: randomUUID(), conversationId: conversation.id, replyToMessageId: userMessageId,
      role: "assistant", content, metadata, createdAt: new Date().toISOString() }; messages.push(message); return message;
  },
  generateTitle: async ({ title }) => { conversation = { ...conversation, title }; },
  touchConversation: async () => { conversation.messageCount = messages.length; },
};
let chatRequests = 0, quotaMode = false, inputPayload;
const httpStatuses = [];
const mockFetch = async () => {
  chatRequests++;
  if (quotaMode) return new Response("quota", { status: 429 });
  if (chatRequests === 1) return new Response("busy", { status: 503 });
  const result = { candidates: [{ finishReason: "STOP", content: { parts: [{ text: "There are seven continents on Earth." }] } }] };
  return new Response(`: upstream comment\n\ndata: ${JSON.stringify(result)}\n\n`);
};
const provider = createGeminiProvider({ ...(live ? {} : { apiKey: "test-key" }),
  fetchImpl: live ? async (url, options) => {
    const response = await fetch(url, options); httpStatuses.push(response.status); return response;
  } : mockFetch,
});
const aiModule = require(serverPath("modules/ai/ai.service.js"));
Object.assign(aiModule, aiModule.createAiService({ repository,
  selectProvider: (name, model) => { assert.equal(name, "gemini"); assert.equal(model, config.ai.geminiModel); return provider; },
  executeGymFlowTool: () => { throw new Error("Domain actions are forbidden in this fixture."); },
  memoryService: { getRelevantMemoryContext: async () => ({ count: 0, text: "" }), extractExplicitMemoryCommand: () => null },
}));
const voiceModule = require(serverPath("modules/ai/ai.voice.service.js"));
Object.assign(voiceModule, voiceModule.createVoiceService({ repository, geminiProvider: {
  createSession: async () => ({ token: "auth_tokens/browser-fixture", model: config.ai.geminiLiveModel, voice: "Aoede" }),
} }));
const app = express();
app.use(express.json());
const authenticate = require(serverPath("middleware/authenticate.js"));
app.get("/api/v1/auth/me", authenticate, (_req, res) => res.json({ data: { user, organizations: [organization] } }));
app.use("/api/v1/ai", (req, _res, next) => { if (req.path.endsWith("/messages/stream")) inputPayload = req.body; next(); }, require(serverPath("modules/ai/ai.routes.js")));
app.use((error, _req, res, _next) => res.status(error.status || 500).json({ error: { code: error.code || "TEST_ERROR", message: error.message } }));
app.use(express.static(path.join(root, "client/dist")));
app.get("/{*path}", (_req, res) => res.sendFile(path.join(root, "client/dist/index.html")));
const server = await new Promise((resolve) => { const instance = app.listen(0, "127.0.0.1", () => resolve(instance)); });
const base = `http://127.0.0.1:${server.address().port}`;
let chrome, socket;
const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
try {
  assert.equal((await fetch(`${base}/api/v1/ai/providers`)).status, 401);
  const cookie = `gym_session=${sessionToken}; gym_csrf=${csrfToken}`;
  assert.equal((await fetch(`${base}/api/v1/ai/voice/session`, { method: "POST", headers: {
    Cookie: cookie, "X-Organization-Id": organization.id, "Content-Type": "application/json",
  }, body: JSON.stringify({ conversationId: conversation.id, provider: "gemini" }) })).status, 403);
  assert.equal((await fetch(`${base}/api/v1/ai/providers`, { headers: { Cookie: cookie, "X-Organization-Id": randomUUID() } })).status, 403);
  console.log("PASS real middleware: missing session, missing CSRF, and foreign tenant rejected");
  const profile = await mkdtemp(path.join(tmpdir(), "gymflow-ai-browser-"));
  chrome = spawn(process.env.CHROME_PATH || "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe", [
    "--headless=new", "--disable-gpu", "--no-first-run", "--no-default-browser-check", "--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream",
    "--autoplay-policy=no-user-gesture-required", "--remote-debugging-port=0", `--user-data-dir=${profile}`, "about:blank",
  ], { windowsHide: true, stdio: "ignore" });
  let launchError; chrome.on("error", (error) => { launchError = error; });
  let port;
  for (let i = 0; i < 100; i++) { if (launchError) throw launchError; try { port = Number((await readFile(path.join(profile, "DevToolsActivePort"), "utf8")).split("\n")[0]); break; } catch { await delay(100); } }
  if (!port) throw new Error("Isolated Chrome could not start.");
  const target = await (await fetch(`http://127.0.0.1:${port}/json/new?about:blank`, { method: "PUT" })).json();
  socket = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((resolve, reject) => { socket.onopen = resolve; socket.onerror = reject; });
  let id = 0; const pending = new Map(), failures = [];
  socket.onmessage = ({ data }) => { const message = JSON.parse(data);
    if (message.id) { const request = pending.get(message.id); pending.delete(message.id); if (message.error) request?.reject(new Error(message.error.message)); else request?.resolve(message.result); }
    else if (message.method === "Runtime.exceptionThrown") failures.push(message.params.exceptionDetails.text);
  };
  const cdp = (method, params = {}) => new Promise((resolve, reject) => { const key = ++id; pending.set(key, { resolve, reject }); socket.send(JSON.stringify({ id: key, method, params })); });
  const evaluate = async (expression) => { const result = await cdp("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true }); if (result.exceptionDetails) throw new Error("Browser evaluation failed"); return result.result?.value; };
  async function until(expression, label, timeout = 15000) { const start = Date.now(); while (Date.now() - start < timeout) { if (await evaluate(`Boolean(${expression})`)) return; await delay(100); } throw new Error(`Timed out: ${label}`); }
  async function click(label) { assert.equal(await evaluate(`(() => {const b=[...document.querySelectorAll('button')].find(el=>el.textContent.trim()===${JSON.stringify(label)});if(!b||b.disabled)return false;b.click();return true;})()`), true, `button ${label}`); await delay(50); }
  await cdp("Page.enable"); await cdp("Runtime.enable"); await cdp("Network.enable");
  await cdp("Network.setCookies", { cookies: [
    { name: "gym_session", value: sessionToken, url: base, httpOnly: true, sameSite: "Strict" },
    { name: "gym_csrf", value: csrfToken, url: base, sameSite: "Strict" },
  ] });
  await cdp("Page.addScriptToEvaluateOnNewDocument", { source: `
    window.__voice={packets:0,plays:0,tracks:[],contexts:[]};
    const getMedia=navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
    navigator.mediaDevices.getUserMedia=async(o)=>{if(window.__denyMic)throw new DOMException('Denied','NotAllowedError');const stream=await getMedia(o);window.__voice.tracks.push(...stream.getTracks());return stream;};
    const NativeContext=window.AudioContext;
    window.AudioContext=class extends NativeContext {constructor(...args){super(...args);window.__voice.contexts.push(this);}createBufferSource(){const source=super.createBufferSource();const start=source.start.bind(source);source.start=(...args)=>{window.__voice.plays++;return start(...args);};return source;}};
    window.WebSocket=class {constructor(url){if(!url.includes('auth_tokens%2Fbrowser-fixture'))throw new Error('Unexpected test transport');this.readyState=1;this.bufferedAmount=0;setTimeout(()=>this.onopen?.(),5);}
      send(raw){const m=JSON.parse(raw);if(m.setup){this.emit({setupComplete:{}});setTimeout(()=>{this.emit({serverContent:{inputTranscription:{text:'Hello from the test microphone.'}}});this.emit({serverContent:{outputTranscription:{text:'Hello from Gemini voice.'},modelTurn:{parts:[{inlineData:{mimeType:'audio/pcm;rate=24000',data:btoa(String.fromCharCode(...new Uint8Array(9600)))}}]}}});this.emit({serverContent:{turnComplete:true}});},250);}if(m.realtimeInput?.audio)window.__voice.packets++;}
      emit(m){if(this.readyState===1)setTimeout(()=>this.onmessage?.({data:JSON.stringify(m)}),0);}close(){this.readyState=3;}}
  ` });
  await cdp("Page.navigate", { url: base + "/ai" });
  await until("document.querySelector('#ai-model-picker')?.value.startsWith('gemini:')", "Gemini provider selection");
  await evaluate(`(()=>{const el=document.querySelector('#ai-message');Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype,'value').set.call(el,'How many continents are there on Earth? Answer briefly.');el.dispatchEvent(new Event('input',{bubbles:true}));})()`);
  await click("Send");
  await until("!document.querySelector('[aria-label=\"Stop generating\"]')", "chat completion", 135000);
  const assistant = messages.find((message) => message.role === "assistant");
  console.log(JSON.stringify({ liveGoogleHttpStatuses: httpStatuses, liveText: live, completedAssistant: Boolean(assistant) }));
  if (!assistant) {
    assert.equal(live, true); assert.equal(messages.filter((message) => message.role === "user").length, 1);
    console.log("BLOCKED live chat: provider did not complete; UI preserves the saved user message.");
  } else {
    assert.equal(await evaluate(`document.body.textContent.includes(${JSON.stringify(assistant.content)})`), true);
    assert.equal(inputPayload.provider, "gemini"); assert.equal(inputPayload.model, config.ai.geminiModel);
    assert.equal(messages.length, 2);
    console.log(`PASS browser: ${live ? "REAL GEMINI" : "mock transient 503 retry"} -> authenticated test session -> validator -> service -> saved and rendered answer`);
  }
  await click("Voice call"); await click("Start call");
  await until("window.__voice.packets > 3 && window.__voice.plays > 0", "real audio worklet capture and PCM playback");
  await until("document.body.textContent.includes('Listening')", "voice listening state");
  await click("Mute"); await delay(100);
  const count = await evaluate("window.__voice.packets"); await delay(200); assert.equal(await evaluate("window.__voice.packets"), count);
  await click("Unmute"); await until(`window.__voice.packets>${count}`, "microphone resumes");
  await click("End call"); await until("window.__voice.tracks.every(t=>t.readyState==='ended') && window.__voice.contexts.every(c=>c.state==='closed')", "all call resources released");
  await click("Close");
  await until("document.body.textContent.includes('Hello from Gemini voice.')", "completed voice transcript in chat");
  const voiceMessage = messages.find((message) => message.metadata?.outputMode === "voice");
  assert.equal(voiceMessage.metadata.model, config.ai.geminiLiveModel);
  console.log("PASS browser: fake microphone -> real AudioWorklet PCM -> mocked Live socket -> real Web Audio playback; mute/unmute/end; transcript saved with Gemini model");
  await click("Voice call"); await evaluate("window.__denyMic=true"); await click("Start call");
  await until("document.body.textContent.includes('Microphone permission was denied')", "permission denial");
  assert.equal(failures.length, 0, failures.join("; "));
  const artifacts = path.join(root, "client/test-artifacts/ai"); await mkdir(artifacts, { recursive: true });
  const { data } = await cdp("Page.captureScreenshot", { format: "png" }); await writeFile(path.join(artifacts, live ? "live-text-and-voice.png" : "mock-chat-and-voice.png"), Buffer.from(data, "base64"));
  console.log("PASS browser: permission-denied message and zero runtime exceptions. No real account or physical microphone was used.");
} catch (error) { console.error(error.message); process.exitCode = 1;
} finally { socket?.close(); chrome?.kill(); server.closeAllConnections(); await new Promise((resolve) => server.close(resolve)); }

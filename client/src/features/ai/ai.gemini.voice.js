import { createGeminiAudio } from "./ai.gemini.audio.js";

const LIVE_URL = "wss://generativelanguage.googleapis.com/ws/google.ai.generativelanguage.v1beta.GenerativeService.BidiGenerateContentConstrained";
const SAFE_CODES = new Set(["AI_VOICE_UNAVAILABLE", "AI_RATE_LIMITED", "AI_PROVIDER_AUTH", "AI_PROVIDER_REQUEST_INVALID", "CONFLICT", "UNAUTHENTICATED", "FORBIDDEN"]);

function connectionMessage(code, reason = "") {
  if (/quota|resource.exhausted|rate.limit/i.test(reason) || code === 429) return "Gemini Live has reached a rate or quota limit. Check Google AI Studio project limits and try later.";
  if ([1008, 400, 401, 403, 404].includes(code)) return "Gemini Live rejected the session. Check your Live model, key permissions and project access.";
  return "The Gemini Live connection ended unexpectedly. Please start a new call.";
}

export function createGeminiVoiceCall({ api, onState = () => {}, onTurn = () => {}, onWarning = () => {},
  createAudio = createGeminiAudio, WebSocketClass = globalThis.WebSocket,
  setTimer = setTimeout, clearTimer = clearTimeout, now = Date.now, createId = () => crypto.randomUUID() }) {
  let state = "idle", closed = false, muted = false, session, socket, audio, ready = false;
  let expiryTimer, connectTimer, receive = Promise.resolve(), saving = Promise.resolve();
  let userText = "", assistantText = "", complete = false, interrupted = false;
  function publish(next, detail = {}) { state = next; onState({ state, muted, expiresAt: session?.expiresAt, ...detail }); }
  function send(message) { if (socket?.readyState === 1 && !closed) socket.send(JSON.stringify(message)); }
  async function release(lease) { if (lease) { try { await api.endSession(lease.sessionId); } catch { /* bounded lease still expires */ } } }
  async function cleanup() {
    clearTimer(expiryTimer); clearTimer(connectTimer); ready = false;
    if (socket) { socket.onopen = socket.onmessage = socket.onclose = socket.onerror = null; socket.close(); }
    await audio?.close();
    await saving;
    const lease = session; session = null; await release(lease);
  }
  async function fail(message) {
    if (closed) return;
    closed = true;
    publish("error", { message });
    await cleanup();
  }
  function persist() {
    if (!complete || interrupted || !userText.trim() || !assistantText.trim()) return;
    const input = { sessionId: session.sessionId, turnId: createId(), userTranscript: userText.trim(), assistantTranscript: assistantText.trim() };
    userText = ""; assistantText = ""; complete = false;
    saving = saving.then(() => api.persistTurn(input)).then(onTurn).catch(() => onWarning("A completed voice transcript could not be saved. The call can continue."));
  }
  async function handle(event) {
    const raw = typeof event.data === "string" ? event.data : await event.data.text();
    if (closed) return;
    const message = JSON.parse(raw);
    if (message.error) { await fail(connectionMessage(message.error.code, message.error.status)); return; }
    if (message.setupComplete) { clearTimer(connectTimer); ready = true; publish("listening"); return; }
    if (message.goAway) { await fail("Gemini Live is ending this connection. Start a new call to continue."); return; }
    const content = message.serverContent;
    if (!content) return;
    if (content.interrupted) {
      audio.interrupt(); userText = ""; assistantText = ""; complete = false; interrupted = true;
      publish("interrupted");
    }
    if (content.inputTranscription?.text) {
      userText += content.inputTranscription.text;
      if (!audio.playing) publish("listening");
    }
    if (content.outputTranscription?.text) { interrupted = false; assistantText += content.outputTranscription.text; }
    for (const part of content.modelTurn?.parts || []) {
      if (!part.inlineData) continue;
      interrupted = false; audio.play(part.inlineData); publish("ai_speaking");
    }
    if (userText.length > 6000 || assistantText.length > 20000) {
      await fail("This voice turn exceeded the transcript limit. Please start a new call with shorter turns."); return;
    }
    if (content.turnComplete) {
      complete = !interrupted;
      if (interrupted) { assistantText = ""; interrupted = false; }
      if (!audio.playing) publish("listening");
    }
    // Input transcription may arrive after turnComplete.
    persist();
  }
  async function start() {
    if (state !== "idle" || closed) return;
    publish("requesting_microphone");
    try {
      audio = createAudio({
        onAudio(data, sampleRate) {
          if (!ready || muted || closed) return;
          if (socket.bufferedAmount > 256 * 1024) { void fail("The connection is too slow for live audio. Please start a new call."); return; }
          send({ realtimeInput: { audio: { data, mimeType: `audio/pcm;rate=${sampleRate}` } } });
        },
        onPlaybackEnd() { if (!closed && ready) publish("listening"); },
        onInputEnded() { void fail("Microphone access ended. Reconnect your microphone and start a new call."); },
      });
      await audio.start();
      if (closed) return;
      publish("connecting");
      const lease = await api.createSession();
      if (closed) { await release(lease); return; }
      session = lease;
      if (!session.token?.startsWith("auth_tokens/") || !session.model || !Number.isFinite(Date.parse(session.expiresAt))) throw new Error("Invalid session");
      expiryTimer = setTimer(() => { void end("limit"); }, Math.max(0, Date.parse(session.expiresAt) - now()));
      socket = new WebSocketClass(`${LIVE_URL}?access_token=${encodeURIComponent(session.token)}`);
      // Keep the ephemeral credential only in the active transport, never storage/logs.
      delete session.token;
      socket.onopen = () => send({ setup: { model: `models/${session.model}` } });
      socket.onmessage = (event) => { receive = receive.then(() => handle(event)).catch(() => fail("The live voice response could not be processed. Please start a new call.")); };
      socket.onerror = () => { void fail(connectionMessage()); };
      socket.onclose = (event) => { void fail(connectionMessage(event.code, event.reason)); };
      connectTimer = setTimer(() => { void fail("Gemini Live did not connect in time. Please try again later."); }, 20000);
    } catch (error) {
      const message = error.name === "NotAllowedError" ? "Microphone permission was denied. Allow it in your browser and try again."
        : error.name === "NotFoundError" ? "No microphone was found. Connect one and try again."
          : SAFE_CODES.has(error.code) ? error.message : "The voice call could not start. Use a supported browser on HTTPS or localhost and check microphone access.";
      await fail(message);
    }
  }
  async function end(reason = "user") {
    if (closed) return;
    closed = true; publish("ending"); await cleanup(); publish("ended", { reason });
  }
  function toggleMute() {
    if (closed || !audio) return;
    muted = !muted; audio.mute(muted);
    if (muted && ready) send({ realtimeInput: { audioStreamEnd: true } });
    publish(state);
  }
  return { start, end, toggleMute };
}

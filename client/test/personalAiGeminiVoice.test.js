import test from "node:test";
import assert from "node:assert/strict";
import { createGeminiVoiceCall } from "../src/features/ai/ai.gemini.voice.js";
import { encodePcm, decodePcm } from "../src/features/ai/ai.gemini.audio.js";

const flush = () => new Promise((resolve) => setImmediate(resolve));
function fixture(overrides = {}) {
  const states = [], turns = [], released = [], sent = [], timers = new Map();
  let socket, callbacks, audioClosed = 0, interrupts = 0, muted = false, count = 0;
  class Socket {
    constructor(url) { this.url = url; socket = this; this.readyState = 1; this.bufferedAmount = 0; }
    send(raw) { sent.push(JSON.parse(raw)); }
    close() { this.readyState = 3; }
    event(data) { this.onmessage?.({ data: JSON.stringify(data) }); }
  }
  const api = {
    createSession: async () => ({ token: "auth_tokens/test-ephemeral", sessionId: "session", model: "gemini-live-test", expiresAt: new Date(61000).toISOString() }),
    endSession: async (id) => released.push(id),
    persistTurn: async (input) => { turns.push(input); return { saved: true }; },
    ...overrides.api,
  };
  const call = createGeminiVoiceCall({ api, onState: (state) => states.push(state),
    WebSocketClass: Socket, now: () => 1000, createId: () => "turn-id",
    setTimer: (callback, ms) => { const id = ++count; timers.set(id, { callback, ms }); return id; },
    clearTimer: (id) => timers.delete(id),
    createAudio: (options) => { callbacks = options; return {
      start: overrides.startAudio || (async () => {}), close: async () => { audioClosed++; },
      mute: (value) => { muted = value; }, interrupt: () => { interrupts++; }, play: () => {}, playing: false,
    }; },
  });
  return { call, states, sent, released, turns, timers,
    get socket() { return socket; }, get callbacks() { return callbacks; },
    get audioClosed() { return audioClosed; }, get interrupts() { return interrupts; }, get muted() { return muted; },
    async connect() { await call.start(); socket.onopen(); socket.event({ setupComplete: {} }); await flush(); },
  };
}

test("PCM codecs use signed 16-bit little endian with exact clipping endpoints", () => {
  const bytes = Uint8Array.of(0, 128, 0, 0, 255, 127);
  const decoded = decodePcm(encodePcm(bytes));
  assert.deepEqual([...decoded], [-1, 0, 32767 / 32768]);
  assert.throws(() => decodePcm(btoa("x")));
});
test("Gemini voice authenticates via ephemeral token, sends actual-rate PCM, mutes and cleans up", async () => {
  const f = fixture(); await f.connect();
  assert.match(f.socket.url, /BidiGenerateContentConstrained\?access_token=auth_tokens%2F/);
  assert.deepEqual(f.sent[0], { setup: { model: "models/gemini-live-test" } });
  f.callbacks.onAudio("pcm", 48000);
  assert.equal(f.sent.at(-1).realtimeInput.audio.mimeType, "audio/pcm;rate=48000");
  f.call.toggleMute(); assert.equal(f.muted, true);
  assert.deepEqual(f.sent.at(-1), { realtimeInput: { audioStreamEnd: true } });
  const n = f.sent.length; f.callbacks.onAudio("pcm", 48000); assert.equal(f.sent.length, n);
  f.call.toggleMute(); f.callbacks.onAudio("pcm", 48000); assert.equal(f.sent.length, n + 1);
  await f.call.end(); assert.equal(f.audioClosed, 1); assert.deepEqual(f.released, ["session"]);
  assert.equal(f.socket.readyState, 3); assert.equal(f.timers.size, 0); assert.equal(f.states.at(-1).state, "ended");
});
test("Only completed transcript pairs are persisted, including late input transcription", async () => {
  const f = fixture(); await f.connect();
  f.socket.event({ serverContent: { outputTranscription: { text: "Hello " } } });
  f.socket.event({ serverContent: { outputTranscription: { text: "there" }, turnComplete: true } });
  await flush(); assert.equal(f.turns.length, 0);
  f.socket.event({ serverContent: { inputTranscription: { text: "Hi" } } });
  await flush(); assert.equal(f.turns.length, 1);
  assert.deepEqual(f.turns[0], { sessionId: "session", turnId: "turn-id", userTranscript: "Hi", assistantTranscript: "Hello there" });
  f.socket.event({ serverContent: { turnComplete: true } }); await flush(); assert.equal(f.turns.length, 1);
  await f.call.end();
});
test("Barge-in flushes audio and does not save interrupted replies", async () => {
  const f = fixture(); await f.connect();
  f.socket.event({ serverContent: { inputTranscription: { text: "First" }, outputTranscription: { text: "Partial" } } });
  f.socket.event({ serverContent: { interrupted: true, turnComplete: true } }); await flush();
  assert.equal(f.interrupts, 1); assert.equal(f.turns.length, 0);
  f.socket.event({ serverContent: { inputTranscription: { text: "Second" }, outputTranscription: { text: "Complete" }, turnComplete: true } }); await flush();
  assert.equal(f.turns[0].userTranscript, "Second"); await f.call.end();
});
test("Permission denial never issues a provider session", async () => {
  const f = fixture({ startAudio: async () => { throw new DOMException("private", "NotAllowedError"); }, api: { createSession: () => assert.fail() } });
  await f.call.start(); assert.match(f.states.at(-1).message, /permission was denied/); assert.equal(f.audioClosed, 1);
});
test("Quota errors stop once and preserve safe user-facing explanation", async () => {
  const f = fixture({ api: { createSession: async () => { throw Object.assign(new Error("Gemini quota exhausted"), { code: "AI_RATE_LIMITED" }); } } });
  await f.call.start(); assert.equal(f.states.at(-1).state, "error"); assert.match(f.states.at(-1).message, /quota/);
  assert.equal(f.audioClosed, 1); assert.equal(f.socket, undefined);
});
test("Ending during token creation releases the late lease without opening a socket", async () => {
  let resolve;
  const f = fixture({ api: { createSession: () => new Promise((r) => { resolve = r; }) } });
  const starting = f.call.start(); await flush(); await f.call.end();
  resolve({ sessionId: "late-session" }); await starting;
  assert.deepEqual(f.released, ["late-session"]); assert.equal(f.socket, undefined);
});
test("Expiry, handshake timeout, connection loss and socket backpressure stop resources", async () => {
  for (const trigger of [
    (f) => [...f.timers.values()].find((timer) => timer.ms === 60000).callback(),
    (f) => f.socket.onclose({ code: 1011, reason: "private provider detail" }),
    (f) => { f.socket.bufferedAmount = 300000; f.callbacks.onAudio("pcm", 16000); },
  ]) {
    const f = fixture(); await f.connect(); trigger(f); await flush();
    assert.equal(f.audioClosed, 1); assert.deepEqual(f.released, ["session"]); assert.equal(f.timers.size, 0);
    assert.doesNotMatch(JSON.stringify(f.states), /private provider detail/);
  }
  const f = fixture(); await f.call.start();
  [...f.timers.values()].find((timer) => timer.ms === 20000).callback(); await flush();
  assert.equal(f.states.at(-1).state, "error"); assert.deepEqual(f.released, ["session"]);
});
test("Malformed provider packets never expose raw details and release the microphone", async () => {
  const f = fixture(); await f.connect();
  f.socket.onmessage({ data: "private invalid json" }); await flush();
  assert.equal(f.states.at(-1).state, "error"); assert.equal(f.audioClosed, 1);
  assert.doesNotMatch(JSON.stringify(f.states), /private invalid json/);
});

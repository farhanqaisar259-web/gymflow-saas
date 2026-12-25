import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import {
  createVoiceCall, parseRealtimeEvent, VOICE_STATES, VOICE_STATE_LABELS,
} from "../src/features/ai/ai.voice.js";

class FakeChannel {
  constructor() { this.readyState = "open"; this.sent = []; }
  send(value) { this.sent.push(value); }
  close() { this.readyState = "closed"; }
}

class FakePeerConnection {
  static instances = [];
  constructor() {
    this.connectionState = "new";
    this.channel = new FakeChannel();
    this.tracks = [];
    FakePeerConnection.instances.push(this);
  }
  addTrack(track, stream) { this.tracks.push({ track, stream }); }
  createDataChannel(label) { this.label = label; return this.channel; }
  async createOffer() { return { type: "offer", sdp: "v=0\r\ns=browser-offer\r\n" }; }
  async setLocalDescription(offer) { this.localDescription = offer; }
  async setRemoteDescription(answer) { this.remoteDescription = answer; }
  close() { this.connectionState = "closed"; this.closed = true; }
}

function fixture() {
  FakePeerConnection.instances = [];
  const track = { enabled: true, stopped: false, stop() { this.stopped = true; } };
  const stream = { getAudioTracks: () => [track], getTracks: () => [track] };
  const calls = { create: [], end: [], turns: [], timers: [], warnings: [] };
  const audio = { srcObject: null, play: async () => {} };
  const states = [];
  let id = 0;
  const call = createVoiceCall({
    audioElement: audio,
    mediaDevices: { getUserMedia: async (constraints) => {
      calls.constraints = constraints; return stream;
    } },
    PeerConnection: FakePeerConnection,
    createId: () => `00000000-0000-4000-8000-${String(++id).padStart(12, "0")}`,
    setTimer: (callback, delay) => {
      calls.timers.push({ callback, delay }); return calls.timers.length;
    },
    clearTimer: () => {},
    api: {
      createSession: async (sdp) => {
        calls.create.push(sdp);
        if (calls.createFailureAfter && calls.create.length >= calls.createFailureAfter) {
          throw new Error("sanitized upstream failure");
        }
        return { sessionId: "10000000-0000-4000-8000-000000000001",
          sdp: "v=0\r\ns=provider-answer\r\n",
          expiresAt: new Date(Date.now() + 600000).toISOString() };
      },
      endSession: async (sessionId) => calls.end.push(sessionId),
      persistTurn: async (payload) => {
        calls.turns.push(payload);
        return { userMessage: { id: "u" }, assistantMessage: { id: "a" } };
      },
    },
    onState: (value) => states.push(value),
    onTurn: (exchange) => { calls.exchange = exchange; },
    onWarning: (message) => calls.warnings.push(message),
  });
  return { call, calls, states, stream, track, audio };
}

const flush = () => new Promise((resolve) => setImmediate(resolve));

test("voice state catalog is explicit and realtime event parsing is defensive", () => {
  for (const state of ["idle", "requesting_microphone", "connecting", "connected",
    "listening", "ai_speaking", "interrupted", "reconnecting", "ending", "ended",
    "error"]) {
    assert.ok(VOICE_STATES.includes(state));
    assert.equal(typeof VOICE_STATE_LABELS[state], "string");
  }
  assert.deepEqual(parseRealtimeEvent('{"type":"session.created"}'), {
    type: "session.created",
  });
  assert.equal(parseRealtimeEvent("bad json"), null);
  assert.equal(parseRealtimeEvent("{}"), null);
});

test("voice call negotiates WebRTC media through the authenticated GymFlow API", async () => {
  const { call, calls, states } = fixture();
  await call.start();
  const peer = FakePeerConnection.instances[0];
  assert.deepEqual(calls.constraints, { audio: {
    echoCancellation: true, noiseSuppression: true, autoGainControl: true,
  }, video: false });
  assert.equal(peer.label, "oai-events");
  assert.equal(calls.create[0], "v=0\r\ns=browser-offer\r\n");
  assert.deepEqual(peer.remoteDescription, {
    type: "answer", sdp: "v=0\r\ns=provider-answer\r\n",
  });
  assert.deepEqual(states.slice(0, 2).map(({ state }) => state), [
    "requesting_microphone", "connecting",
  ]);
  peer.channel.onopen();
  assert.equal(call.getState(), "connected");
  call.handleEvent('{"type":"session.created"}');
  await Promise.resolve();
  assert.equal(call.getState(), "listening");
});

test("permission denial produces a stable error without creating a provider session", async () => {
  const states = [];
  let sessionCalls = 0;
  const call = createVoiceCall({
    mediaDevices: { getUserMedia: async () => {
      throw Object.assign(new Error("denied"), { name: "NotAllowedError" });
    } },
    PeerConnection: FakePeerConnection,
    api: {
      createSession: async () => { sessionCalls += 1; },
      endSession: async () => {}, persistTurn: async () => {},
    },
    onState: (value) => states.push(value),
  });
  await call.start();
  assert.equal(call.getState(), "error");
  assert.equal(sessionCalls, 0);
  assert.match(states.at(-1).message, /permission was denied/i);
});

test("completed voice transcript pairs persist exactly once and ignore duplicate events", async () => {
  const { call, calls } = fixture();
  await call.start();
  call.handleEvent(JSON.stringify({
    type: "conversation.item.input_audio_transcription.completed",
    item_id: "user-item-1", transcript: "How should I warm up?",
  }));
  call.handleEvent(JSON.stringify({ type: "response.created", response: { id: "response-1" } }));
  const done = JSON.stringify({
    type: "response.output_audio_transcript.done", item_id: "assistant-item-1",
    response_id: "response-1", transcript: "Start with five easy minutes.",
  });
  call.handleEvent(done);
  call.handleEvent(done);
  await flush();
  assert.equal(calls.turns.length, 1);
  assert.equal(calls.turns[0].userTranscript, "How should I warm up?");
  assert.equal(calls.turns[0].assistantTranscript, "Start with five easy minutes.");
  assert.match(calls.turns[0].turnId, /^[0-9a-f-]{36}$/i);
  assert.ok(calls.exchange);
});

test("server VAD interruption changes UX state and never stores a partial assistant turn", async () => {
  const { call, calls, states } = fixture();
  await call.start();
  call.handleEvent(JSON.stringify({
    type: "conversation.item.input_audio_transcription.completed",
    item_id: "user-item-2", transcript: "Tell me a long answer",
  }));
  call.handleEvent(JSON.stringify({ type: "response.created", response: { id: "response-2" } }));
  call.handleEvent(JSON.stringify({ type: "input_audio_buffer.speech_started" }));
  call.handleEvent(JSON.stringify({
    type: "response.output_audio_transcript.done", item_id: "assistant-item-2",
    response_id: "response-2", transcript: "This was interrupted",
  }));
  await flush();
  assert.ok(states.some(({ state }) => state === "ai_speaking"));
  assert.ok(states.some(({ state }) => state === "interrupted"));
  assert.equal(calls.turns.length, 0);
});

test("mute and end stop the local microphone, close transport, and release the lease", async () => {
  const { call, calls, track } = fixture();
  await call.start();
  const peer = FakePeerConnection.instances[0];
  assert.equal(call.toggleMute(), true);
  assert.equal(track.enabled, false);
  assert.equal(call.toggleMute(), false);
  assert.equal(track.enabled, true);
  await call.end();
  assert.equal(track.stopped, true);
  assert.equal(peer.closed, true);
  assert.equal(calls.end.length, 1);
  assert.equal(call.getState(), "ended");
});

test("connection loss attempts one reconnect and settles in error when it fails", async () => {
  const { call, calls, states } = fixture();
  await call.start();
  calls.createFailureAfter = 2;
  const first = FakePeerConnection.instances[0];
  first.connectionState = "failed";
  first.onconnectionstatechange();
  await flush();
  await flush();
  assert.equal(calls.create.length, 2);
  assert.ok(states.some(({ state }) => state === "reconnecting"));
  assert.equal(call.getState(), "error");
});

test("server-issued expiry ends and cleans up the call with a visible reason", async () => {
  const { call, calls, states, track } = fixture();
  await call.start();
  assert.equal(calls.timers.length, 1);
  calls.timers[0].callback();
  await flush();
  assert.equal(call.getState(), "ended");
  assert.equal(track.stopped, true);
  assert.ok(states.some(({ state, reason }) => state === "ending" && reason === "limit"));
});

test("remote audio playback failure is sanitized without crashing text chat state", async () => {
  const { call, calls, audio } = fixture();
  await call.start();
  const peer = FakePeerConnection.instances[0];
  audio.play = async () => { throw new Error("browser device detail"); };
  peer.ontrack({ streams: [{ id: "remote" }] });
  await flush();
  assert.equal(calls.warnings.length, 1);
  assert.doesNotMatch(calls.warnings[0], /device detail/i);
  await call.end();
  assert.equal(call.getState(), "ended");
});

test("voice UI/API keep credentials server-side and expose accessible controls and cleanup", async () => {
  const [modal, page, api, logic, css] = await Promise.all([
    readFile(new URL("../src/features/ai/VoiceCallModal.jsx", import.meta.url), "utf8"),
    readFile(new URL("../src/features/ai/PersonalAiPage.jsx", import.meta.url), "utf8"),
    readFile(new URL("../src/features/ai/ai.api.js", import.meta.url), "utf8"),
    readFile(new URL("../src/features/ai/ai.voice.js", import.meta.url), "utf8"),
    readFile(new URL("../src/features/ai/ai.css", import.meta.url), "utf8"),
  ]);
  for (const pattern of [/Voice call/, /Start call/, /Mute/, /End call/,
    /microphone permission/, /completed\s+transcripts/i, /aria-live="polite"/]) {
    assert.match(modal + page, pattern);
  }
  assert.match(api, /\/ai\/voice\/session/);
  assert.match(api, /\/voice\/turns/);
  assert.match(logic, /getUserMedia/);
  assert.match(logic, /RTCPeerConnection/);
  assert.match(logic, /input_audio_buffer\.speech_started/);
  assert.match(logic, /response\.output_audio_transcript\.done/);
  assert.match(css, /prefers-reduced-motion/);
  assert.doesNotMatch(modal + page + api + logic, /OPENAI_API_KEY|api\.openai\.com|base64/i);
});

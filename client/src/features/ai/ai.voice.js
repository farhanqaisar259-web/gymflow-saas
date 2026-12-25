export const VOICE_STATES = Object.freeze([
  "idle", "requesting_microphone", "connecting", "connected", "listening",
  "ai_speaking", "interrupted", "reconnecting", "ending", "ended", "error",
]);

export const VIDEO_STATES = Object.freeze([
  "idle", "requesting_camera", "connecting", "connected", "listening",
  "ai_speaking", "interrupted", "reconnecting", "ending", "ended", "error",
]);

export const VOICE_STATE_LABELS = Object.freeze({
  idle: "Ready to start",
  requesting_microphone: "Requesting microphone",
  connecting: "Connecting",
  connected: "Connected",
  listening: "Listening",
  ai_speaking: "GymFlow AI is speaking",
  interrupted: "Interrupted — listening",
  reconnecting: "Reconnecting",
  ending: "Ending call",
  ended: "Call ended",
  error: "Call unavailable",
});

export const VIDEO_STATE_LABELS = Object.freeze({
  idle: "Ready to start",
  requesting_camera: "Requesting camera and microphone",
  connecting: "Connecting",
  connected: "Connected",
  listening: "Listening",
  ai_speaking: "GymFlow AI is speaking",
  interrupted: "Interrupted — listening",
  reconnecting: "Reconnecting",
  ending: "Ending call",
  ended: "Call ended",
  error: "Call unavailable",
});

export function parseRealtimeEvent(value) {
  try {
    const event = JSON.parse(value);
    return event && typeof event.type === "string" ? event : null;
  } catch {
    return null;
  }
}

function microphoneMessage(error) {
  if (error?.name === "NotAllowedError" || error?.name === "SecurityError") {
    return "Microphone permission was denied. Allow microphone access and try again.";
  }
  if (error?.name === "NotFoundError") return "No microphone was found on this device.";
  return "The microphone could not be started. Check your device and try again.";
}

export function createVoiceCall(options) {
  const {
    audioElement, videoElement, remoteVideoElement, api,
    onState = () => {}, onTurn = () => {}, onWarning = () => {},
    mediaDevices = globalThis.navigator?.mediaDevices,
    PeerConnection = globalThis.RTCPeerConnection,
    createId = () => globalThis.crypto.randomUUID(),
    setTimer = globalThis.setTimeout,
    clearTimer = globalThis.clearTimeout,
    now = () => Date.now(),
    video = false,
  } = options;
  let state = "idle";
  let stream = null;
  let cameraEnabled = video;
  let peer = null;
  let channel = null;
  let session = null;
  let muted = false;
  let reconnects = 0;
  let reconnectTimer = null;
  let expiryTimer = null;
  let closed = false;
  let currentResponseId = "";
  const interruptedResponses = new Set();
  const discardedResponses = new Set();
  let discardNextUserTurn = 0;
  const userTurns = [];
  const assistantTurns = [];
  const seenUserItems = new Set();
  const seenAssistantItems = new Set();
  let persistence = Promise.resolve();

  function transition(next, detail = {}) {
    const allowedStates = video ? VIDEO_STATES : VOICE_STATES;
    if (!allowedStates.includes(next)) return;
    state = next;
    onState({
      state: next,
      muted,
      cameraEnabled,
      expiresAt: session?.expiresAt || null,
      ...detail,
    });
  }

  function closeTransport({ stopTracks = false } = {}) {
    if (reconnectTimer) clearTimer(reconnectTimer);
    reconnectTimer = null;
    if (channel) {
      channel.onmessage = null;
      channel.onopen = null;
      channel.close?.();
    }
    channel = null;
    if (peer) {
      peer.ontrack = null;
      peer.onconnectionstatechange = null;
      peer.close?.();
    }
    peer = null;
    if (audioElement) audioElement.srcObject = null;
    if (videoElement) videoElement.srcObject = null;
    if (stopTracks && stream) {
      for (const track of stream.getTracks()) track.stop();
      stream = null;
    }
  }

  async function releaseSession() {
    const current = session;
    session = null;
    if (!current?.sessionId) return;
    try {
      await api.endSession(current.sessionId);
    } catch {
      // The server lease also expires automatically; cleanup remains best effort.
    }
  }

  function persistPairs() {
    while (userTurns.length && assistantTurns.length) {
      const user = userTurns.shift();
      const assistant = assistantTurns.shift();
      if (interruptedResponses.has(assistant.responseId)) continue;
      const activeSessionId = session?.sessionId;
      if (!activeSessionId) continue;
      const payload = {
        sessionId: activeSessionId,
        turnId: user.turnId,
        userTranscript: user.transcript,
        assistantTranscript: assistant.transcript,
      };
      persistence = persistence.then(async () => {
        const exchange = await api.persistTurn(payload);
        onTurn(exchange);
      }).catch(() => onWarning("A completed voice turn could not be saved to chat history."));
    }
  }

  function markInterrupted(responseId) {
    const key = responseId || "unknown-current-response";
    interruptedResponses.add(key);
    if (discardedResponses.has(key)) return;
    discardedResponses.add(key);
    if (userTurns.length) userTurns.shift();
    else discardNextUserTurn += 1;
  }

  function handleEvent(raw) {
    const event = parseRealtimeEvent(raw);
    if (!event || closed) return;
    if (event.type === "session.created") {
      transition("connected");
      queueMicrotask(() => { if (!closed && state === "connected") transition("listening"); });
    } else if (event.type === "input_audio_buffer.speech_started") {
      if (state === "ai_speaking" && currentResponseId) {
        markInterrupted(currentResponseId);
        transition("interrupted");
      }
      queueMicrotask(() => { if (!closed) transition("listening"); });
    } else if (event.type === "response.created") {
      currentResponseId = event.response?.id || event.response_id || "";
      transition("ai_speaking");
    } else if (event.type === "response.output_audio_transcript.delta") {
      if (state !== "interrupted") transition("ai_speaking");
    } else if (event.type === "conversation.item.input_audio_transcription.completed") {
      const transcript = String(event.transcript || "").trim();
      const itemId = event.item_id || createId();
      if (transcript && !seenUserItems.has(itemId)) {
        seenUserItems.add(itemId);
        if (discardNextUserTurn > 0) discardNextUserTurn -= 1;
        else userTurns.push({ itemId, transcript, turnId: createId() });
        persistPairs();
      }
    } else if (event.type === "response.output_audio_transcript.done") {
      const transcript = String(event.transcript || "").trim();
      const itemId = event.item_id || createId();
      const responseId = event.response_id || currentResponseId;
      if (transcript && !seenAssistantItems.has(itemId) &&
          !interruptedResponses.has(responseId)) {
        seenAssistantItems.add(itemId);
        assistantTurns.push({ itemId, responseId, transcript });
        persistPairs();
      }
    } else if (event.type === "response.cancelled" ||
        (event.type === "response.done" && event.response?.status === "cancelled")) {
      const responseId = event.response?.id || event.response_id || currentResponseId;
      markInterrupted(responseId);
      transition("interrupted");
    } else if (event.type === "response.done") {
      currentResponseId = "";
      transition("listening");
    } else if (event.type === "error") {
      onWarning("The realtime service reported an error. You can end the call and try again.");
    }
  }

  async function reconnect() {
    if (closed || reconnects >= 1) {
      await fail("The voice connection was lost. End the call and try again.");
      return;
    }
    reconnects += 1;
    transition("reconnecting");
    closeTransport();
    await releaseSession();
    try {
      await connect(true);
    } catch {
      await fail("The voice connection could not be restored.");
    }
  }

  function observeConnection() {
    if (!peer || closed) return;
    const connectionState = peer.connectionState;
    if (connectionState === "failed") void reconnect();
    if (connectionState === "disconnected" && !reconnectTimer) {
      reconnectTimer = setTimer(() => {
        reconnectTimer = null;
        if (peer?.connectionState === "disconnected") void reconnect();
      }, 1500);
    }
  }

  async function connect(isReconnect = false) {
    transition(isReconnect ? "reconnecting" : "connecting");
    peer = new PeerConnection();
    peer.onconnectionstatechange = observeConnection;
    peer.ontrack = (event) => {
      const track = event?.track;
      const mediaStream = event?.streams?.[0] || (track ? new MediaStream([track]) : null);
      if (!mediaStream) return;
      if (track?.kind === "video") {
        if (remoteVideoElement) remoteVideoElement.srcObject = mediaStream;
        else if (videoElement) videoElement.srcObject = mediaStream;
        return;
      }
      if (!audioElement) return;
      audioElement.srcObject = mediaStream;
      const playing = audioElement.play?.();
      playing?.catch?.(() => onWarning(
        "Audio playback was blocked. Use your browser audio control, then try again."
      ));
    };
    for (const track of stream.getAudioTracks()) peer.addTrack(track, stream);
    if (video) {
      for (const track of stream.getVideoTracks()) peer.addTrack(track, stream);
    }
    channel = peer.createDataChannel("oai-events");
    channel.onmessage = (event) => handleEvent(event.data);
    channel.onopen = () => transition("connected");
    if (channel.readyState === "open") transition("connected");
    const offer = await peer.createOffer();
    await peer.setLocalDescription(offer);
    const localSdp = peer.localDescription?.sdp || offer.sdp;
    session = await api.createSession(localSdp);
    await peer.setRemoteDescription({ type: "answer", sdp: session.sdp });
    const remaining = Math.max(0, new Date(session.expiresAt).getTime() - now());
    if (expiryTimer) clearTimer(expiryTimer);
    expiryTimer = setTimer(() => void end("limit"), remaining);
  }

  async function fail(message) {
    transition("error", { message });
    closeTransport({ stopTracks: true });
    await releaseSession();
  }

  async function start() {
    if (state !== "idle" && state !== "error" && state !== "ended") return;
    closed = false;
    reconnects = 0;
    transition(video ? "requesting_camera" : "requesting_microphone");
    try {
      if (!mediaDevices?.getUserMedia || !PeerConnection) {
        throw Object.assign(new Error("unsupported"), { name: "NotSupportedError" });
      }
      stream = await mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
        video: video ? { facingMode: "user", width: { ideal: 1280 }, height: { ideal: 720 } } : false,
      });
      const localVideoTracks = stream?.getVideoTracks?.() || [];
      for (const track of localVideoTracks) track.enabled = cameraEnabled;
      if (videoElement) {
        videoElement.srcObject = stream;
        videoElement.muted = true;
        const playing = videoElement.play?.();
        playing?.catch?.(() => onWarning(
          "Local camera preview was blocked. You can still continue the call when ready."
        ));
      }
      await connect(false);
    } catch (error) {
      const message = ["NotAllowedError", "SecurityError", "NotFoundError"]
        .includes(error?.name) ? microphoneMessage(error)
        : "The voice call could not connect. Please try again.";
      await fail(message);
    }
  }

  function toggleMute() {
    muted = !muted;
    for (const track of stream?.getAudioTracks?.() || []) track.enabled = !muted;
    transition(state, { muted, cameraEnabled });
    return muted;
  }

  function toggleCamera() {
    const tracks = stream?.getVideoTracks?.() || [];
    if (!tracks.length) return cameraEnabled;
    cameraEnabled = !cameraEnabled;
    for (const track of tracks) track.enabled = cameraEnabled;
    transition(state, { cameraEnabled, muted });
    return cameraEnabled;
  }

  async function end(reason = "user") {
    if (closed || state === "ended") return;
    closed = true;
    transition("ending", { reason });
    if (expiryTimer) clearTimer(expiryTimer);
    expiryTimer = null;
    if (channel?.readyState === "open") {
      try { channel.send(JSON.stringify({ type: "response.cancel" })); } catch { /* noop */ }
    }
    await persistence;
    closeTransport({ stopTracks: true });
    await releaseSession();
    transition("ended", { reason });
  }

  return {
    start, end, toggleMute, toggleCamera, handleEvent,
    getState: () => state,
    isMuted: () => muted,
    isCameraEnabled: () => cameraEnabled,
    getStream: () => stream,
  };
}

export function createVideoCall(options) {
  const call = createVoiceCall({ ...options, video: true });
  return {
    ...call,
    toggleCamera: () => call.toggleCamera(),
    isCameraEnabled: () => call.isCameraEnabled(),
  };
}

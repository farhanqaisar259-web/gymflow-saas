export function encodePcm(bytes) {
  let binary = "";
  for (const byte of new Uint8Array(bytes)) binary += String.fromCharCode(byte);
  return btoa(binary);
}

export function decodePcm(data) {
  const binary = atob(data);
  if (binary.length % 2 || binary.length > 1024 * 1024) throw new Error("Invalid voice audio packet.");
  const bytes = Uint8Array.from(binary, (char) => char.charCodeAt(0));
  const view = new DataView(bytes.buffer);
  return Float32Array.from({ length: binary.length / 2 }, (_, i) => view.getInt16(i * 2, true) / 32768);
}

export function createGeminiAudio({ onAudio, onPlaybackEnd, onInputEnded }) {
  let context, stream, microphone, capture, silent;
  let closed = false, nextPlay = 0;
  const playing = new Set();
  function interrupt() {
    for (const source of playing) { source.onended = null; try { source.stop(); } catch { /* already stopped */ } source.disconnect(); }
    playing.clear(); nextPlay = 0;
  }
  async function close() {
    closed = true;
    for (const track of stream?.getTracks() || []) { track.onended = null; track.stop(); }
    if (capture) capture.port.onmessage = null;
    capture?.disconnect(); microphone?.disconnect(); silent?.disconnect();
    interrupt();
    if (context && context.state !== "closed") await context.close();
  }
  async function start() {
    const AudioContextClass = globalThis.AudioContext || globalThis.webkitAudioContext;
    if (!navigator.mediaDevices?.getUserMedia || !AudioContextClass || !globalThis.AudioWorkletNode) {
      throw new Error("Live calls need microphone access and Web Audio in a supported browser on HTTPS or localhost.");
    }
    context = new AudioContextClass();
    await context.resume();
    stream = await navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1,
      echoCancellation: true, noiseSuppression: true, autoGainControl: true }, video: false });
    if (closed) { await close(); return; }
    for (const track of stream.getTracks()) track.onended = onInputEnded;
    await context.audioWorklet.addModule(new URL("./ai.voice.worklet.js", import.meta.url));
    if (closed) return;
    microphone = context.createMediaStreamSource(stream);
    capture = new AudioWorkletNode(context, "gymflow-microphone");
    silent = context.createGain(); silent.gain.value = 0;
    capture.port.onmessage = ({ data }) => { if (!closed) onAudio(encodePcm(data), context.sampleRate); };
    microphone.connect(capture); capture.connect(silent); silent.connect(context.destination);
  }
  function play({ data, mimeType }) {
    if (closed || !context) return;
    const rate = Number(/rate=(\d+)/.exec(mimeType || "")?.[1] || 24000);
    if (!mimeType?.startsWith("audio/pcm") || rate < 8000 || rate > 96000) throw new Error("Unsupported voice audio format.");
    const samples = decodePcm(data);
    if (!samples.length) return;
    if (nextPlay - context.currentTime > 30) throw new Error("Voice playback fell too far behind.");
    const buffer = context.createBuffer(1, samples.length, rate);
    buffer.copyToChannel(samples, 0);
    const source = context.createBufferSource(); source.buffer = buffer;
    source.connect(context.destination); playing.add(source);
    source.onended = () => { playing.delete(source); source.disconnect(); if (!playing.size) onPlaybackEnd?.(); };
    nextPlay = Math.max(nextPlay, context.currentTime + 0.02);
    source.start(nextPlay); nextPlay += buffer.duration;
  }
  return { start, play, interrupt, close,
    mute(value) { for (const track of stream?.getAudioTracks() || []) track.enabled = !value; },
    get playing() { return playing.size > 0; },
  };
}

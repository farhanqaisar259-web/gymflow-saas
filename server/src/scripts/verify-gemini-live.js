// Explicit opt-in real API diagnostic: one synthetic speech turn, no database,
// no microphone, no personal content, no automatic reconnects or quota retries.
const { createGeminiVoiceProvider } = require("../modules/ai/ai.gemini.voice.provider");
const { setTimeout: delay } = require("node:timers/promises");
const { execFileSync } = require("node:child_process");

async function verify() {
  if (!process.argv.includes("--windows-speech")) throw new Error("Run with --windows-speech to use the installed Windows voice, not a microphone.");
  const encoded = execFileSync("powershell.exe", ["-NoProfile", "-NonInteractive", "-Command", `
    $ErrorActionPreference = 'Stop'
    Add-Type -AssemblyName System.Speech
    $testSpeech = New-Object System.Speech.Synthesis.SpeechSynthesizer
    $testAudio = New-Object System.IO.MemoryStream
    $testFormat = New-Object System.Speech.AudioFormat.SpeechAudioFormatInfo(16000, [System.Speech.AudioFormat.AudioBitsPerSample]::Sixteen, [System.Speech.AudioFormat.AudioChannel]::Mono)
    $testSpeech.SetOutputToAudioStream($testAudio, $testFormat)
    $testSpeech.Speak('Hello. What is two plus two? Please answer briefly.')
    [Convert]::ToBase64String($testAudio.ToArray())
    $testSpeech.Dispose()
    $testAudio.Dispose()
  `], { windowsHide: true, encoding: "utf8", maxBuffer: 1024 * 1024, stdio: ["ignore", "pipe", "pipe"] });
  const speech = Buffer.from(encoded.trim(), "base64");
  if (!speech.length) throw new Error("Windows speech synthesis returned no audio");
  console.log(JSON.stringify({ syntheticInputBytes: speech.length, inputSampleRate: 16000 }));
  const provider = createGeminiVoiceProvider({ fetchImpl: async (url, options) => {
    const response = await fetch(url, options);
    console.log(JSON.stringify({ tokenHttpStatus: response.status }));
    return response;
  } });
  const lease = await provider.createSession({ instructions: "Keep responses brief. No tools or web search are available.",
    expiresAtSeconds: Math.floor(Date.now() / 1000) + 90 });
  await new Promise((resolve, reject) => {
    const socket = new WebSocket("wss://generativelanguage.googleapis.com/ws/google.ai.generativelanguage.v1beta.GenerativeService.BidiGenerateContentConstrained?access_token=" + encodeURIComponent(lease.token));
    let turn = 0, audio = [], inputCharacters = 0, outputCharacters = 0, finished = false, sampleRate = 24000;
    const timer = setTimeout(() => finish(new Error("Live diagnostic timed out")), 55000);
    function finish(error) {
      if (finished) return;
      finished = true; clearTimeout(timer); socket.close();
      if (error) reject(error); else resolve();
    }
    async function replay(bytes) {
      // Independent synthetic speech, with leading/trailing silence, 40 ms packets.
      const chunkSize = 1280;
      for (let offset = 0; offset < bytes.length && !finished; offset += chunkSize) {
        socket.send(JSON.stringify({ realtimeInput: { audio: { data: bytes.subarray(offset, offset + chunkSize).toString("base64"), mimeType: "audio/pcm;rate=16000" } } }));
        await delay(40);
      }
      if (!finished) socket.send(JSON.stringify({ realtimeInput: { audioStreamEnd: true } }));
    }
    socket.onopen = () => socket.send(JSON.stringify({ setup: { model: `models/${lease.model}` } }));
    socket.onerror = () => finish(new Error("Live transport failed"));
    socket.onclose = ({ code }) => { if (!finished) finish(new Error(`Live connection closed with code ${code}`)); };
    let processing = Promise.resolve();
    socket.onmessage = (event) => {
      processing = processing.then(async () => {
        if (finished) return;
        const message = JSON.parse(typeof event.data === "string" ? event.data : await event.data.text());
        if (message.error) { finish(new Error(`Live API error ${Number(message.error.code) || "unknown"}`)); return; }
        if (message.setupComplete) {
          console.log(JSON.stringify({ setupComplete: true, model: lease.model }));
          void replay(Buffer.concat([Buffer.alloc(16000), speech, Buffer.alloc(48000)]))
            .catch(() => finish(new Error("Synthetic audio replay failed")));
        }
        const content = message.serverContent;
        if (!content) return;
        inputCharacters += content.inputTranscription?.text?.length || 0;
        outputCharacters += content.outputTranscription?.text?.length || 0;
        for (const part of content.modelTurn?.parts || []) {
          if (!part.inlineData?.mimeType?.startsWith("audio/pcm")) continue;
          sampleRate = Number(/rate=(\d+)/.exec(part.inlineData.mimeType)?.[1] || 24000);
          audio.push(Buffer.from(part.inlineData.data, "base64"));
        }
        if (content.turnComplete) {
          const bytes = Buffer.concat(audio); audio = []; turn++;
          console.log(JSON.stringify({ completedTurn: turn, inputTranscriptCharacters: inputCharacters,
            outputTranscriptCharacters: outputCharacters, audioBytes: bytes.length, sampleRate }));
          if (!bytes.length || !outputCharacters) { finish(new Error("Expected speech and transcription were missing")); return; }
          if (inputCharacters > 0) finish();
          else finish(new Error("Audio input transcription was missing"));
        }
      }).catch(() => finish(new Error("Live response parsing failed")));
    };
  });
  console.log("PASS real Gemini Live: token, setup, paced PCM speech input, speech transcription, spoken answer and clean close. Synthetic audio only.");
}

verify().then(() => process.exit(0)).catch((error) => {
  console.error(error.code || (error.cmd ? "Windows speech diagnostic could not start" : error.message)); process.exit(1);
});

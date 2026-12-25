const config = require("../../config/env");
const { AppError } = require("../../shared/errors");

const TOKEN_URL = "https://generativelanguage.googleapis.com/v1beta/auth_tokens";

function voiceError(status) {
  if (status === 429) return new AppError({ status: 429, code: "AI_RATE_LIMITED",
    message: "Gemini Live has reached a rate or quota limit. Check your Google AI Studio project limits." });
  if (status === 401 || status === 403) return new AppError({ status: 502, code: "AI_PROVIDER_AUTH",
    message: "Gemini rejected the configured credentials or Live API access." });
  if (status === 400 || status === 404) return new AppError({ status: 502, code: "AI_PROVIDER_REQUEST_INVALID",
    message: "Gemini rejected the Live model or session configuration. Check GEMINI_LIVE_MODEL and project access." });
  return new AppError({ status: 503, code: "AI_VOICE_UNAVAILABLE",
    message: "Gemini Live is temporarily unavailable. Please try again later." });
}

function createGeminiVoiceProvider(options = {}) {
  const apiKey = options.apiKey ?? config.ai.geminiApiKey;
  const model = options.model || config.ai.geminiLiveModel;
  const voice = options.voice || config.ai.geminiLiveVoice;
  const fetchImpl = options.fetchImpl || globalThis.fetch;
  const now = options.now || Date.now;

  async function createSession({ instructions, expiresAtSeconds }) {
    if (!apiKey) throw new AppError({ status: 503, code: "AI_VOICE_UNAVAILABLE",
      message: "Gemini voice needs GEMINI_API_KEY (or google_gemini_api) on the server." });
    try {
      // Empty fieldMask means the entire setup is server-owned, including no tools.
      // Never return the permanent key or private instructions to the browser.
      const response = await fetchImpl(TOKEN_URL, {
        method: "POST", headers: { "Content-Type": "application/json", "x-goog-api-key": apiKey },
        signal: AbortSignal.timeout(15000),
        body: JSON.stringify({ uses: 1,
          expireTime: new Date(expiresAtSeconds * 1000).toISOString(),
          newSessionExpireTime: new Date(Math.min(now() + 60000, expiresAtSeconds * 1000)).toISOString(),
          bidiGenerateContentSetup: {
            model: `models/${model}`,
            generationConfig: { responseModalities: ["AUDIO"],
              speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: voice } } } },
            systemInstruction: { parts: [{ text: instructions }] },
            inputAudioTranscription: {}, outputAudioTranscription: {}, tools: [],
          },
        }),
      });
      if (!response.ok) { await response.body?.cancel(); throw voiceError(response.status); }
      const result = await response.json();
      if (typeof result.name !== "string" || !result.name.startsWith("auth_tokens/")) throw voiceError();
      return { provider: "gemini", token: result.name, model, voice };
    } catch (error) {
      if (error instanceof AppError) throw error;
      throw voiceError();
    }
  }
  return { createSession };
}

module.exports = createGeminiVoiceProvider();
module.exports.createGeminiVoiceProvider = createGeminiVoiceProvider;
module.exports.TOKEN_URL = TOKEN_URL;

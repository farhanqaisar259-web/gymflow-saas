const path = require("node:path");
const dotenv = require("dotenv");

dotenv.config({ path: path.resolve(__dirname, "../../.env"), quiet: true });

function required(environment, name, fallback) {
  const value = environment[name] ?? fallback;
  if (value === undefined || value === null || value === "") {
    throw new Error(`Missing required environment variable: ${name}`);
  }
  return value;
}

function positiveInteger(environment, name, fallback, maximum = Number.MAX_SAFE_INTEGER) {
  const raw = environment[name] || String(fallback);
  const value = Number(raw);
  if (!Number.isInteger(value) || value <= 0 || value > maximum) {
    throw new Error(`${name} must be a positive integer no greater than ${maximum}`);
  }
  return value;
}

function clientOrigin(environment, isProduction) {
  const raw = environment.CLIENT_ORIGIN || (isProduction ? "" : "http://localhost:5173");
  if (!raw) throw new Error("Missing required environment variable: CLIENT_ORIGIN");
  let url;
  try {
    url = new URL(raw);
  } catch {
    throw new Error("CLIENT_ORIGIN must be an absolute HTTP(S) origin");
  }
  if (!["http:", "https:"].includes(url.protocol) || url.username || url.password ||
      url.pathname !== "/" || url.search || url.hash) {
    throw new Error("CLIENT_ORIGIN must be an absolute HTTP(S) origin without a path");
  }
  if (isProduction && url.protocol !== "https:") {
    throw new Error("CLIENT_ORIGIN must use HTTPS when NODE_ENV=production");
  }
  return url.origin;
}

function modelIdentifier(environment, name, fallback) {
  const model = (environment[name] || fallback).trim();
  if (!/^[A-Za-z0-9._:/-]{1,100}$/.test(model)) {
    throw new Error(`${name} must be a valid model identifier`);
  }
  return model;
}

function realtimeVoice(environment) {
  const voice = (environment.OPENAI_REALTIME_VOICE || "marin").trim();
  if (!/^[A-Za-z0-9_-]{1,40}$/.test(voice)) {
    throw new Error("OPENAI_REALTIME_VOICE must be a valid voice identifier");
  }
  return voice;
}

function buildConfig(environment) {
  const nodeEnv = environment.NODE_ENV || "development";
  if (!["development", "test", "production"].includes(nodeEnv)) {
    throw new Error("NODE_ENV must be development, test, or production");
  }
  const isProduction = nodeEnv === "production";
  const databaseTls = environment.DB_SSL === "true";
  if (environment.DB_SSL && !["true", "false"].includes(environment.DB_SSL)) {
    throw new Error("DB_SSL must be true or false");
  }
  if (environment.DB_SSL_CA_FILE && !databaseTls) throw new Error("DB_SSL_CA_FILE requires DB_SSL=true");
  if (isProduction && !environment.DB_PASSWORD) throw new Error("DB_PASSWORD is required in production");
  const aiProvider = (environment.AI_PROVIDER ||
    (environment.GEMINI_API_KEY || environment.google_gemini_api || environment.GROQ_API_KEY ? "auto" : "local"))
    .trim().toLowerCase();
  if (!["openai", "gemini", "groq", "local", "auto"].includes(aiProvider)) {
    throw new Error("AI_PROVIDER must be auto, openai, gemini, groq, or local");
  }
  const trustProxyHops = environment.TRUST_PROXY_HOPS
    ? positiveInteger(environment, "TRUST_PROXY_HOPS", undefined, 10)
    : null;
  return Object.freeze({
    nodeEnv,
    isProduction,
    port: positiveInteger(environment, "PORT", 5000, 65535),
    clientOrigin: clientOrigin(environment, isProduction),
    trustProxyHops,
    session: Object.freeze({
      cookieName: "gym_session",
      csrfCookieName: "gym_csrf",
      ttlHours: positiveInteger(environment, "SESSION_TTL_HOURS", 12, 720),
    }),
    ai: Object.freeze({
      provider: aiProvider,
      apiKey: (environment.OPENAI_API_KEY || "").trim(),
      model: modelIdentifier(environment, "OPENAI_MODEL", "gpt-6-astra"),
      geminiApiKey: (environment.GEMINI_API_KEY || environment.google_gemini_api || "").trim(),
      geminiModel: modelIdentifier(environment, "GEMINI_MODEL", "gemini-3.5-flash-lite"),
      groqApiKey: (environment.GROQ_API_KEY || "").trim(),
      groqModel: modelIdentifier(environment, "GROQ_MODEL", "openai/gpt-oss-120b"),
      geminiLiveModel: modelIdentifier(environment, "GEMINI_LIVE_MODEL", "gemini-3.8-live"),
      geminiLiveVoice: modelIdentifier(environment, "GEMINI_LIVE_VOICE", "Aoede"),
      geminiMaxOutputTokens: positiveInteger(environment, "GEMINI_MAX_OUTPUT_TOKENS", 4096, 65536),
      contextMessageLimit: positiveInteger(environment, "AI_CONTEXT_MESSAGE_LIMIT", 80, 200),
      maxOutputTokens: positiveInteger(
        environment,
        "OPENAI_MAX_OUTPUT_TOKENS",
        1200,
        10000
      ),
      realtimeModel: modelIdentifier(
        environment, "OPENAI_REALTIME_MODEL", "gpt-realtime-2.1"
      ),
      realtimeTranscriptionModel: modelIdentifier(
        environment, "OPENAI_REALTIME_TRANSCRIPTION_MODEL", "gpt-transcribe"
      ),
      realtimeVoice: realtimeVoice(environment),
      voiceMaxDurationSeconds: positiveInteger(
        environment, "AI_VOICE_MAX_DURATION_SECONDS", 600, 3600
      ),
      voiceSessionRateLimit: positiveInteger(
        environment, "AI_VOICE_SESSION_RATE_LIMIT", 5, 60
      ),
      imageModel: modelIdentifier(
        environment, "OPENAI_IMAGE_MODEL", "dall-e-3"
      ),
      imageEditModel: modelIdentifier(
        environment, "OPENAI_IMAGE_EDIT_MODEL", "dall-e-2"
      ),
      mediaRateLimit: positiveInteger(
        environment, "AI_MEDIA_RATE_LIMIT", 10, 60
      ),
    }),
    database: Object.freeze({
      user: required(environment, "DB_USER"),
      host: required(environment, "DB_HOST"),
      database: required(environment, "DB_NAME"),
      // A blank password is the verified default for an unchanged local XAMPP
      // root account. Production deployments should supply a secret value.
      password: environment.DB_PASSWORD ?? "",
      port: positiveInteger(environment, "DB_PORT", 3306, 65535),
    }),
    databaseTls: Object.freeze({ enabled: databaseTls, caFile: environment.DB_SSL_CA_FILE || "" }),
    files: Object.freeze({
      storageRoot: path.resolve(environment.FILE_STORAGE_ROOT || path.resolve(__dirname, "../../storage")),
      maxBytes: positiveInteger(environment, "FILE_MAX_BYTES", 5 * 1024 * 1024, 25 * 1024 * 1024),
    }),
    superAdminEmails: Object.freeze(
      (environment.SUPER_ADMIN_EMAILS || "farhanqaisar259@gmail.com,superadmin@gymflow.io")
        .split(",")
        .map((email) => email.trim().toLowerCase())
        .filter(Boolean)
    ),
  });
}

const config = buildConfig(process.env);

module.exports = Object.freeze({ ...config, buildConfig });

const test = require("node:test");
const assert = require("node:assert/strict");

const { buildConfig } = require("../src/config/env");

const database = { DB_HOST: "db.example", DB_PORT: "3306", DB_NAME: "gymflow",
  DB_USER: "gymflow", DB_PASSWORD: "secret" };
const production = { ...database, NODE_ENV: "production" };

test("production configuration requires an explicit HTTPS client origin", () => {
  assert.throws(() => buildConfig(production),
    /CLIENT_ORIGIN/);
  assert.throws(() => buildConfig({ ...production,
    CLIENT_ORIGIN: "http://app.example.test" }), /HTTPS/);
  assert.equal(buildConfig({ ...production,
    CLIENT_ORIGIN: "https://app.example.test" }).clientOrigin, "https://app.example.test");
});

test("configuration rejects unsafe or mistyped runtime values", () => {
  assert.throws(() => buildConfig({ ...database, NODE_ENV: "prod" }), /NODE_ENV/);
  assert.throws(() => buildConfig({ ...database, PORT: "70000" }), /PORT/);
  assert.throws(() => buildConfig({ ...database, CLIENT_ORIGIN: "https://app.example/path" }),
    /without a path/);
  assert.throws(() => buildConfig({ ...database, TRUST_PROXY_HOPS: "0" }),
    /TRUST_PROXY_HOPS/);
});

test("development configuration keeps explicit local defaults", () => {
  const config = buildConfig(database);
  assert.equal(config.nodeEnv, "development");
  assert.equal(config.clientOrigin, "http://localhost:5173");
  assert.equal(config.port, 5000);
  assert.equal(config.database.port, 3306);
  assert.equal(config.trustProxyHops, null);
  assert.equal(config.ai.apiKey, "");
  assert.equal(config.ai.model, "gpt-6-astra");
  assert.equal(config.ai.maxOutputTokens, 1200);
  assert.equal(config.ai.realtimeModel, "gpt-realtime-2.1");
  assert.equal(config.ai.realtimeTranscriptionModel, "gpt-transcribe");
  assert.equal(config.ai.realtimeVoice, "marin");
  assert.equal(config.ai.voiceMaxDurationSeconds, 600);
  assert.equal(config.ai.voiceSessionRateLimit, 5);
});

test("AI provider configuration is server-side, configurable, and bounded", () => {
  const config = buildConfig({ ...database,
    OPENAI_API_KEY: "  test-key  ", OPENAI_MODEL: "custom-model-1",
    OPENAI_MAX_OUTPUT_TOKENS: "2500",
  });
  assert.equal(config.ai.apiKey, "test-key");
  assert.equal(config.ai.model, "custom-model-1");
  assert.equal(config.ai.maxOutputTokens, 2500);
  assert.throws(() => buildConfig({ ...database, OPENAI_MODEL: "bad model" }), /OPENAI_MODEL/);
  assert.throws(() => buildConfig({ ...database, OPENAI_MAX_OUTPUT_TOKENS: "10001" }),
    /OPENAI_MAX_OUTPUT_TOKENS/);
  assert.throws(() => buildConfig({ ...database, AI_VOICE_MAX_DURATION_SECONDS: "3601" }),
    /AI_VOICE_MAX_DURATION_SECONDS/);
  assert.throws(() => buildConfig({ ...database, OPENAI_REALTIME_MODEL: "bad model" }),
    /OPENAI_REALTIME_MODEL/);
});

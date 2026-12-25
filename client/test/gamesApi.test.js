import test from "node:test";
import assert from "node:assert/strict";
import { getGameLeaderboard, submitGameResult } from "../src/features/games/games.api.js";

const originalDocument = globalThis.document;
const originalWindow = globalThis.window;
const originalFetch = globalThis.fetch;

test.afterEach(() => {
  globalThis.document = originalDocument;
  globalThis.window = originalWindow;
  globalThis.fetch = originalFetch;
});

function mockBrowser(payload) {
  const calls = [];
  globalThis.document = { cookie: "gym_csrf=csrf-token" };
  globalThis.window = { dispatchEvent() {} };
  globalThis.fetch = async (url, options) => {
    calls.push({ url, options });
    return { ok: true, status: 200, json: async () => payload };
  };
  return calls;
}

test("completed game request includes organization, CSRF, run id, and controlled result body", async () => {
  const calls = mockBrowser({ data: { id: "result-id" } });
  const result = {
    runId: "5b8a0c6c-adc7-48c4-a7f8-2c4679949e77",
    game: "reaction",
    difficulty: "normal",
    score: 1800,
    durationMs: 5200,
    metrics: { successfulReactions: 5, falseStarts: 0, fastestMs: 180,
      slowestMs: 260, averageMs: 215 },
  };

  await submitGameResult("org-1", result);

  assert.equal(calls.length, 1);
  assert.equal(calls[0].url, "/api/v1/games/results");
  assert.equal(calls[0].options.method, "POST");
  assert.equal(calls[0].options.headers.get("X-Organization-Id"), "org-1");
  assert.equal(calls[0].options.headers.get("X-CSRF-Token"), "csrf-token");
  assert.deepEqual(JSON.parse(calls[0].options.body), result);
});

test("leaderboard request constructs encoded server filters without a mutation token", async () => {
  const calls = mockBrowser({ data: [], meta: { page: 2, pageSize: 10, total: 0 } });
  await getGameLeaderboard("org-2", {
    game: "target-trainer", difficulty: "hard", period: "week", page: "2", pageSize: "10",
  });

  assert.match(calls[0].url, /^\/api\/v1\/games\/leaderboard\?/);
  const query = new URL(calls[0].url, "https://gym.test").searchParams;
  assert.equal(query.get("game"), "target-trainer");
  assert.equal(query.get("difficulty"), "hard");
  assert.equal(query.get("period"), "week");
  assert.equal(query.get("page"), "2");
  assert.equal(calls[0].options.headers.get("X-Organization-Id"), "org-2");
  assert.equal(calls[0].options.headers.has("X-CSRF-Token"), false);
});

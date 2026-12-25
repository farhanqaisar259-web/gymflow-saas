import test from "node:test";
import assert from "node:assert/strict";
import { submitGameResultOnce } from "../src/features/games/gameSubmission.js";

test("a completed run is submitted exactly once even when completion is observed twice", async () => {
  const submittedRuns = new Set();
  const requests = [];
  const submit = async (body) => { requests.push(body); return { data: { id: "result-1" } }; };
  const input = { submittedRuns, runId: "run-1", payload: { game: "snake" }, submit };

  const first = await submitGameResultOnce(input);
  const duplicate = await submitGameResultOnce(input);

  assert.equal(first.submitted, true);
  assert.deepEqual(duplicate, { submitted: false, duplicate: true });
  assert.equal(requests.length, 1);
  assert.equal(requests[0].runId, "run-1");
});

test("submission failure is returned for a non-blocking toast and is never retried automatically", async () => {
  const submittedRuns = new Set();
  let attempts = 0;
  const submit = async () => { attempts += 1; throw new Error("offline"); };
  const input = { submittedRuns, runId: "run-2", payload: { game: "memory" }, submit };

  const failed = await submitGameResultOnce(input);
  const duplicate = await submitGameResultOnce(input);

  assert.equal(failed.submitted, true);
  assert.equal(failed.error.message, "offline");
  assert.equal(duplicate.duplicate, true);
  assert.equal(attempts, 1);
});

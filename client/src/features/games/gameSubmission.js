export function createGameRunId() {
  return crypto.randomUUID();
}

export async function submitGameResultOnce({ submittedRuns, runId, payload, submit }) {
  if (!runId || submittedRuns.has(runId)) {
    return { submitted: false, duplicate: true };
  }

  submittedRuns.add(runId);
  try {
    return { submitted: true, response: await submit({ runId, ...payload }) };
  } catch (error) {
    return { submitted: true, error };
  }
}

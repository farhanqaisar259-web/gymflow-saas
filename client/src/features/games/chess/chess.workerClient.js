// The worker is owned by one request. Termination plus an active guard handles
// even already-queued callbacks after undo, restart, mode changes, or unmount.
export function startChessJob({ state, difficulty, onResult, onError,
  createWorker = () => new Worker(new URL("./chess.worker.js", import.meta.url), { type: "module" }),
  timeoutMs = 12000 }) {
  let active = true, worker, timer;
  function cancel() { active = false; clearTimeout(timer); worker?.terminate(); }
  function fail() {
    if (!active) return;
    cancel();
    onError("Computer engine unavailable. Retry, undo, or start a local game.");
  }
  try {
    worker = createWorker();
    worker.onmessage = ({ data }) => {
      if (!active) return;
      if (data?.error || !data?.move) { fail(); return; }
      cancel();
      onResult(data.move);
    };
    worker.onerror = fail;
    worker.onmessageerror = fail;
    timer = setTimeout(fail, timeoutMs);
    worker.postMessage({ state, difficulty });
  } catch { fail(); }
  return cancel;
}

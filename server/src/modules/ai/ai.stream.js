const { AppError } = require("../../shared/errors");

function openEventStream(res) {
  res.status(200);
  res.set({
    "Content-Type": "text/event-stream; charset=utf-8",
    "Cache-Control": "no-cache, no-transform",
    Connection: "keep-alive",
    "X-Accel-Buffering": "no",
  });
  res.flushHeaders();
}

function writeEvent(res, event, data) {
  if (res.destroyed || res.writableEnded) return false;
  res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
  res.flush?.();
  return true;
}

function publicStreamError(error) {
  if (error instanceof AppError) {
    return { code: error.code, message: error.message,
      retryable: error.status === 429 || error.status >= 500 };
  }
  return {
    code: "AI_STREAM_ERROR",
    message: "The response could not be completed. Your message was saved; please try again.",
    retryable: true,
  };
}

module.exports = { openEventStream, writeEvent, publicStreamError };

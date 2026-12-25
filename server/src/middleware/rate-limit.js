const { AppError } = require("../shared/errors");

function rateLimit({ windowMs, limit }) {
  const attempts = new Map();
  const cleanup = setInterval(() => {
    const now = Date.now();
    for (const [key, value] of attempts) {
      if (value.resetAt <= now) attempts.delete(key);
    }
  }, windowMs).unref();

  const middleware = (req, res, next) => {
    const key = req.ip || req.socket.remoteAddress || "unknown";
    const now = Date.now();
    const current = attempts.get(key);
    const record = !current || current.resetAt <= now
      ? { count: 1, resetAt: now + windowMs }
      : { count: current.count + 1, resetAt: current.resetAt };
    attempts.set(key, record);
    res.set("RateLimit-Limit", String(limit));
    res.set("RateLimit-Remaining", String(Math.max(0, limit - record.count)));
    if (record.count > limit) {
      res.set("Retry-After", String(Math.ceil((record.resetAt - now) / 1000)));
      return next(new AppError({
        status: 429,
        code: "RATE_LIMITED",
        message: "Too many attempts. Please try again later.",
      }));
    }
    next();
  };

  middleware.close = () => clearInterval(cleanup);
  return middleware;
}

module.exports = rateLimit;

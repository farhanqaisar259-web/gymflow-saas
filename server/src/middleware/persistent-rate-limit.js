const { createHash } = require("node:crypto");
const pool = require("../db/pool");
const { AppError } = require("../shared/errors");

let requestsSinceCleanup = 0;

function persistentRateLimit({ windowMs, limit }) {
  if (windowMs !== 60 * 60 * 1000) throw new Error("Persistent SaaS rate limits currently support a one-hour window.");
  return async (req, res, next) => {
    try {
      const ip = req.ip || req.socket.remoteAddress || "unknown";
      const ipHash = createHash("sha256").update(ip).digest("hex");
      await pool.query(`INSERT INTO saas_signup_rate_limits (ip_hash, window_started_at, attempts)
        VALUES (?, UTC_TIMESTAMP(3), 1)
        ON DUPLICATE KEY UPDATE
          attempts=IF(window_started_at <= UTC_TIMESTAMP(3) - INTERVAL 1 HOUR, 1, attempts + 1),
          window_started_at=IF(window_started_at <= UTC_TIMESTAMP(3) - INTERVAL 1 HOUR, UTC_TIMESTAMP(3), window_started_at)`, [ipHash]);
      const { rows } = await pool.query(`SELECT attempts,
        TIMESTAMPADD(HOUR, 1, window_started_at) AS reset_at
        FROM saas_signup_rate_limits WHERE ip_hash=?`, [ipHash]);
      const record = rows[0];
      const attempts = Number(record?.attempts || limit + 1);
      const retrySeconds = Math.max(1, Math.ceil((new Date(record.reset_at).getTime() - Date.now()) / 1000));
      res.set("RateLimit-Limit", String(limit));
      res.set("RateLimit-Remaining", String(Math.max(0, limit - attempts)));
      if (attempts > limit) {
        res.set("Retry-After", String(retrySeconds));
        return next(new AppError({ status: 429, code: "RATE_LIMITED", message: "Too many signup attempts. Please try again later." }));
      }
      requestsSinceCleanup += 1;
      if (requestsSinceCleanup >= 100) {
        requestsSinceCleanup = 0;
        void pool.query("DELETE FROM saas_signup_rate_limits WHERE window_started_at < UTC_TIMESTAMP(3) - INTERVAL 1 DAY").catch(() => {});
      }
      return next();
    } catch (error) {
      return next(error);
    }
  };
}

module.exports = persistentRateLimit;

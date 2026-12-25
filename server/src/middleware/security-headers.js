const config = require("../config/env");

function headersForEnvironment(isProduction) {
  return {
    "Cache-Control": "no-store",
    "Content-Security-Policy": "default-src 'none'; frame-ancestors 'none'; base-uri 'none'",
    "X-Content-Type-Options": "nosniff",
    "X-Frame-Options": "DENY",
    "Referrer-Policy": "no-referrer",
    "Permissions-Policy": "camera=(), microphone=(), geolocation=()",
    "Cross-Origin-Resource-Policy": "same-site",
    ...(isProduction
      ? { "Strict-Transport-Security": "max-age=31536000; includeSubDomains" }
      : {}),
  };
}

function securityHeaders(_req, res, next) {
  res.set(headersForEnvironment(config.isProduction));
  next();
}

module.exports = securityHeaders;
module.exports.headersForEnvironment = headersForEnvironment;

function safeRequestPath(req) { return req.originalUrl.split("?")[0]; }

module.exports = { safeRequestPath };

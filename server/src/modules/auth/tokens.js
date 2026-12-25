const { createHash, randomBytes } = require("node:crypto");

function createToken() {
  return randomBytes(32).toString("base64url");
}

function hashToken(token) {
  return createHash("sha256").update(token).digest("hex");
}

module.exports = { createToken, hashToken };

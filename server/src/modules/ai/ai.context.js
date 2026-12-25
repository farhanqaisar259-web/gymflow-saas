function cleanDisplayName(value) {
  return typeof value === "string" ? value.trim().replace(/\s+/g, " ").slice(0, 120) : "";
}

function buildPersonalContext({ user } = {}) {
  const displayName = cleanDisplayName(user?.displayName);
  if (!displayName) return "No additional personal context is available.";
  return `Authenticated display name: ${JSON.stringify(displayName)}.`;
}

module.exports = { buildPersonalContext, cleanDisplayName };

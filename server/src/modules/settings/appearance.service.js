const pool = require("../../db/pool");
const { withTransaction } = require("../../db/transaction");
const audit = require("../audit/audit.repository");
const { ValidationError } = require("../../shared/errors");

const defaults = Object.freeze({
  primary: "#2563eb", accent: "#15803d", background: "#f4f7fb", surface: "#ffffff",
  text: "#172033", muted: "#667085", border: "#dfe5ee", success: "#15803d", danger: "#c81e1e",
  surfaceStyle: "solid", radius: 10, density: "comfortable", motion: "standard",
  fontScale: 1, shadow: "soft", sidebarStyle: "classic", pageWidth: "wide", glow: "none",
});
const keys = Object.keys(defaults);
const hex = /^#[0-9a-f]{6}$/i;
const allowed = {
  surfaceStyle: ["solid", "glass"], density: ["compact", "comfortable", "spacious"],
  motion: ["reduced", "standard", "expressive"], shadow: ["none", "soft", "floating"],
  sidebarStyle: ["classic", "match", "accent"], pageWidth: ["focused", "wide", "full"],
  glow: ["none", "subtle", "strong"],
};

function validate(input) {
  const body = input && typeof input === "object" && !Array.isArray(input) ? input : {};
  const unknown = Object.keys(body).filter((key) => !keys.includes(key));
  const fields = {};
  if (unknown.length) fields.settings = ["Unknown appearance settings are not allowed."];
  const result = { ...defaults };
  for (const key of ["primary", "accent", "background", "surface", "text", "muted", "border", "success", "danger"]) {
    if (!hex.test(body[key] || "")) fields[key] = ["Choose a six-digit hexadecimal color."];
    else result[key] = body[key].toLowerCase();
  }
  for (const [key, values] of Object.entries(allowed)) {
    if (!values.includes(body[key])) fields[key] = [`Choose one of: ${values.join(", ")}.`];
    else result[key] = body[key];
  }
  const radius = Number(body.radius), fontScale = Number(body.fontScale);
  if (!Number.isInteger(radius) || radius < 4 || radius > 24) fields.radius = ["Corner radius must be from 4 to 24 pixels."];
  else result.radius = radius;
  if (!Number.isFinite(fontScale) || fontScale < 0.9 || fontScale > 1.15) fields.fontScale = ["Font scale must be from 0.90 to 1.15."];
  else result.fontScale = Math.round(fontScale * 100) / 100;
  if (Object.keys(fields).length) throw new ValidationError(fields);
  return result;
}

async function get({ organizationId }, db = pool) {
  const row = (await db.query("SELECT settings_json settings,updated_at updatedAt FROM organization_appearance_settings WHERE organization_id=?", [organizationId])).rows[0];
  if (!row) return { settings: { ...defaults }, customized: false, updatedAt: null };
  const saved = typeof row.settings === "string" ? JSON.parse(row.settings) : row.settings;
  return { settings: { ...defaults, ...saved }, customized: true, updatedAt: row.updatedAt };
}

async function update({ organizationId, actorUserId, data, requestId }) {
  const settings = validate(data);
  return withTransaction(async (db) => {
    await db.query(`INSERT INTO organization_appearance_settings(organization_id,settings_json,updated_by_user_id)
      VALUES(?,?,?) ON DUPLICATE KEY UPDATE settings_json=VALUES(settings_json),updated_by_user_id=VALUES(updated_by_user_id)`,
    [organizationId, JSON.stringify(settings), actorUserId]);
    await audit.record({ organizationId, actorUserId, eventType: "settings.appearance_updated",
      metadata: { surfaceStyle: settings.surfaceStyle, density: settings.density, motion: settings.motion }, requestId }, db);
    return { settings, customized: true };
  });
}

async function reset({ organizationId, actorUserId, requestId }) {
  return withTransaction(async (db) => {
    await db.query("DELETE FROM organization_appearance_settings WHERE organization_id=?", [organizationId]);
    await audit.record({ organizationId, actorUserId, eventType: "settings.appearance_reset", metadata: {}, requestId }, db);
    return { settings: { ...defaults }, customized: false };
  });
}

module.exports = { defaults, validate, get, update, reset };

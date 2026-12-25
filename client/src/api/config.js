export function resolveApiBaseUrl(value) {
  const configured = typeof value === "string" ? value.trim() : "";
  return (configured || "/api/v1").replace(/\/$/, "");
}

export function resolveApiBaseUrl(value) {
  if (typeof window !== "undefined" && window.location.hostname === "gymflow-saas-v62j.vercel.app") {
    return "/api/v1";
  }
  const configured = typeof value === "string" ? value.trim() : "";
  return (configured || "/api/v1").replace(/\/$/, "");
}

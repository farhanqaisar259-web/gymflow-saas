import { resolveApiBaseUrl } from "./config.js";

const API_BASE_URL = resolveApiBaseUrl(import.meta.env?.VITE_API_URL);

export class ApiError extends Error {
  constructor(response, payload) {
    super(payload?.error?.message || `Request failed with status ${response.status}`);
    this.name = "ApiError";
    this.status = response.status;
    this.code = payload?.error?.code || "REQUEST_FAILED";
    this.fields = payload?.error?.fields || {};
    this.requestId = payload?.error?.requestId;
  }
}

function cookie(name) {
  const prefix = `${encodeURIComponent(name)}=`;
  const value = document.cookie.split("; ").find((item) => item.startsWith(prefix));
  return value ? decodeURIComponent(value.slice(prefix.length)) : "";
}

export async function apiRequest(path, options = {}) {
  const method = options.method || "GET";
  const headers = new Headers(options.headers);
  if (options.body !== undefined) headers.set("Content-Type", "application/json");
  if (options.organizationId) headers.set("X-Organization-Id", options.organizationId);
  const isMutation = !["GET", "HEAD", "OPTIONS"].includes(method.toUpperCase());
  if (isMutation) {
    const csrfToken = cookie("gym_csrf");
    if (csrfToken) headers.set("X-CSRF-Token", csrfToken);
  }

  if (isMutation && typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent("gym:activity", { detail: { delta: 1 } }));
  }

  let response;
  try {
    response = await fetch(`${API_BASE_URL}${path}`, {
      ...options,
      method,
      headers,
      credentials: "include",
      body: options.body === undefined ? undefined : JSON.stringify(options.body),
    });
  } finally {
    if (isMutation && typeof window !== "undefined") {
      window.dispatchEvent(new CustomEvent("gym:activity", { detail: { delta: -1 } }));
    }
  }

  if (response.status === 204) return null;
  const payload = await response.json().catch(() => null);
  if (!response.ok) {
    if (response.status === 401) window.dispatchEvent(new Event("gym:unauthenticated"));
    throw new ApiError(response, payload);
  }
  return payload;
}

export async function apiStream(path, options = {}) {
  const method = options.method || "POST";
  const headers = new Headers(options.headers);
  headers.set("Accept", "text/event-stream");
  if (options.body !== undefined) headers.set("Content-Type", "application/json");
  if (options.organizationId) headers.set("X-Organization-Id", options.organizationId);
  const csrfToken = cookie("gym_csrf");
  if (csrfToken) headers.set("X-CSRF-Token", csrfToken);

  const response = await fetch(`${API_BASE_URL}${path}`, {
    ...options,
    method,
    headers,
    credentials: "include",
    body: options.body === undefined ? undefined : JSON.stringify(options.body),
  });
  if (!response.ok) {
    const payload = await response.json().catch(() => null);
    if (response.status === 401) window.dispatchEvent(new Event("gym:unauthenticated"));
    throw new ApiError(response, payload);
  }
  if (!response.headers.get("content-type")?.includes("text/event-stream")) {
    throw new ApiError(response, {
      error: { code: "INVALID_STREAM", message: "The AI response stream was unavailable." },
    });
  }
  return response;
}

export async function apiDownload(path, options = {}) {
  const method = options.method || "GET";
  const headers = new Headers(options.headers);
  if (options.organizationId) headers.set("X-Organization-Id", options.organizationId);
  const response = await fetch(`${API_BASE_URL}${path}`, {
    ...options,
    method,
    headers,
    credentials: "include",
  });
  if (!response.ok) {
    const payload = await response.json().catch(() => null);
    if (response.status === 401) window.dispatchEvent(new Event("gym:unauthenticated"));
    throw new ApiError(response, payload);
  }
  return response.blob();
}

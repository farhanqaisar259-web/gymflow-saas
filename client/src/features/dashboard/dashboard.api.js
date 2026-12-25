import { apiRequest } from "../../api/client.js";

const inFlight = new Map();

export function getDashboard(organizationId, { force = false } = {}) {
  if (force) inFlight.delete(organizationId);
  if (!inFlight.has(organizationId)) {
    const request = apiRequest("/dashboard", { organizationId })
      .finally(() => inFlight.delete(organizationId));
    inFlight.set(organizationId, request);
  }
  return inFlight.get(organizationId);
}

import { apiRequest } from "../../api/client.js";

export function listPlans(organizationId, query) {
  const params = new URLSearchParams(query);
  return apiRequest(`/membership-plans?${params}`, { organizationId });
}

export function getPlan(organizationId, planId) {
  return apiRequest(`/membership-plans/${planId}`, { organizationId });
}

export function createPlan(organizationId, data) {
  return apiRequest("/membership-plans", { method: "POST", organizationId, body: data });
}

export function updatePlan(organizationId, planId, data) {
  return apiRequest(`/membership-plans/${planId}`, { method: "PUT", organizationId, body: data });
}

export function changePlanStatus(organizationId, planId, status) {
  return apiRequest(`/membership-plans/${planId}/status`, {
    method: "PATCH", organizationId, body: { status },
  });
}

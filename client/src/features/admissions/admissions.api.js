import { apiRequest } from "../../api/client.js";

export function listAdmissions(organizationId, query = {}) {
  return apiRequest(`/admissions?${new URLSearchParams(query)}`, { organizationId });
}
export function createAdmission(organizationId, data, idempotencyKey) {
  return apiRequest("/admissions", { method: "POST", organizationId, body: data,
    headers: { "Idempotency-Key": idempotencyKey } });
}
export function cancelAdmission(organizationId, admissionId, reason, idempotencyKey) {
  return apiRequest(`/admissions/${admissionId}/cancel`, { method: "POST", organizationId,
    body: { reason }, headers: { "Idempotency-Key": idempotencyKey } });
}

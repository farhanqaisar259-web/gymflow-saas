import { apiRequest } from "../../api/client.js";

export function signupGym(body) {
  return apiRequest("/saas/signup", { method: "POST", body });
}

export function getSaasPlan(organizationId) {
  return apiRequest("/saas/plan", { organizationId });
}

export function upgradeSaasPlan(organizationId, plan) {
  return apiRequest("/saas/upgrade", { method: "POST", organizationId, body: { plan } });
}

export function renewSaasPlan(organizationId) {
  return apiRequest("/saas/renew", { method: "POST", organizationId });
}

export function cancelSaasPlan(organizationId) {
  return apiRequest("/saas/cancel", { method: "POST", organizationId });
}

export function getSaasAlerts(organizationId) {
  return apiRequest("/saas/alerts", { organizationId });
}

export function hireStaff(organizationId, body) {
  return apiRequest("/saas/hire-staff", { method: "POST", organizationId, body });
}

export function createMemberPortalAccount(organizationId, body) {
  return apiRequest("/saas/member-portal-account", { method: "POST", organizationId, body });
}

export function listCleaningTasks(organizationId, date = "") {
  const qs = date ? `?date=${encodeURIComponent(date)}` : "";
  return apiRequest(`/saas/cleaning-tasks${qs}`, { organizationId });
}

export function addCleaningTask(organizationId, body) {
  return apiRequest("/saas/cleaning-tasks", { method: "POST", organizationId, body });
}

export function updateCleaningTask(organizationId, taskId, body) {
  return apiRequest(`/saas/cleaning-tasks/${taskId}`, { method: "PATCH", organizationId, body });
}

export function listFitnessPlans(organizationId, memberId = "") {
  const qs = memberId ? `?memberId=${encodeURIComponent(memberId)}` : "";
  return apiRequest(`/saas/fitness-plans${qs}`, { organizationId });
}

export function createFitnessPlan(organizationId, body) {
  return apiRequest("/saas/fitness-plans", { method: "POST", organizationId, body });
}

export function getMemberPortal(organizationId) {
  return apiRequest("/saas/member-portal", { organizationId });
}

export function getPosCatalog(organizationId) {
  return apiRequest("/saas/pos/catalog", { organizationId });
}

export function posSell(organizationId, body) {
  return apiRequest("/saas/pos/sell", { method: "POST", organizationId, body });
}

export function quickCheckIn(organizationId, code) {
  return apiRequest("/saas/quick-checkin", { method: "POST", organizationId, body: { code } });
}

export function listProgressLogs(organizationId, memberId = "") {
  const qs = memberId ? `?memberId=${encodeURIComponent(memberId)}` : "";
  return apiRequest(`/saas/progress-logs${qs}`, { organizationId });
}

export function addProgressLog(organizationId, body) {
  return apiRequest("/saas/progress-logs", { method: "POST", organizationId, body });
}

export function getCleanerShift(organizationId) {
  return apiRequest("/saas/cleaner-shift", { organizationId });
}

export function toggleCleanerShift(organizationId, action) {
  return apiRequest("/saas/cleaner-shift", { method: "POST", organizationId, body: { action } });
}

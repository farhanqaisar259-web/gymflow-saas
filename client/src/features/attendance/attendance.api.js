import { apiDownload, apiRequest } from "../../api/client.js";

export function searchAttendanceMembers(organizationId, query) {
  return apiRequest(`/attendance/members?${new URLSearchParams(query)}`, { organizationId });
}

export function getEligibility(organizationId, memberId) {
  return apiRequest(`/attendance/members/${memberId}/eligibility`, { organizationId });
}

export function checkMemberIn(organizationId, memberId) {
  return apiRequest("/attendance/check-ins", { method: "POST", organizationId,
    body: { memberId } });
}

export function listCheckIns(organizationId, query) {
  return apiRequest(`/attendance/check-ins?${new URLSearchParams(query)}`, { organizationId });
}

export function getAttendanceReport(organizationId, query) {
  return apiRequest(`/attendance/reports?${new URLSearchParams(query)}`, { organizationId });
}

export function getAttendanceAnalytics(organizationId, query) {
  return apiRequest(`/attendance/analytics?${new URLSearchParams(query)}`, { organizationId });
}

export function downloadAttendanceReport(organizationId, query) {
  return apiDownload(`/attendance/reports/export.csv?${new URLSearchParams(query)}`, { organizationId });
}

export function listMemberAttendance(organizationId, memberId, page = 1) {
  return apiRequest(`/attendance/members/${memberId}/history?page=${page}&pageSize=5`,
    { organizationId });
}

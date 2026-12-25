import { apiRequest } from "../../api/client.js";

export function listMembers(organizationId, query) {
  const params = new URLSearchParams(query);
  return apiRequest(`/members?${params}`, { organizationId });
}

export function getMember(organizationId, memberId) {
  return apiRequest(`/members/${memberId}`, { organizationId });
}

export function createMember(organizationId, data) {
  return apiRequest("/members", { method: "POST", organizationId, body: data });
}

export function updateMember(organizationId, memberId, data) {
  return apiRequest(`/members/${memberId}`, { method: "PUT", organizationId, body: data });
}

export function changeMemberStatus(organizationId, memberId, status) {
  return apiRequest(`/members/${memberId}/status`, {
    method: "PATCH",
    organizationId,
    body: { status },
  });
}

export function archiveMember(organizationId, memberId) {
  return apiRequest(`/members/${memberId}/archive`, { method: "POST", organizationId });
}

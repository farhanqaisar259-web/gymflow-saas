import { apiRequest } from "../../api/client.js";

function base(memberId) {
  return `/members/${memberId}/subscriptions`;
}

export function listMemberSubscriptions(organizationId, memberId, page = 1, pageSize = 5) {
  return apiRequest(`${base(memberId)}?page=${page}&pageSize=${pageSize}`, { organizationId });
}

export function assignSubscription(organizationId, memberId, planId, startOn) {
  return apiRequest(base(memberId), {
    method: "POST", organizationId, body: { planId, startOn },
  });
}

export function renewSubscription(organizationId, memberId, subscriptionId, planId) {
  return apiRequest(`${base(memberId)}/${subscriptionId}/renew`, {
    method: "POST", organizationId, body: { planId },
  });
}

export function cancelSubscription(organizationId, memberId, subscriptionId) {
  return apiRequest(`${base(memberId)}/${subscriptionId}/cancel`, {
    method: "POST", organizationId,
  });
}

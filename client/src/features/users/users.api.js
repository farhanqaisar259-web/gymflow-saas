import { apiRequest } from "../../api/client.js";

export const listUsers = (organizationId, query) =>
  apiRequest(`/users?${new URLSearchParams(query)}`, { organizationId });
export const listRoles = (organizationId) => apiRequest("/users/roles", { organizationId });
export const getUser = (organizationId, membershipId) =>
  apiRequest(`/users/${membershipId}`, { organizationId });
export const createUser = (organizationId, data) =>
  apiRequest("/users", { organizationId, method: "POST", body: data });
export const updateUser = (organizationId, membershipId, data) =>
  apiRequest(`/users/${membershipId}`, { organizationId, method: "PATCH", body: data });
export const updateUserStatus = (organizationId, membershipId, status) =>
  apiRequest(`/users/${membershipId}/status`, { organizationId, method: "PATCH", body: { status } });
export const updateUserRole = (organizationId, membershipId, roleId) =>
  apiRequest(`/users/${membershipId}/role`, { organizationId, method: "PATCH", body: { roleId } });
export const resetUserPassword = (organizationId, membershipId, password) =>
  apiRequest(`/users/${membershipId}/password`, { organizationId, method: "PATCH", body: { password } });

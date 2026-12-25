import { apiRequest } from "../../api/client.js";
export const listRoles = (organizationId) => apiRequest("/roles", { organizationId });
export const createRole = (organizationId, data) => apiRequest("/roles", { organizationId, method: "POST", body: data });
export const updateRole = (organizationId, roleId, data) => apiRequest(`/roles/${roleId}`, { organizationId, method: "PATCH", body: data });
export const deleteRole = (organizationId, roleId) => apiRequest(`/roles/${roleId}`, { organizationId, method: "DELETE" });
export const getRolePermissions = (organizationId, roleId) => apiRequest(`/roles/${roleId}/permissions`, { organizationId });
export const saveRolePermissions = (organizationId, roleId, permissions) => apiRequest(`/roles/${roleId}/permissions`, { organizationId, method: "PUT", body: { permissions } });

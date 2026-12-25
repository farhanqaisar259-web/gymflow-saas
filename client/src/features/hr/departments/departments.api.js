import { apiRequest } from "../../../api/client.js";

export function listDepartments(organizationId, query) {
  return apiRequest(`/hr/departments?${new URLSearchParams(query)}`, { organizationId });
}

export function getDepartment(organizationId, departmentId) {
  return apiRequest(`/hr/departments/${departmentId}`, { organizationId });
}

export function createDepartment(organizationId, data) {
  return apiRequest("/hr/departments", { method: "POST", organizationId, body: data });
}

export function updateDepartment(organizationId, departmentId, data) {
  return apiRequest(`/hr/departments/${departmentId}`, {
    method: "PUT", organizationId, body: data,
  });
}

export function changeDepartmentStatus(organizationId, departmentId, status) {
  return apiRequest(`/hr/departments/${departmentId}/status`, {
    method: "PATCH", organizationId, body: { status },
  });
}

import { apiRequest } from "../../api/client.js";

export async function listPeople(organizationId, query = {}) {
  const searchParams = new URLSearchParams();
  if (query.page) searchParams.set("page", query.page);
  if (query.pageSize) searchParams.set("pageSize", query.pageSize);
  if (query.search) searchParams.set("search", query.search);
  if (query.status) searchParams.set("status", query.status);
  if (query.roleFilter) searchParams.set("roleFilter", query.roleFilter);

  const queryString = searchParams.toString();
  return apiRequest(`/people${queryString ? `?${queryString}` : ""}`, {
    organizationId,
  });
}

export async function getPerson(organizationId, personId) {
  return apiRequest(`/people/${personId}`, { organizationId });
}

export async function createPerson(organizationId, data) {
  return apiRequest("/people", {
    method: "POST",
    organizationId,
    body: data,
  });
}

export async function updatePerson(organizationId, personId, data) {
  return apiRequest(`/people/${personId}`, {
    method: "PUT",
    organizationId,
    body: data,
  });
}

export async function addProfileToPerson(organizationId, personId, data) {
  return apiRequest(`/people/${personId}/profiles`, {
    method: "POST",
    organizationId,
    body: data,
  });
}

export async function listEmployees(organizationId, query = {}) {
  const searchParams = new URLSearchParams();
  if (query.page) searchParams.set("page", query.page);
  if (query.pageSize) searchParams.set("pageSize", query.pageSize);
  if (query.search) searchParams.set("search", query.search);
  if (query.status) searchParams.set("status", query.status);
  if (query.departmentId) searchParams.set("departmentId", query.departmentId);

  const queryString = searchParams.toString();
  return apiRequest(`/employees${queryString ? `?${queryString}` : ""}`, {
    organizationId,
  });
}

export async function createEmployee(organizationId, data) {
  return apiRequest("/employees", {
    method: "POST",
    organizationId,
    body: data,
  });
}

export async function listRetailCustomers(organizationId, query = {}) {
  const searchParams = new URLSearchParams();
  if (query.page) searchParams.set("page", query.page);
  if (query.pageSize) searchParams.set("pageSize", query.pageSize);
  if (query.search) searchParams.set("search", query.search);
  if (query.status) searchParams.set("status", query.status);

  const queryString = searchParams.toString();
  return apiRequest(`/retail-customers${queryString ? `?${queryString}` : ""}`, {
    organizationId,
  });
}

export async function createRetailCustomer(organizationId, data) {
  return apiRequest("/retail-customers", {
    method: "POST",
    organizationId,
    body: data,
  });
}

export async function listVendors(organizationId, query = {}) {
  const searchParams = new URLSearchParams();
  if (query.page) searchParams.set("page", query.page);
  if (query.pageSize) searchParams.set("pageSize", query.pageSize);
  if (query.search) searchParams.set("search", query.search);
  if (query.vendorType) searchParams.set("vendorType", query.vendorType);
  if (query.status) searchParams.set("status", query.status);

  const queryString = searchParams.toString();
  return apiRequest(`/vendors${queryString ? `?${queryString}` : ""}`, {
    organizationId,
  });
}

export async function createVendor(organizationId, data) {
  return apiRequest("/vendors", {
    method: "POST",
    organizationId,
    body: data,
  });
}

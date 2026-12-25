import { apiRequest } from "../../api/client.js";

export function listProducts(organizationId, query) {
  const parameters = new URLSearchParams(query);
  return apiRequest(`/products?${parameters}`, { organizationId });
}

export function saveProduct(organizationId, product, id) {
  return apiRequest(id ? `/products/${id}` : "/products", {
    organizationId,
    method: id ? "PUT" : "POST",
    body: product,
  });
}

export function deleteProduct(organizationId, id) {
  return apiRequest(`/products/${id}`, { organizationId, method: "DELETE" });
}

import { apiRequest } from "../api/client.js";
export const getAppearance = (organizationId) => apiRequest("/settings/appearance", { organizationId });
export const saveAppearance = (organizationId, settings) => apiRequest("/settings/appearance", { method: "PUT", organizationId, body: settings });
export const resetAppearance = (organizationId) => apiRequest("/settings/appearance", { method: "DELETE", organizationId });

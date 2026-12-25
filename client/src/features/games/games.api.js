import { apiRequest } from "../../api/client.js";

export function submitGameResult(organizationId, result) {
  return apiRequest("/games/results", {
    method: "POST",
    organizationId,
    body: result,
  });
}

export function getGameLeaderboard(organizationId, query) {
  const search = new URLSearchParams();
  Object.entries(query).forEach(([key, value]) => {
    if (value !== "" && value !== undefined && value !== null) search.set(key, value);
  });
  return apiRequest(`/games/leaderboard?${search.toString()}`, { organizationId });
}

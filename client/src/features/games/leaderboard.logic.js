export const LEADERBOARD_DEFAULTS = Object.freeze({
  game: "reaction",
  difficulty: "normal",
  period: "overall",
  page: 1,
  pageSize: 10,
});

export function createLeaderboardQuery(filters = {}) {
  const query = { ...LEADERBOARD_DEFAULTS, ...filters };
  return {
    game: query.game,
    difficulty: query.difficulty,
    period: query.period,
    page: String(query.page),
    pageSize: String(query.pageSize),
  };
}

export function getLeaderboardViewState({ loading, error, items }) {
  if (loading) return "loading";
  if (error) return "error";
  if (!items?.length) return "empty";
  return "ready";
}

export function formatLeaderboardDuration(durationMs) {
  if (durationMs < 1000) return `${durationMs} ms`;
  const seconds = Math.floor(durationMs / 1000);
  const minutes = Math.floor(seconds / 60);
  const remainder = seconds % 60;
  return minutes ? `${minutes}m ${remainder}s` : `${seconds}s`;
}

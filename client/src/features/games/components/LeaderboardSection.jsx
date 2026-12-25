import { useCallback, useEffect, useRef, useState } from "react";
import { useAuth } from "../../../auth/AuthContext.js";
import Button from "../../../components/ui/Button.jsx";
import EmptyState from "../../../components/ui/EmptyState.jsx";
import ErrorState from "../../../components/ui/ErrorState.jsx";
import LoadingState from "../../../components/ui/LoadingState.jsx";
import { getGameLeaderboard } from "../games.api.js";
import {
  LEADERBOARD_DEFAULTS,
  createLeaderboardQuery,
  formatLeaderboardDuration,
  getLeaderboardViewState,
} from "../leaderboard.logic.js";

const GAME_OPTIONS = [
  ["reaction", "Gym Reaction"],
  ["memory", "Memory Challenge"],
  ["target-trainer", "Target Trainer"],
  ["snake", "Gym Snake"],
  ["runner", "Gym Runner"],
  ["emoji-bounce", "Emoji Bounce"],
];

function LeaderboardSection() {
  const { activeOrganizationId } = useAuth();
  const [filters, setFilters] = useState(LEADERBOARD_DEFAULTS);
  const [items, setItems] = useState([]);
  const [meta, setMeta] = useState({ page: 1, pageSize: 10, total: 0 });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const requestVersion = useRef(0);

  const load = useCallback(async () => {
    if (!activeOrganizationId) {
      setLoading(false);
      setItems([]);
      return;
    }
    const version = ++requestVersion.current;
    setLoading(true);
    setError("");
    try {
      const response = await getGameLeaderboard(
        activeOrganizationId,
        createLeaderboardQuery(filters)
      );
      if (version !== requestVersion.current) return;
      setItems(response.data);
      setMeta(response.meta);
    } catch (requestError) {
      if (version === requestVersion.current) setError(requestError.message);
    } finally {
      if (version === requestVersion.current) setLoading(false);
    }
  }, [activeOrganizationId, filters]);

  useEffect(() => {
    // The selected organization's leaderboard is always loaded from the server.
    // oxlint-disable-next-line react/set-state-in-effect
    load();
  }, [load]);

  const updateFilter = (key, value) => {
    setFilters((current) => ({ ...current, [key]: value, page: 1 }));
  };
  const totalPages = Math.max(1, Math.ceil(meta.total / meta.pageSize));
  const viewState = getLeaderboardViewState({ loading, error, items });

  return (
    <section aria-labelledby="games-leaderboard-title" className="games-leaderboard panel">
      <div className="games-leaderboard__header">
        <div>
          <span className="eyebrow">Organization leaderboard</span>
          <h2 id="games-leaderboard-title">Top players</h2>
          <p>Each player’s best completed result is ranked by score, then fastest time.</p>
        </div>
        <div className="games-leaderboard__filters">
          <label>Game
            <select value={filters.game} onChange={(event) => updateFilter("game", event.target.value)}>
              {GAME_OPTIONS.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
            </select>
          </label>
          <label>Difficulty
            <select value={filters.difficulty} onChange={(event) => updateFilter("difficulty", event.target.value)}>
              <option value="easy">Easy</option>
              <option value="normal">Normal</option>
              <option value="hard">Hard</option>
            </select>
          </label>
          <label>Period
            <select value={filters.period} onChange={(event) => updateFilter("period", event.target.value)}>
              <option value="overall">All time</option>
              <option value="today">Today</option>
              <option value="week">This week</option>
              <option value="month">This month</option>
            </select>
          </label>
        </div>
      </div>

      {viewState === "loading" && <LoadingState label="Loading leaderboard..." />}
      {viewState === "error" && <ErrorState message={error} onRetry={load} />}
      {viewState === "empty" && (
        <EmptyState
          title="No completed games yet"
          description="Finish this game and difficulty to place the first score."
        />
      )}
      {viewState === "ready" && (
        <>
          <div className="table-scroll">
            <table>
              <thead><tr><th>Rank</th><th>Player</th><th>Score</th><th>Time</th><th>Completed</th></tr></thead>
              <tbody>{items.map((item) => (
                <tr key={item.rank}>
                  <td><strong>#{item.rank}</strong></td>
                  <td>{item.player}</td>
                  <td>{item.score.toLocaleString()}</td>
                  <td>{formatLeaderboardDuration(item.durationMs)}</td>
                  <td>{new Date(item.completedAt).toLocaleDateString()}</td>
                </tr>
              ))}</tbody>
            </table>
          </div>
          <div className="games-leaderboard__pagination">
            <span>Page {meta.page} of {totalPages} · {meta.total} players</span>
            <div>
              <Button disabled={meta.page <= 1} onClick={() => setFilters((current) => ({ ...current, page: current.page - 1 }))} variant="secondary">Previous</Button>
              <Button disabled={meta.page >= totalPages} onClick={() => setFilters((current) => ({ ...current, page: current.page + 1 }))} variant="secondary">Next</Button>
            </div>
          </div>
        </>
      )}
    </section>
  );
}

export default LeaderboardSection;

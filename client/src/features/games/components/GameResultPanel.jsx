import GameStats from "./GameStats.jsx";

function GameResultPanel({ title, message, stats = [], actions }) {
  return (
    <section aria-live="polite" className="game-result panel">
      <span className="eyebrow">Results</span>
      <h2>{title}</h2>
      {message && <p>{message}</p>}
      {stats.length > 0 && <GameStats items={stats} label="Final game statistics" />}
      {actions && <div className="game-result__actions">{actions}</div>}
    </section>
  );
}

export default GameResultPanel;


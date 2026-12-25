import { COLORS, FINISH, LANES, SAFE_SQUARES, TRACK, tokenCoordinates, tokenStatus } from "./ludo.logic.js";

export default function LudoBoard({ state, legal, onToken, interactive }) {
  const tokens = state.players.flatMap((player, playerIndex) => player.tokens.map((progress, index) => ({
    playerIndex, player, progress, index, coordinates: tokenCoordinates(player.color, progress, index),
  })));
  const groups = new Map();
  for (const token of tokens) {
    const key = token.coordinates.join(":");
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(token);
  }
  return <div className="ludo-board" role="group" aria-label="Ludo board">
    <svg viewBox="0 0 450 450" className="ludo-board-art" aria-hidden="true">
      <rect width="450" height="450" rx="8" fill="var(--surface)" />
      {COLORS.map((color, i) => {
        const x = [0,270,270,0][i], y = [0,0,270,270][i];
        return <g key={color} className={`ludo-color-${color}`}>
          <rect x={x} y={y} width="180" height="180" fill="var(--ludo-color)" opacity=".15" />
          <rect x={x + 26} y={y + 26} width="128" height="128" rx="20" fill="var(--surface)" stroke="var(--ludo-color)" strokeWidth="3" />
          <text x={x + 90} y={y + 169} textAnchor="middle" fill="var(--ludo-ink)" fontSize="11" fontWeight="700">{color.toUpperCase()}</text>
        </g>;
      })}
      {TRACK.map(([row, col], i) => {
        const start = i % 13 === 0;
        const color = start ? COLORS[i / 13] : "neutral";
        return <g key={i} className={`ludo-color-${color}`}>
          <rect x={col * 30} y={row * 30} width="30" height="30" stroke="#cbd5e1" fill={start ? "var(--ludo-color)" : "#fff"} />
          {SAFE_SQUARES.includes(i) && <text x={col * 30 + 15} y={row * 30 + 21} textAnchor="middle" fontSize="20" fill={start ? "#fff" : "#64748b"}>☆</text>}
        </g>;
      })}
      {COLORS.map((color) => <g key={color} className={`ludo-color-${color}`}>
        {LANES[color].slice(0, 5).map(([row, col], i) => <rect key={i} x={col * 30} y={row * 30} width="30" height="30"
          fill="var(--ludo-color)" opacity=".4" stroke="var(--ludo-ink)" />)}
      </g>)}
      {["180,180 225,225 180,270", "180,180 270,180 225,225", "270,180 270,270 225,225", "180,270 225,225 270,270"].map((points, i) =>
        <polygon key={i} points={points} className={`ludo-color-${COLORS[i]}`} fill="var(--ludo-color)" opacity=".8" />)}
      <circle cx="225" cy="225" r="14" fill="white" /><text x="225" y="230" textAnchor="middle" fontSize="16" fill="#334155">★</text>
    </svg>
    {tokens.map((token) => {
      const group = groups.get(token.coordinates.join(":"));
      const position = group.indexOf(token);
      const columns = group.length > 4 ? 4 : 2;
      const rows = Math.ceil(group.length / columns);
      const dx = group.length === 1 ? 0 : (position % columns - (Math.min(columns, group.length) - 1) / 2) * .43;
      const dy = group.length === 1 ? 0 : (Math.floor(position / columns) - (rows - 1) / 2) * .43;
      const enabled = interactive && token.playerIndex === state.active && legal.includes(token.index);
      const [row, col] = token.coordinates;
      return <button key={`${token.player.color}-${token.index}`} type="button"
        aria-label={`${token.player.name}, ${token.player.color} token ${token.index + 1}, ${tokenStatus(token.player.color, token.progress)}`}
        disabled={!enabled} onClick={() => onToken(token.index)}
        className={`ludo-token ludo-color-${token.player.color}${enabled ? " ludo-token--legal" : ""}${token.progress === FINISH ? " ludo-token--finished" : ""}`}
        style={{ left: `${(col + .5 + dx) / 15 * 100}%`, top: `${(row + .5 + dy) / 15 * 100}%`,
          "--token-size": group.length > 1 ? "3.5%" : "5.4%" }}>
        {token.index + 1}
      </button>;
    })}
  </div>;
}

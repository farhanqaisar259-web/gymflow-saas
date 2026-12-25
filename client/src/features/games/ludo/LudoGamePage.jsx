import { useEffect, useReducer, useState } from "react";
import Button from "../../../components/ui/Button.jsx";
import ConfirmDialog from "../../../components/ui/ConfirmDialog.jsx";
import GameShell from "../components/GameShell.jsx";
import LocalGameBoundary from "../board-games/LocalGameBoundary.jsx";
import { DIFFICULTIES, turnStamp } from "../board-games/turn.js";
import { findGame } from "../gameCatalog.js";
import { createLudoState, FINISH, legalLudoTokens, ludoPreset, ludoReducer, rollFairDie, tokenStatus } from "./ludo.logic.js";
import { chooseLudoToken } from "./ludo.engine.js";
import LudoBoard from "./LudoBoard.jsx";
import "../games.css";
import "../board-games/boardGames.css";

const DIE_FACES = ["", "⚀", "⚁", "⚂", "⚃", "⚄", "⚅"];

function LudoGame() {
  const [players, setPlayers] = useState(() => ludoPreset());
  const [started, setStarted] = useState(false);
  const [state, dispatch] = useReducer(ludoReducer, undefined, () => createLudoState());
  const [confirmation, setConfirmation] = useState(null);
  const [error, setError] = useState("");
  const active = state.players[state.active];
  const legal = state.phase === "move" ? legalLudoTokens(state) : [];
  const computerTurn = started && state.winner === null && active.type === "computer";
  const interactive = started && state.winner === null && active.type === "human" && !confirmation;

  useEffect(() => {
    if (!computerTurn || confirmation || error) return undefined;
    const timer = setTimeout(() => {
      try {
        if (state.phase === "roll") dispatch({ type: "roll", value: rollFairDie(), actor: "computer", stamp: turnStamp(state) });
        else {
          const token = chooseLudoToken(state);
          if (token === null) throw new Error("No computer move available.");
          dispatch({ type: "move", token, actor: "computer", stamp: turnStamp(state) });
        }
      } catch { setError("The computer turn could not finish. Retry or restart this match."); }
    }, 600);
    return () => clearTimeout(timer);
  }, [state, computerTurn, confirmation, error]);

  function editPlayer(index, patch) { setPlayers((current) => current.map((p, i) => i === index ? { ...p, ...patch } : p)); }
  function startGame(event) {
    event.preventDefault();
    try {
      createLudoState(players); // Validate before leaving setup.
      dispatch({ type: "reset", players }); setStarted(true); setError("");
    } catch (failure) { setError(failure.message); }
  }
  function roll() {
    if (!interactive || state.phase !== "roll") return;
    try { dispatch({ type: "roll", value: rollFairDie(), actor: "human", stamp: turnStamp(state) }); }
    catch { setError("Secure dice generation is unavailable in this browser. Try a current browser on localhost or HTTPS."); }
  }
  function move(token) { if (interactive) dispatch({ type: "move", token, actor: "human", stamp: turnStamp(state) }); }
  function confirmed() {
    if (confirmation === "new") { setPlayers(state.players.map(({ tokens: _tokens, ...p }) => p)); setStarted(false); }
    else dispatch({ type: "reset" });
    setError(""); setConfirmation(null);
  }
  return <GameShell game={findGame("ludo")}>
    {!started ? <section className="panel board-setup">
      <span className="eyebrow">One board, everyone together</span><h2>Set up your Ludo table</h2>
      <p>Choose 2–4 players. Make every seat human for a game with friends.</p>
      <div className="board-buttons ludo-presets">
        <Button variant="secondary" onClick={() => setPlayers(ludoPreset(players.length, true))}>Play Against Computer</Button>
        <Button variant="secondary" onClick={() => setPlayers(ludoPreset(players.length, false))}>Local Multiplayer</Button>
      </div>
      <form onSubmit={startGame}>
        <label>Number of players<select className="control" value={players.length}
          onChange={(event) => setPlayers(ludoPreset(Number(event.target.value), players.some((p) => p.type === "computer")))}>
          {[2,3,4].map((count) => <option value={count} key={count}>{count} players</option>)}
        </select></label>
        <div className="ludo-setup-players">{players.map((player, index) => <fieldset className={`ludo-seat ludo-color-${player.color}`} key={player.color}>
          <legend>{player.color} seat</legend>
          <label>Player {index + 1} name<input className="control" maxLength={30} required value={player.name} onChange={(e) => editPlayer(index, { name: e.target.value })} /></label>
          <label>Player {index + 1} control<select className="control" value={player.type} onChange={(e) => editPlayer(index, { type: e.target.value })}>
            <option value="human">Human</option><option value="computer">Computer</option>
          </select></label>
          {player.type === "computer" && <label>Player {index + 1} difficulty<select className="control" value={player.difficulty} onChange={(e) => editPlayer(index, { difficulty: e.target.value })}>
            {DIFFICULTIES.map((option) => <option value={option.value} key={option.value}>{option.label}</option>)}
          </select></label>}
        </fieldset>)}</div>
        <p className="board-note">The first human seat moves first. Local match history lasts for this tab only; leaving or reloading ends the match. No leaderboard score is submitted.</p>
        {error && <p role="alert" className="board-error">{error}</p>}
        <Button type="submit">Start Game</Button>
      </form>
    </section> : <div className="board-game-layout">
      <section className="board-main" aria-label="Ludo match">
        <div className={`board-turn panel ludo-color-${active.color}`} aria-live="polite">
          <span className="ludo-turn-dot" /><div><span className="eyebrow">{state.winner !== null ? "Game over" : computerTurn ? "Computer is thinking…" : "Your turn"}</span>
            <strong>{state.winner !== null ? `${state.players[state.winner].name} wins!` : `${active.name} · ${active.color}`}</strong></div>
          <span className="board-mode">{state.players.length} players</span>
        </div>
        <LudoBoard state={state} legal={legal} onToken={move} interactive={interactive && state.phase === "move"} />
        <div className="panel ludo-dice-panel">
          <span key={state.revision} className="ludo-die" role="img" aria-label={state.lastRoll ? `Dice shows ${state.lastRoll}` : "Dice not rolled"}>{DIE_FACES[state.lastRoll] || "?"}</span>
          <div><strong>{state.dice ? `Rolled ${state.dice} — choose a token` : state.winner !== null ? "All four tokens home" : computerTurn ? "Computer is playing" : "Ready to roll"}</strong>
            <p>{state.sixes ? `Consecutive sixes: ${state.sixes} / 3` : "A six brings a token out and gives another roll."}</p></div>
          <Button disabled={!interactive || state.phase !== "roll"} onClick={roll}>Roll Dice</Button>
        </div>
        <p className="ludo-notice" role="status">{state.notice}</p>
        {error && <div className="panel board-engine-error" role="alert"><p>{error}</p><Button onClick={() => setError("")}>Retry turn</Button></div>}
        {state.winner !== null && <section className="panel board-result" aria-label="Ludo result"><h2>{state.players[state.winner].name} wins!</h2>
          <p>All four {state.players[state.winner].color} tokens are home.</p><Button onClick={() => dispatch({ type: "reset" })}>Play Again</Button></section>}
      </section>
      <aside className="board-sidebar">
        <section className={`panel board-controls ludo-color-${active.color}`}><h2>{active.name}'s tokens</h2>
          <div className="ludo-token-choices">{active.tokens.map((progress, index) => <button className="ludo-token-choice" type="button" key={index}
            disabled={!interactive || state.phase !== "move" || !legal.includes(index)} onClick={() => move(index)}>
            <span>{index + 1}</span><div><strong>Token {index + 1}</strong><small>{tokenStatus(active.color, progress)}</small></div>
          </button>)}</div>
          <p className="board-note">Use these large token buttons or tap a highlighted token on the board.</p>
        </section>
        <section className="panel board-controls"><h2>Table progress</h2>
          {state.players.map((player, index) => <div key={player.color} className={`ludo-player-row ludo-color-${player.color}${state.active === index ? " ludo-player-row--active" : ""}`}>
            <span className="ludo-turn-dot" /><div><strong>{player.name}</strong><small>{player.type === "computer" ? `Computer · ${player.difficulty}` : "Human"}</small></div>
            <span>{player.tokens.filter((t) => t === FINISH).length}/4 home</span>
          </div>)}
          <div className="board-buttons"><Button variant="secondary" onClick={() => setConfirmation("new")}>New Game</Button>
            <Button variant="secondary" onClick={() => setConfirmation("restart")}>Restart Game</Button></div>
        </section>
        <section className="panel board-history"><h2>Turn history</h2><ol className="ludo-history">{state.history.slice(-100).map((entry, i) => <li key={state.history.length - Math.min(100, state.history.length) + i}>{entry}</li>)}</ol>
          {!state.history.length && <p className="board-note">Your rolls and moves will appear here.</p>}
          {state.history.length > 100 && <p className="board-note">Showing the latest 100 events.</p>}
        </section>
      </aside>
    </div>}
    <details className="panel board-rules"><summary>How to play Ludo · our rules</summary>
      <p>Each player has four numbered tokens. Roll a six to move a token from its yard onto its colored starting square. Once on the track, move exactly the rolled number of squares clockwise. Choose a highlighted token whenever there are several legal moves.</p>
      <p>A six grants another turn, including when no move is possible. The third consecutive six forfeits that roll and passes the turn; the first two moves remain. Capturing and finishing do not grant extra turns. If a non-six roll has no legal move, the turn automatically passes.</p>
      <p>The eight star squares, including all four starts, are safe. Tokens of any color may share them. Elsewhere, landing on opposing tokens returns all of them to their yards. Friendly tokens may share a square; there are no blockades, and tokens may pass each other.</p>
      <p>After a lap, enter your own colored home lane. You need the exact roll to reach the center; overshooting is illegal. First to finish all four tokens wins, then play stops. Two-player games use opposite red and yellow seats.</p>
      <p>Easy prioritizes progress, captures, and finishes. Medium also considers deployment, safety, and capture risk. Hard evaluates the team's exposure and next-roll capture opportunities. Computer dice follow the same fair distribution as human dice.</p>
      <p>Rolls cannot be undone, because that would reveal future chances. Use Restart for a fresh match. Local Multiplayer turns every computer off.</p>
    </details>
    {confirmation && <ConfirmDialog title="Leave this match?" description="Your current local match and its history will be discarded."
      confirmLabel={confirmation === "new" ? "New Game" : "Restart Game"} onClose={() => setConfirmation(null)} onConfirm={confirmed} />}
  </GameShell>;
}

export default function LudoGamePage() { return <LocalGameBoundary><LudoGame /></LocalGameBoundary>; }

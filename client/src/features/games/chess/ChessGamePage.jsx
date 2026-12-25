import { useEffect, useMemo, useReducer, useRef, useState } from "react";
import Button from "../../../components/ui/Button.jsx";
import ConfirmDialog from "../../../components/ui/ConfirmDialog.jsx";
import Modal from "../../../components/ui/Modal.jsx";
import DifficultySelector from "../components/DifficultySelector.jsx";
import GameShell from "../components/GameShell.jsx";
import LocalGameBoundary from "../board-games/LocalGameBoundary.jsx";
import { DIFFICULTIES, turnStamp } from "../board-games/turn.js";
import { findGame } from "../gameCatalog.js";
import { canUndoChess, capturedChessPieces, chessPosition, chessReducer, COLOR_NAMES,
  createChessState, DEFAULT_CHESS_SETUP, isChessComputerTurn, PIECE_NAMES } from "./chess.logic.js";
import { startChessJob } from "./chess.workerClient.js";
import ChessPiece from "./ChessPiece.jsx";
import "../games.css";
import "../board-games/boardGames.css";

function ChessGame() {
  const [setup, setSetup] = useState({ ...DEFAULT_CHESS_SETUP });
  const [started, setStarted] = useState(false);
  const [state, dispatch] = useReducer(chessReducer, undefined, () => createChessState());
  const [selected, setSelected] = useState(null);
  const [promotion, setPromotion] = useState(null);
  const [flipped, setFlipped] = useState(false);
  const [focusSquare, setFocusSquare] = useState("e2");
  const [confirmation, setConfirmation] = useState(null);
  const [hintRequested, setHintRequested] = useState(false);
  const [hint, setHint] = useState(null);
  const [engineError, setEngineError] = useState("");
  const boardRef = useRef(null);
  const position = useMemo(() => chessPosition(state), [state]);
  const history = useMemo(() => position.history({ verbose: true }), [position]);
  const computerTurn = started && isChessComputerTurn(state, position);
  const thinking = !engineError && (computerTurn || hintRequested);
  const legal = useMemo(() => selected ? position.moves({ square: selected, verbose: true }) : [], [position, selected]);
  const lastMove = history.at(-1);
  const files = flipped ? "hgfedcba" : "abcdefgh";
  const ranks = flipped ? [1,2,3,4,5,6,7,8] : [8,7,6,5,4,3,2,1];
  const squares = ranks.flatMap((rank) => [...files].map((file) => `${file}${rank}`));
  const playerName = (color) => state.setup.mode === "computer" && state.setup.humanColor !== color
    ? "Computer" : state.setup[color === "w" ? "whiteName" : "blackName"];
  const turnLabel = `${COLOR_NAMES[position.turn()]} · ${playerName(position.turn())}`;
  const resultLabel = state.result ? state.result.winner
    ? `${COLOR_NAMES[state.result.winner]} wins — ${state.result.reason}` : `Draw — ${state.result.reason}` : "";

  useEffect(() => {
    if (!started || state.result || confirmation || engineError || (!computerTurn && !hintRequested)) return undefined;
    const isHint = !computerTurn;
    return startChessJob({ state, difficulty: isHint ? "hard" : state.setup.difficulty,
      onResult(move) {
        const valid = position.moves({ verbose: true }).some((m) => m.from === move.from && m.to === move.to && m.promotion === move.promotion);
        if (!valid) { setEngineError("The engine returned an invalid move. Retry or undo."); setHintRequested(false); return; }
        if (isHint) { setHint(move); setHintRequested(false); }
        else dispatch({ type: "move", move: { from: move.from, to: move.to, ...(move.promotion ? { promotion: move.promotion } : {}) },
          actor: "computer", stamp: turnStamp(state) });
      },
      onError(message) { setEngineError(message); setHintRequested(false); },
    });
  }, [started, state, position, computerTurn, confirmation, hintRequested, engineError]);

  function clearSelection() {
    setSelected(null); setPromotion(null); setHint(null); setHintRequested(false); setEngineError("");
  }
  function startGame() {
    clearSelection(); dispatch({ type: "reset", setup }); setStarted(true);
    setFlipped(setup.mode === "computer" && setup.humanColor === "b");
  }
  function doControl(action) {
    setConfirmation(null); clearSelection();
    if (action === "new") { setSetup({ ...state.setup }); setStarted(false); return; }
    if (action === "restart") { dispatch({ type: "reset" }); return; }
    dispatch({ type: action, actor: "human", stamp: turnStamp(state) });
  }
  function moveHuman(move) {
    dispatch({ type: "move", move, actor: "human", stamp: turnStamp(state) });
    clearSelection();
  }
  function selectSquare(square) {
    if (!started || state.result || computerTurn || hintRequested || confirmation || promotion) return;
    const choices = legal.filter((move) => move.to === square);
    if (choices.length) {
      if (choices.some((move) => move.promotion)) setPromotion({ from: selected, to: square });
      else moveHuman({ from: selected, to: square });
    } else {
      setSelected(position.get(square)?.color === position.turn() ? square : null);
      setHint(null);
    }
  }
  function boardKey(event, square) {
    const offsets = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -8, ArrowDown: 8 };
    if (!(event.key in offsets)) return;
    event.preventDefault();
    const next = squares[Math.max(0, Math.min(63, squares.indexOf(square) + offsets[event.key]))];
    setFocusSquare(next);
    boardRef.current?.querySelector(`[data-square="${next}"]`)?.focus();
  }

  return <GameShell game={findGame("chess")}>
    {!started ? <section className="panel board-setup">
      <div><span className="eyebrow">A classic, at your pace</span><h2>Set up your chess match</h2>
        <p>Play a friend on this device or challenge a local computer opponent.</p></div>
      <form onSubmit={(event) => { event.preventDefault(); startGame(); }}>
        <div className="board-form-grid">
          <label>Play mode<select className="control" value={setup.mode} onChange={(e) => setSetup({ ...setup, mode: e.target.value })}>
            <option value="computer">Play against computer</option><option value="local">Two players · computer off</option>
          </select></label>
          {setup.mode === "computer" && <label>Your side<select className="control" value={setup.humanColor} onChange={(e) => setSetup({ ...setup, humanColor: e.target.value })}>
            <option value="w">White · move first</option><option value="b">Black · computer moves first</option>
          </select></label>}
          <label>White player<input className="control" maxLength={30} required value={setup.whiteName} onChange={(e) => setSetup({ ...setup, whiteName: e.target.value })} /></label>
          <label>Black player<input className="control" maxLength={30} required value={setup.blackName} onChange={(e) => setSetup({ ...setup, blackName: e.target.value })} /></label>
        </div>
        {setup.mode === "computer" && <DifficultySelector options={DIFFICULTIES} value={setup.difficulty} onChange={(difficulty) => setSetup({ ...setup, difficulty })} />}
        <p className="board-note">Local match. Moves stay in this tab; leaving or reloading ends the match. No leaderboard score is submitted.</p>
        <Button type="submit">Start Game</Button>
      </form>
    </section> : <div className="board-game-layout">
      <section className="board-main" aria-label="Chess match">
        <div className="board-turn panel" aria-live="polite">
          <span className={`chess-side-dot chess-side-dot--${position.turn()}`} />
          <div><span className="eyebrow">{state.result ? "Game over" : thinking ? "Computer is thinking…" : "Your next move"}</span>
            <strong>{resultLabel || `${turnLabel} to move${position.isCheck() ? " — Check!" : ""}`}</strong></div>
          <span className="board-mode">{state.setup.mode === "local" ? "Local · 2 players" : state.setup.difficulty}</span>
        </div>
        <div className="chess-board" role="group" aria-label="Chessboard. Use arrow keys to move focus and Enter to select." ref={boardRef}>
          {squares.map((square, index) => {
            const piece = position.get(square);
            const destination = legal.some((move) => move.to === square);
            const check = piece?.type === "k" && piece.color === position.turn() && position.isCheck();
            const light = (square.charCodeAt(0) - 97 + Number(square[1])) % 2 === 0;
            return <button key={square} type="button" data-square={square} tabIndex={square === focusSquare ? 0 : -1}
              onFocus={() => setFocusSquare(square)} onKeyDown={(event) => boardKey(event, square)}
              aria-label={`${square}${piece ? ` ${COLOR_NAMES[piece.color]} ${PIECE_NAMES[piece.type]}` : " empty"}${destination ? ", legal destination" : ""}${check ? ", in check" : ""}`}
              aria-pressed={selected === square} aria-disabled={Boolean(state.result || computerTurn || hintRequested)}
              className={["chess-square", light ? "chess-square--light" : "chess-square--dark",
                selected === square && "chess-square--selected", (lastMove?.from === square || lastMove?.to === square) && "chess-square--last",
                check && "chess-square--check", (hint?.from === square || hint?.to === square) && "chess-square--hint"].filter(Boolean).join(" ")}
              onClick={() => selectSquare(square)}>
              {piece && <ChessPiece type={piece.type} color={piece.color} />}
              {destination && <span className={piece ? "chess-legal chess-legal--capture" : "chess-legal"} />}
              {index % 8 === 0 && <span className="chess-rank">{square[1]}</span>}
              {index >= 56 && <span className="chess-file">{square[0]}</span>}
            </button>;
          })}
        </div>
        {hint && <p className="board-hint" role="status">Hint: {hint.san} · {hint.from} → {hint.to}{hint.promotion ? `, promote to ${PIECE_NAMES[hint.promotion]}` : ""}. The move is yours to make.</p>}
        {engineError && <div className="board-engine-error panel" role="alert"><p>{engineError}</p>
          <Button onClick={() => { setEngineError(""); if (!computerTurn) setHintRequested(true); }}>Retry engine</Button></div>}
        {state.result && <section className="panel board-result" aria-label="Chess result"><h2>{resultLabel}</h2>
          <p>{state.result.winner ? `${playerName(state.result.winner)} takes the match.` : "The position is drawn."}</p>
          <Button onClick={() => doControl("restart")}>Play Again</Button></section>}
      </section>
      <aside className="board-sidebar">
        <section className="panel board-controls"><h2>Match controls</h2><div className="board-buttons">
          <Button variant="secondary" onClick={() => setConfirmation("new")}>New Game</Button>
          <Button variant="secondary" onClick={() => setConfirmation("restart")}>Restart Game</Button>
          <Button variant="secondary" disabled={!canUndoChess(state)} onClick={() => doControl("undo")}>Undo Move</Button>
          <Button variant="secondary" disabled={!!state.result || thinking || computerTurn || !!promotion} onClick={() => { setEngineError(""); setHintRequested(true); }}>Hint</Button>
          <Button variant="secondary" onClick={() => setFlipped(!flipped)}>Flip Board</Button>
          <Button variant="secondary" disabled={!!state.result || computerTurn} onClick={() => setConfirmation("resign")}>Resign</Button>
        </div><p className="board-note">{state.setup.mode === "computer" ? "Undo returns to your last decision. Change side or difficulty with New Game." : "Both players use this board. Undo takes back one move."}</p></section>
        <section className="panel board-captures"><h2>Captured pieces</h2>{["w", "b"].map((color) => <div key={color}>
          <span>{COLOR_NAMES[color]} captured</span><div className="chess-captured-pieces">
            {capturedChessPieces(position, color).map((type, i) => <ChessPiece key={`${i}-${type}`} type={type} color={color === "w" ? "b" : "w"} />)}
            {!capturedChessPieces(position, color).length && <small>None yet</small>}
          </div></div>)}</section>
        <section className="panel board-history"><h2>Move history <small>{history.length} plies</small></h2>
          {!history.length ? <p className="board-note">White opens the game.</p> : <ol className="chess-history">
            {Array.from({ length: Math.ceil(history.length / 2) }, (_, i) => <li key={i}>
              <span>{history[i * 2]?.san}</span><span>{history[i * 2 + 1]?.san || "—"}</span></li>)}
          </ol>}</section>
      </aside>
    </div>}
    <details className="panel board-rules"><summary>How to play Chess</summary>
      <p>Select a piece, then a marked destination. White moves first. Moves that expose your king are forbidden. A red king square means check. Checkmate wins; stalemate draws.</p>
      <p>Castling requires an unmoved king and rook, a clear path, and a king that does not start in, cross, or end in check. En passant is available only immediately after the opposing pawn advances two squares. Promotion lets you choose queen, rook, bishop, or knight.</p>
      <p>This casual ruleset ends automatically on insufficient material, threefold repetition, or fifty moves by each side without a pawn move or capture. No clocks. Undo preserves history and repetition tracking.</p>
      <p>The local computer uses bounded alpha-beta search with tactical captures, piece activity, pawn progress, and king safety. Easy searches 1 ply, Medium up to 2, Hard up to 4, within time limits. It is not Stockfish. Hints use the same engine and never move for you.</p>
    </details>
    {promotion && <Modal title="Promote your pawn" description="Choose the piece for your promotion." onClose={() => setPromotion(null)}>
      <div className="modal__body chess-promotion">{["q", "r", "b", "n"].map((type) => <Button variant="secondary" key={type}
        onClick={() => moveHuman({ ...promotion, promotion: type })}><ChessPiece color={position.turn()} type={type} />{PIECE_NAMES[type]}</Button>)}</div>
    </Modal>}
    {confirmation && <ConfirmDialog title={confirmation === "resign" ? "Resign this match?" : "Leave this position?"}
      description={confirmation === "resign" ? "Your opponent will win by resignation." : "Your current local match will be discarded."}
      confirmLabel={confirmation === "resign" ? "Resign" : confirmation === "new" ? "New Game" : "Restart Game"}
      onClose={() => setConfirmation(null)} onConfirm={() => doControl(confirmation)} />}
  </GameShell>;
}

export default function ChessGamePage() { return <LocalGameBoundary><ChessGame /></LocalGameBoundary>; }

import { Chess, DEFAULT_POSITION } from "chess.js";
import { matchesTurn } from "../board-games/turn.js";

export const PIECE_NAMES = { p: "pawn", n: "knight", b: "bishop", r: "rook", q: "queen", k: "king" };
export const COLOR_NAMES = { w: "White", b: "Black" };
export const DEFAULT_CHESS_SETUP = Object.freeze({
  mode: "computer", humanColor: "w", difficulty: "medium", whiteName: "White", blackName: "Black",
});

export function chessPosition(state) {
  const position = new Chess(state.initialFen);
  for (const move of state.moves) position.move(move);
  return position;
}

export function chessOutcome(position) {
  if (position.isCheckmate()) return { winner: position.turn() === "w" ? "b" : "w", reason: "Checkmate" };
  if (position.isStalemate()) return { winner: null, reason: "Stalemate" };
  if (position.isInsufficientMaterial()) return { winner: null, reason: "Insufficient material" };
  if (position.isThreefoldRepetition()) return { winner: null, reason: "Threefold repetition" };
  if (position.isDrawByFiftyMoves()) return { winner: null, reason: "Fifty-move rule" };
  if (position.isDraw()) return { winner: null, reason: "Draw" };
  return null;
}

export function createChessState(setup = DEFAULT_CHESS_SETUP, initialFen = DEFAULT_POSITION) {
  const settings = { ...DEFAULT_CHESS_SETUP, ...setup };
  if (!["computer", "local"].includes(settings.mode) || !["w", "b"].includes(settings.humanColor) ||
      !["easy", "medium", "hard"].includes(settings.difficulty)) throw new Error("Choose valid game settings.");
  settings.whiteName = String(settings.whiteName).trim().slice(0, 30) || "White";
  settings.blackName = String(settings.blackName).trim().slice(0, 30) || "Black";
  const position = new Chess(initialFen);
  return { sessionId: crypto.randomUUID(), revision: 0, setup: settings, initialFen,
    moves: [], result: chessOutcome(position) };
}

export function isChessComputerTurn(state, position = chessPosition(state)) {
  return !state.result && state.setup.mode === "computer" && position.turn() !== state.setup.humanColor;
}

export function canUndoChess(state) {
  if (!state.moves.length) return false;
  if (state.setup.mode === "local") return true;
  const firstColor = new Chess(state.initialFen).turn();
  return state.moves.length > (firstColor === state.setup.humanColor ? 0 : 1);
}

export function chessReducer(state, action) {
  if (action.type === "reset") return createChessState(action.setup || state.setup);
  if (!matchesTurn(state, action.stamp)) return state;
  if (action.type === "undo" && canUndoChess(state)) {
    let remaining = state.moves.length - 1;
    if (state.setup.mode === "computer") {
      const first = new Chess(state.initialFen).turn();
      while (remaining > 0 && (remaining % 2 === 0 ? first : (first === "w" ? "b" : "w")) !== state.setup.humanColor) remaining -= 1;
    }
    return { ...state, revision: state.revision + 1, moves: state.moves.slice(0, remaining), result: null };
  }
  if (state.result) return state;
  const position = chessPosition(state);
  const computerTurn = isChessComputerTurn(state, position);
  if ((action.actor === "computer") !== computerTurn) return state;
  if (action.type === "resign") return { ...state, revision: state.revision + 1,
    result: { winner: position.turn() === "w" ? "b" : "w", reason: "Resignation" } };
  if (action.type !== "move") return state;
  try {
    const move = position.move(action.move);
    if (!move) return state;
    return { ...state, revision: state.revision + 1, moves: [...state.moves, move.san], result: chessOutcome(position) };
  } catch { return state; }
}

export function capturedChessPieces(position, color) {
  return position.history({ verbose: true }).filter((move) => move.color === color && move.captured)
    .map((move) => move.captured);
}

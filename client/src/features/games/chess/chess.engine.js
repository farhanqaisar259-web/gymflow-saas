import { chessPosition } from "./chess.logic.js";

const VALUE = { p: 100, n: 320, b: 335, r: 500, q: 900, k: 0 };
export const SEARCH_LEVELS = Object.freeze({
  easy: { depth: 1, nodes: 1800, milliseconds: 350, quiescence: 0 },
  medium: { depth: 2, nodes: 10000, milliseconds: 1100, quiescence: 2 },
  hard: { depth: 4, nodes: 45000, milliseconds: 2600, quiescence: 3 },
});
const MATE = 100000;

// Evaluation includes material, activity/centralization, pawn progress, king
// shelter, and pressure around kings. It is a compact search engine, not Stockfish.
export function evaluateChess(position) {
  const board = position.board();
  const pieces = board.flat().filter(Boolean);
  const endgame = pieces.filter((p) => !["k", "p"].includes(p.type)).length <= 4;
  let score = 0;
  for (let row = 0; row < 8; row += 1) for (let col = 0; col < 8; col += 1) {
    const piece = board[row][col];
    if (!piece) continue;
    const advance = piece.color === "w" ? 6 - row : row - 1;
    const center = 7 - Math.abs(3.5 - row) - Math.abs(3.5 - col);
    let value = VALUE[piece.type];
    if (piece.type === "p") value += advance * 9 + center * 3;
    if (["n", "b"].includes(piece.type)) value += center * 12;
    if (piece.type === "r") value += Math.max(0, advance) * 3 + center * 2;
    if (piece.type === "q") value += center * 4;
    if (piece.type === "k") {
      value += endgame ? center * 14 : -center * 10;
      const front = row + (piece.color === "w" ? -1 : 1);
      for (const dc of [-1, 0, 1]) {
        const shelter = board[front]?.[col + dc];
        if (shelter?.type === "p" && shelter.color === piece.color && !endgame) value += 18;
      }
      for (const dr of [-1, 0, 1]) for (const dc of [-1, 0, 1]) {
        const r = row + dr, c = col + dc;
        if (r >= 0 && r < 8 && c >= 0 && c < 8 && (dr || dc) &&
            position.isAttacked(`${"abcdefgh"[c]}${8 - r}`, piece.color === "w" ? "b" : "w")) value -= 7;
      }
    }
    score += piece.color === "w" ? value : -value;
  }
  return position.turn() === "w" ? score : -score;
}

function ordered(moves) {
  return moves.sort((a, b) => priority(b) - priority(a));
}
function priority(move) {
  return (move.captured ? VALUE[move.captured] * 10 - VALUE[move.piece] : 0) +
    (move.promotion ? VALUE[move.promotion] : 0) + (move.san.includes("+") ? 40 : 0) +
    (move.san.includes("#") ? MATE : 0);
}

export function chooseChessMove(state, difficulty = "medium", overrides = {}) {
  const limits = { ...(SEARCH_LEVELS[difficulty] || SEARCH_LEVELS.medium), ...overrides };
  const position = chessPosition(state);
  if (state.result || position.isGameOver()) return null;
  const roots = ordered(position.moves({ verbose: true }));
  const start = performance.now();
  let nodes = 0;
  const exhausted = {};
  function budget() {
    nodes += 1;
    if (nodes > limits.nodes || performance.now() - start > limits.milliseconds) throw exhausted;
  }
  function search(depth, alpha, beta, ply, quietLeft) {
    budget();
    if (position.isCheckmate()) return -MATE + ply;
    if (position.isDraw()) return 0;
    const inCheck = position.isCheck();
    if (depth <= 0 && quietLeft <= 0) return evaluateChess(position);
    let candidates = ordered(position.moves({ verbose: true }));
    if (depth <= 0 && !inCheck) {
      const stand = evaluateChess(position);
      if (stand >= beta) return beta;
      alpha = Math.max(alpha, stand);
      candidates = candidates.filter((move) => move.captured || move.promotion);
    }
    for (const move of candidates) {
      position.move(move);
      let value;
      try { value = -search(depth - 1, -beta, -alpha, ply + 1, depth <= 0 ? quietLeft - 1 : quietLeft); }
      finally { position.undo(); }
      if (value >= beta) return beta;
      alpha = Math.max(alpha, value);
    }
    return alpha;
  }
  let best = roots[0], completedDepth = 0;
  for (let depth = 1; depth <= limits.depth; depth += 1) {
    let iterationBest = best, bestScore = -Infinity;
    try {
      for (const move of [best, ...roots.filter((item) => item.lan !== best.lan)]) {
        position.move(move);
        let score;
        try { score = -search(depth - 1, -Infinity, -bestScore, 1, limits.quiescence); }
        finally { position.undo(); }
        if (score > bestScore) { bestScore = score; iterationBest = move; }
      }
      best = iterationBest;
      completedDepth = depth;
    } catch (error) { if (error !== exhausted) throw error; break; }
    if (bestScore >= MATE - 10) break;
  }
  return { from: best.from, to: best.to, ...(best.promotion ? { promotion: best.promotion } : {}),
    san: best.san, nodes, depth: completedDepth };
}

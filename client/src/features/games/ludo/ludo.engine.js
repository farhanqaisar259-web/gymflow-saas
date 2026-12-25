import { FINISH, SAFE_SQUARES, legalLudoTokens, ludoReducer, sharedSquare } from "./ludo.logic.js";
import { turnStamp } from "../board-games/turn.js";

export function tokenRisk(state, playerIndex, progress) {
  const square = sharedSquare(state.players[playerIndex].color, progress);
  if (square === null || SAFE_SQUARES.includes(square)) return 0;
  let threats = 0;
  state.players.forEach((player, index) => {
    if (index === playerIndex) return;
    for (const token of player.tokens) {
      for (let die = 1; die <= 6; die += 1) {
        if (token < 0 || token + die > 50) continue;
        if (sharedSquare(player.color, token + die) === square) threats += 1 / 6;
      }
    }
  });
  return Math.min(1, threats);
}

export function scoreLudoMove(state, token, difficulty) {
  const current = state.players[state.active];
  const from = current.tokens[token];
  const to = from < 0 ? 0 : from + state.dice;
  const next = ludoReducer(state, { type: "move", token, actor: current.type, stamp: turnStamp(state) });
  if (next === state) return -Infinity;
  const beforeHome = state.players.reduce((n, p, i) => n + (i === state.active ? 0 : p.tokens.filter((t) => t < 0).length), 0);
  const afterHome = next.players.reduce((n, p, i) => n + (i === state.active ? 0 : p.tokens.filter((t) => t < 0).length), 0);
  const captures = afterHome - beforeHome;
  let score = (to === FINISH ? 1000 : 0) + captures * 100 + to;
  if (difficulty === "easy") return score;
  const safe = to > 50 || SAFE_SQUARES.includes(sharedSquare(current.color, to));
  score += (from < 0 ? 55 : 0) + (safe ? 45 : 0) + (to > 50 && from <= 50 ? 85 : 0);
  score -= tokenRisk(next, state.active, to) * (100 + to * 3);
  if (difficulty === "hard") {
    const beforeRisk = current.tokens.reduce((sum, p) => sum + tokenRisk(state, state.active, p) * (120 + Math.max(0, p) * 4), 0);
    const afterRisk = next.players[state.active].tokens.reduce((sum, p) => sum + tokenRisk(next, state.active, p) * (120 + Math.max(0, p) * 4), 0);
    score += beforeRisk - afterRisk + captures * 75;
    // Favor flexible deployment and squares offering captures on the next roll.
    if (from < 0) score += current.tokens.filter((p) => p < 0).length * 12;
    if (to <= 50) for (let die = 1; die <= 6; die += 1) {
      const destination = sharedSquare(current.color, to + die);
      if (destination === null || SAFE_SQUARES.includes(destination)) continue;
      next.players.forEach((p, i) => {
        if (i !== state.active && p.tokens.some((t) => sharedSquare(p.color, t) === destination)) score += 10;
      });
    }
  }
  return score;
}

export function chooseLudoToken(state, difficulty = state.players[state.active].difficulty) {
  const legal = legalLudoTokens(state);
  if (!legal.length) return null;
  return legal.reduce((best, token) => scoreLudoMove(state, token, difficulty) > scoreLudoMove(state, best, difficulty) ? token : best, legal[0]);
}

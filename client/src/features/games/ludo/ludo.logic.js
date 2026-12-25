import { matchesTurn } from "../board-games/turn.js";

export const COLORS = Object.freeze(["red", "green", "yellow", "blue"]);
export const SAFE_SQUARES = Object.freeze([0, 8, 13, 21, 26, 34, 39, 47]);
export const FINISH = 56;
export const TRACK = Object.freeze([
  [6,1],[6,2],[6,3],[6,4],[6,5],[5,6],[4,6],[3,6],[2,6],[1,6],[0,6],[0,7],[0,8],
  [1,8],[2,8],[3,8],[4,8],[5,8],[6,9],[6,10],[6,11],[6,12],[6,13],[6,14],[7,14],[8,14],
  [8,13],[8,12],[8,11],[8,10],[8,9],[9,8],[10,8],[11,8],[12,8],[13,8],[14,8],[14,7],[14,6],
  [13,6],[12,6],[11,6],[10,6],[9,6],[8,5],[8,4],[8,3],[8,2],[8,1],[8,0],[7,0],[6,0],
]);
export const LANES = Object.freeze({
  red: [[7,1],[7,2],[7,3],[7,4],[7,5],[7,6]],
  green: [[1,7],[2,7],[3,7],[4,7],[5,7],[6,7]],
  yellow: [[7,13],[7,12],[7,11],[7,10],[7,9],[7,8]],
  blue: [[13,7],[12,7],[11,7],[10,7],[9,7],[8,7]],
});
export const HOMES = Object.freeze({
  red: [[1.7,1.7],[1.7,3.3],[3.3,1.7],[3.3,3.3]],
  green: [[1.7,10.7],[1.7,12.3],[3.3,10.7],[3.3,12.3]],
  yellow: [[10.7,10.7],[10.7,12.3],[12.3,10.7],[12.3,12.3]],
  blue: [[10.7,1.7],[10.7,3.3],[12.3,1.7],[12.3,3.3]],
});

export function ludoPreset(count = 2, computer = true) {
  const chosen = count === 2 ? ["red", "yellow"] : COLORS.slice(0, count);
  return chosen.map((color, i) => ({ color, name: i === 0 ? "Player 1" : computer ? `Computer ${i}` : `Player ${i + 1}`,
    type: computer && i > 0 ? "computer" : "human", difficulty: "medium" }));
}

export function createLudoState(players = ludoPreset()) {
  if (!Array.isArray(players) || players.length < 2 || players.length > 4 ||
      new Set(players.map((p) => p.color)).size !== players.length ||
      players.some((p) => !COLORS.includes(p.color) || !["human", "computer"].includes(p.type) ||
        !["easy", "medium", "hard"].includes(p.difficulty) || !p.name?.trim() || p.name.trim().length > 30) ||
      !players.some((p) => p.type === "human")) throw new Error("Choose 2–4 players, with names and at least one human.");
  // A human always gets the first turn, including custom mixed setups.
  const active = players.findIndex((p) => p.type === "human");
  return { sessionId: crypto.randomUUID(), revision: 0,
    players: players.map((p) => ({ ...p, name: p.name.trim(), tokens: [-1, -1, -1, -1] })),
    active, phase: "roll", dice: null, lastRoll: null, sixes: 0, winner: null, history: [],
    notice: "Roll a six to bring a token onto the track." };
}

export function sharedSquare(color, progress) {
  return progress >= 0 && progress <= 50 ? (COLORS.indexOf(color) * 13 + progress) % 52 : null;
}

export function tokenCoordinates(color, progress, index) {
  if (progress === -1) return HOMES[color][index];
  if (progress > 50) return LANES[color][progress - 51];
  return TRACK[sharedSquare(color, progress)];
}

export function tokenStatus(color, progress) {
  if (progress === -1) return "In yard";
  if (progress === FINISH) return "Finished";
  if (progress > 50) return `Home lane · ${FINISH - progress} to finish`;
  return `${SAFE_SQUARES.includes(sharedSquare(color, progress)) ? "Safe square" : "On track"} · ${FINISH - progress} to finish`;
}

export function legalLudoTokens(state, roll = state.dice) {
  if (state.winner !== null || !Number.isInteger(roll) || roll < 1 || roll > 6) return [];
  return state.players[state.active].tokens.flatMap((progress, index) =>
    progress === -1 ? (roll === 6 ? [index] : []) : progress < FINISH && progress + roll <= FINISH ? [index] : []);
}

function nextPlayer(state) {
  return { ...state, active: (state.active + 1) % state.players.length, phase: "roll", dice: null, sixes: 0 };
}

// Rejection sampling avoids modulo bias. Gameplay doesn't depend on animations.
export function rollFairDie(fill = (bytes) => crypto.getRandomValues(bytes)) {
  const bytes = new Uint8Array(1);
  do { fill(bytes); } while (bytes[0] >= 252);
  return bytes[0] % 6 + 1;
}

export function ludoReducer(state, action) {
  if (action.type === "reset") return createLudoState(action.players || state.players);
  if (!matchesTurn(state, action.stamp) || state.winner !== null) return state;
  if (action.actor !== state.players[state.active].type) return state;
  const current = state.players[state.active];
  if (action.type === "roll" && state.phase === "roll") {
    const roll = action.value;
    if (!Number.isInteger(roll) || roll < 1 || roll > 6) return state;
    const sixes = roll === 6 ? state.sixes + 1 : 0;
    let next = { ...state, revision: state.revision + 1, dice: roll, lastRoll: roll, sixes,
      history: [...state.history, `${current.name} rolled ${roll}.`], phase: "move" };
    if (sixes === 3) return { ...nextPlayer(next),
      notice: `${current.name}: third six — roll forfeited. Earlier moves stay.`,
      history: [...next.history, `${current.name} forfeited the third six.`] };
    if (!legalLudoTokens(next).length) {
      next = roll === 6 ? { ...next, phase: "roll", dice: null } : nextPlayer(next);
      return { ...next, notice: `${current.name} has no legal move.${roll === 6 ? " Roll again." : " Turn passed."}` };
    }
    return { ...next, notice: `${current.name} rolled ${roll}. Choose a highlighted token.` };
  }
  if (action.type !== "move" || state.phase !== "move" || !legalLudoTokens(state).includes(action.token)) return state;
  const players = state.players.map((p) => ({ ...p, tokens: [...p.tokens] }));
  const moving = players[state.active];
  const from = moving.tokens[action.token];
  const destination = from === -1 ? 0 : from + state.dice;
  moving.tokens[action.token] = destination;
  const square = sharedSquare(moving.color, destination);
  let captures = 0;
  if (square !== null && !SAFE_SQUARES.includes(square)) {
    players.forEach((p, i) => {
      if (i === state.active) return;
      p.tokens = p.tokens.map((progress) => {
        if (sharedSquare(p.color, progress) !== square) return progress;
        captures += 1;
        return -1;
      });
    });
  }
  const winner = moving.tokens.every((token) => token === FINISH) ? state.active : null;
  const text = `${moving.name}: token ${action.token + 1} ${from === -1 ? "entered the track" : destination === FINISH ? "finished" : `moved ${state.dice} squares`}${captures ? `; captured ${captures}` : ""}.`;
  let next = { ...state, players, revision: state.revision + 1, winner,
    dice: null, phase: winner === null ? "roll" : "over", history: [...state.history, text], notice: text };
  if (winner === null && state.dice !== 6) next = nextPlayer(next);
  return next;
}

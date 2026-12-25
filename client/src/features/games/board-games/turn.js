// Every input is tied to both a match and a position. Old clicks and async replies
// cannot apply to a restarted game or a more recent turn.
export function turnStamp(state) {
  return { sessionId: state.sessionId, revision: state.revision };
}

export function matchesTurn(state, stamp) {
  return Boolean(stamp && stamp.sessionId === state.sessionId && stamp.revision === state.revision);
}

export const DIFFICULTIES = Object.freeze([
  { value: "easy", label: "Easy" },
  { value: "medium", label: "Medium" },
  { value: "hard", label: "Hard" },
]);

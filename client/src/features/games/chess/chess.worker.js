import { chooseChessMove } from "./chess.engine.js";

self.onmessage = ({ data }) => {
  try { self.postMessage({ move: chooseChessMove(data.state, data.difficulty) }); }
  catch { self.postMessage({ error: "The chess engine could not finish. Retry or start a new game." }); }
};

import test from "node:test";
import assert from "node:assert/strict";
import { createChessState, chessPosition, chessReducer, canUndoChess, capturedChessPieces } from "../src/features/games/chess/chess.logic.js";
import { chooseChessMove, SEARCH_LEVELS } from "../src/features/games/chess/chess.engine.js";
import { startChessJob } from "../src/features/games/chess/chess.workerClient.js";
import { turnStamp } from "../src/features/games/board-games/turn.js";

const local = (fen) => createChessState({ mode: "local" }, fen);
const move = (state, san, actor = "human") => chessReducer(state, { type: "move", move: san, actor, stamp: turnStamp(state) });
const line = (state, moves) => moves.reduce((s, m) => move(s, m), state);
const undo = (state) => chessReducer(state, { type: "undo", stamp: turnStamp(state) });

test("chess starts with 32 pieces and 20 legal moves; invalid and duplicate inputs cannot mutate it", () => {
  const state = local(), position = chessPosition(state);
  assert.equal(position.board().flat().filter(Boolean).length, 32);
  assert.equal(position.moves().length, 20);
  assert.equal(position.get("d1").type, "q");
  assert.equal(move(state, { from: "e2", to: "e5" }), state);
  assert.equal(move(state, "e4", "computer"), state);
  const action = { type: "move", move: "e4", actor: "human", stamp: turnStamp(state) };
  const next = chessReducer(state, action);
  assert.equal(chessPosition(next).turn(), "b");
  assert.equal(chessReducer(next, action), next);
  assert.deepEqual(state.moves, []);
});

test("chess captures, alternating local turns, and SAN history stay consistent", () => {
  const state = line(local(), ["e4", "d5", "exd5"]), position = chessPosition(state);
  assert.deepEqual(state.moves, ["e4", "d5", "exd5"]);
  assert.deepEqual(capturedChessPieces(position, "w"), ["p"]);
  assert.equal(position.get("d5").color, "w");
  assert.equal(position.turn(), "b");
});

test("pinned pieces and kings cannot expose themselves to check", () => {
  const state = local("4r1k1/8/8/8/8/8/4R3/4K3 w - - 0 1");
  assert.equal(move(state, { from: "e2", to: "d2" }), state);
  const checked = local("4r1k1/8/8/8/8/8/8/4K3 w - - 0 1");
  assert.equal(chessPosition(checked).isCheck(), true);
  assert.equal(move(checked, { from: "e1", to: "e2" }), checked);
});

test("checkmate declares the correct winner and prevents further moves; stalemate draws", () => {
  const mate = line(local(), ["f3", "e5", "g4", "Qh4#"]);
  assert.deepEqual(mate.result, { winner: "b", reason: "Checkmate" });
  assert.equal(move(mate, "a3"), mate);
  const stale = local("7k/5Q2/6K1/8/8/8/8/8 b - - 0 1");
  assert.deepEqual(stale.result, { winner: null, reason: "Stalemate" });
});

test("castling both ways moves the rook and forbids crossing attacked squares", () => {
  const fen = "r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1";
  const short = chessPosition(move(local(fen), "O-O"));
  assert.equal(short.get("g1").type, "k"); assert.equal(short.get("f1").type, "r");
  const long = chessPosition(move(local(fen), "O-O-O"));
  assert.equal(long.get("c1").type, "k"); assert.equal(long.get("d1").type, "r");
  const attacked = local("4kr2/8/8/8/8/8/8/R3K2R w KQ - 0 1");
  assert.equal(move(attacked, "O-O"), attacked);
  assert.notEqual(move(attacked, "O-O-O"), attacked);
});

test("en passant removes the passed pawn and expires after one opposing reply", () => {
  const eligible = line(local(), ["e4", "a6", "e5", "d5"]);
  const captured = chessPosition(move(eligible, "exd6"));
  assert.equal(captured.get("d5"), undefined); assert.equal(captured.get("d6").type, "p");
  const expired = line(eligible, ["Nf3", "a5"]);
  assert.equal(move(expired, { from: "e5", to: "d6" }), expired);
});

test("promotion requires a valid choice and supports all four pieces", () => {
  const state = local("7k/P7/8/8/8/8/8/7K w - - 0 1");
  assert.equal(move(state, { from: "a7", to: "a8" }), state);
  for (const promotion of ["q", "r", "b", "n"]) {
    const next = move(state, { from: "a7", to: "a8", promotion });
    assert.equal(chessPosition(next).get("a8").type, promotion);
  }
});

test("insufficient material, fifty moves, and repeated positions are drawn", () => {
  assert.equal(local("7k/8/8/8/8/8/8/7K w - - 0 1").result.reason, "Insufficient material");
  assert.equal(local("7k/8/8/8/8/8/R7/7K w - - 100 76").result.reason, "Fifty-move rule");
  const repeat = line(local(), ["Nf3", "Nf6", "Ng1", "Ng8", "Nf3", "Nf6", "Ng1", "Ng8"]);
  assert.equal(repeat.result.reason, "Threefold repetition");
  assert.equal(undo(repeat).result, null);
});

test("undo restores one local ply or the last human decision including a computer reply", () => {
  assert.deepEqual(undo(line(local(), ["e4", "e5"])).moves, ["e4"]);
  const pending = move(createChessState(), "e4");
  assert.deepEqual(undo(pending).moves, []);
  assert.deepEqual(undo(move(pending, "e5", "computer")).moves, []);
  const black = move(createChessState({ humanColor: "b" }), "e4", "computer");
  assert.equal(canUndoChess(black), false);
  const replied = move(move(black, "e5"), "Nf3", "computer");
  assert.deepEqual(undo(replied).moves, ["e4"]);
  assert.equal(chessPosition(undo(replied)).turn(), "b");
});

test("computer mode enforces sides, resignation, and rejects work from a restarted match", () => {
  const state = createChessState({ humanColor: "b" });
  assert.equal(move(state, "e4"), state);
  assert.notEqual(move(state, "e4", "computer"), state);
  const reset = chessReducer(state, { type: "reset" });
  assert.equal(chessReducer(reset, { type: "move", move: "e4", actor: "computer", stamp: turnStamp(state) }), reset);
  const resigned = chessReducer(local(), { type: "resign", actor: "human", stamp: turnStamp(state) });
  assert.equal(resigned.result, null); // wrong session cannot resign this match
  const active = local();
  assert.equal(chessReducer(active, { type: "resign", actor: "human", stamp: turnStamp(active) }).result.winner, "b");
});

for (const difficulty of ["easy", "medium", "hard"]) {
  test(`chess ${difficulty} computer returns legal moves and recognizes mate; hints do not mutate`, () => {
    const state = local(), before = structuredClone(state);
    const chosen = chooseChessMove(state, difficulty);
    assert.ok(chessPosition(state).move(chosen));
    assert.deepEqual(state, before);
    const tactical = local("6k1/5ppp/8/8/8/8/5PPP/3Q2K1 w - - 0 1");
    const mate = chooseChessMove(tactical, difficulty);
    assert.equal(move(tactical, mate).result?.reason, "Checkmate");
  });
}

test("chess difficulty changes search depth, node budget, and tactical extension", () => {
  assert.ok(SEARCH_LEVELS.easy.depth < SEARCH_LEVELS.medium.depth);
  assert.ok(SEARCH_LEVELS.medium.depth < SEARCH_LEVELS.hard.depth);
  assert.ok(SEARCH_LEVELS.medium.nodes < SEARCH_LEVELS.hard.nodes);
  assert.ok(SEARCH_LEVELS.hard.quiescence > SEARCH_LEVELS.easy.quiescence);
});

test("cancelling a chess worker suppresses queued replies and handles initialization failure", () => {
  const fake = { terminateCount: 0, postMessage() {}, terminate() { this.terminateCount += 1; } };
  let results = 0, errors = 0;
  const cancel = startChessJob({ state: local(), difficulty: "easy", createWorker: () => fake,
    onResult: () => results++, onError: () => errors++ });
  cancel(); fake.onmessage({ data: { move: { from: "e2", to: "e4" } } }); fake.onerror();
  assert.equal(results, 0); assert.equal(errors, 0); assert.equal(fake.terminateCount, 1);
  startChessJob({ state: local(), createWorker: () => { throw new Error("Unavailable"); }, onError: () => errors++ });
  assert.equal(errors, 1);
});

test("chess worker timeout releases the worker and exposes a recoverable error", async () => {
  let terminated = false;
  await new Promise((resolve) => startChessJob({ state: local(), timeoutMs: 1,
    createWorker: () => ({ postMessage() {}, terminate() { terminated = true; } }),
    onError: (message) => { assert.match(message, /Retry/); resolve(); }, onResult: () => assert.fail() }));
  assert.equal(terminated, true);
});

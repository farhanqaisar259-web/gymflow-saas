import test from "node:test";
import assert from "node:assert/strict";
import { createLudoState, ludoPreset, ludoReducer, legalLudoTokens, sharedSquare, TRACK, LANES,
  rollFairDie, tokenCoordinates, FINISH } from "../src/features/games/ludo/ludo.logic.js";
import { chooseLudoToken, scoreLudoMove, tokenRisk } from "../src/features/games/ludo/ludo.engine.js";
import { turnStamp } from "../src/features/games/board-games/turn.js";

const local = (count = 2) => createLudoState(ludoPreset(count, false));
const roll = (s, value, actor = s.players[s.active].type) => ludoReducer(s, { type: "roll", value, actor, stamp: turnStamp(s) });
const move = (s, token, actor = s.players[s.active].type) => ludoReducer(s, { type: "move", token, actor, stamp: turnStamp(s) });

test("Ludo has a unique 52-square track, correct starts, lanes, and four yard tokens", () => {
  assert.equal(TRACK.length, 52); assert.equal(new Set(TRACK.map((x) => x.join(","))).size, 52);
  for (const count of [2,3,4]) {
    const s = local(count);
    assert.equal(s.players.length, count);
    assert.ok(s.players.every((p) => p.tokens.length === 4 && p.tokens.every((t) => t === -1)));
  }
  for (const [index, color] of ["red", "green", "yellow", "blue"].entries()) {
    assert.equal(sharedSquare(color, 0), index * 13);
    assert.deepEqual(tokenCoordinates(color, 51, 0), LANES[color][0]);
    assert.deepEqual(tokenCoordinates(color, 56, 0), LANES[color][5]);
  }
  assert.equal(sharedSquare("red", 51), null);
  assert.equal(sharedSquare("red", -1), null);
});

test("setup validates 2–4 named players and begins with a human even after custom ordering", () => {
  assert.throws(() => createLudoState(ludoPreset(2).map((p) => ({ ...p, type: "computer" }))));
  assert.throws(() => createLudoState([{ name: "One" }]));
  assert.throws(() => createLudoState(ludoPreset().map((p) => ({ ...p, name: " " }))));
  const players = ludoPreset(); players[0].type = "computer"; players[1].type = "human";
  assert.equal(createLudoState(players).active, 1);
});

test("only six enters a token, all legal choices are exposed, and extra turns are consistent", () => {
  const s = local();
  assert.equal(roll(s, 1).active, 1);
  const six = roll(s, 6);
  assert.deepEqual(legalLudoTokens(six), [0,1,2,3]);
  const entered = move(six, 2);
  assert.deepEqual(entered.players[0].tokens, [-1,-1,0,-1]);
  assert.equal(entered.active, 0); assert.equal(entered.phase, "roll");
  const advanced = move(roll(entered, 3), 2);
  assert.equal(advanced.players[0].tokens[2], 3); assert.equal(advanced.active, 1);
  assert.equal(advanced.sixes, 0);
});

test("no legal moves pass for 2, 3, and 4 players without freezing", () => {
  for (const count of [2,3,4]) {
    let s = local(count);
    for (let i = 1; i <= count; i++) { s = roll(s, 2); assert.equal(s.active, i % count); assert.equal(s.phase, "roll"); }
  }
  const s = local(); s.players[0].tokens = [55,55,55,55];
  assert.equal(roll(s, 6).active, 0); assert.equal(roll(s, 6).phase, "roll");
});

test("third consecutive six forfeits only that roll and preserves earlier moves", () => {
  let s = local(); s = move(roll(s, 6), 0); s = move(roll(s, 6), 0);
  assert.equal(s.players[0].tokens[0], 6);
  const third = roll(s, 6);
  assert.equal(third.active, 1); assert.equal(third.players[0].tokens[0], 6);
  assert.equal(third.sixes, 0); assert.match(third.notice, /third six/);
});

test("capture returns every opponent on an unsafe square; stars protect mixed stacks", () => {
  const s = local(); s.players[0].tokens[0] = 3; s.players[1].tokens = [31,31,-1,-1];
  const captured = move(roll(s, 2), 0);
  assert.deepEqual(captured.players[1].tokens, [-1,-1,-1,-1]);
  assert.equal(captured.active, 1); // no capture bonus
  const safe = local(); safe.players[0].tokens[0] = 6; safe.players[1].tokens[0] = 34;
  const protectedState = move(roll(safe, 2), 0);
  assert.equal(protectedState.players[1].tokens[0], 34);
  assert.equal(protectedState.players[0].tokens[0], 8);
});

test("home-lane entry follows each color; exact finish and overshoot rules hold", () => {
  for (const active of [0,1,2,3]) {
    const s = local(4); s.active = active; s.players[active].tokens[0] = 50;
    assert.equal(move(roll(s, 1), 0).players[active].tokens[0], 51);
    s.players[active].tokens[0] = 55;
    assert.equal(move(roll(s, 1), 0).players[active].tokens[0], 56);
    const overshoot = roll(s, 2); assert.equal(overshoot.phase, "roll"); assert.equal(overshoot.active, (active + 1) % 4);
  }
});

test("all four tokens home wins and all later rolls/moves are rejected", () => {
  const s = local(); s.players[0].tokens = [56,56,56,55];
  const win = move(roll(s, 1), 3);
  assert.equal(win.winner, 0); assert.equal(win.phase, "over");
  assert.equal(roll(win, 6), win); assert.equal(move(win, 0), win);
});

test("rolls awaiting a move, illegal tokens, rapid duplicate events, and stale restarts are rejected", () => {
  const initial = local(), action = { type: "roll", value: 6, actor: "human", stamp: turnStamp(initial) };
  const six = ludoReducer(initial, action);
  assert.equal(ludoReducer(six, action), six); assert.equal(roll(six, 6), six);
  assert.equal(move(six, 5), six);
  const actionMove = { type: "move", token: 0, actor: "human", stamp: turnStamp(six) };
  const entered = ludoReducer(six, actionMove);
  assert.equal(ludoReducer(entered, actionMove), entered);
  const restarted = ludoReducer(initial, { type: "reset" });
  assert.equal(ludoReducer(restarted, action), restarted);
  assert.equal(roll(initial, 0), initial); assert.equal(roll(initial, 7), initial);
});

test("human-only tables reject every computer input; mixed tables enforce active controller", () => {
  const friends = local(4);
  assert.equal(roll(friends, 6, "computer"), friends);
  const rolled = roll(friends, 6);
  assert.equal(move(rolled, 0, "computer"), rolled);
});

test("multiple computers progress automatically through legal decisions in simulated complete matches", () => {
  for (const count of [2,3,4]) {
    let s = createLudoState(ludoPreset(count));
    let seed = 117, decisions = 0;
    const seen = new Set();
    while (s.winner === null && decisions < 8000) {
      seen.add(s.active);
      const actor = s.players[s.active].type;
      if (stateWrongActor(s)) assert.equal(roll(s, 6, actor === "human" ? "computer" : "human"), s);
      if (s.phase === "roll") { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; s = roll(s, Math.floor(seed / 4294967296 * 6) + 1); }
      else { const token = chooseLudoToken(s); assert.ok(legalLudoTokens(s).includes(token)); s = move(s, token); }
      assert.ok(s.players.every((p) => p.tokens.every((t) => t >= -1 && t <= FINISH)));
      decisions++;
    }
    assert.notEqual(s.winner, null, `${count}-player match should finish`);
    assert.equal(seen.size, count);
  }
});
function stateWrongActor(state) { return state.phase === "roll"; }

test("fair die uses rejection sampling rather than biased modulo mapping", () => {
  let index = 0; const values = [255,252,0,1,2,3,4,5];
  const fill = (bytes) => { bytes[0] = values[index++]; };
  assert.deepEqual(Array.from({ length: 6 }, () => rollFairDie(fill)), [1,2,3,4,5,6]);
  const counts = [0,0,0,0,0,0];
  for (let value = 0; value < 252; value++) counts[rollFairDie((b) => { b[0] = value; }) - 1]++;
  assert.deepEqual(counts, [42,42,42,42,42,42]);
});

test("Ludo strategy scores finishes, capture risks, safety, and different difficulty policies", () => {
  const s = local(); s.players[0].tokens = [54,6,-1,-1]; s.players[1].tokens = [30,-1,-1,-1];
  const rolled = roll(s, 2);
  for (const level of ["easy", "medium", "hard"]) assert.equal(chooseLudoToken(rolled, level), 0);
  assert.ok(scoreLudoMove(rolled, 1, "medium") > scoreLudoMove(rolled, 1, "easy"));
  assert.equal(tokenRisk(s, 0, 8), 0);
  const exposed = local(); exposed.players[0].tokens[0] = 6; exposed.players[1].tokens[0] = 30;
  assert.ok(tokenRisk(exposed, 0, 6) > 0);
});

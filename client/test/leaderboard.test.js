import test from "node:test";
import assert from "node:assert/strict";
import {
  createLeaderboardQuery,
  formatLeaderboardDuration,
  getLeaderboardViewState,
} from "../src/features/games/leaderboard.logic.js";

test("leaderboard filters create bounded, explicit server query values", () => {
  assert.deepEqual(createLeaderboardQuery({
    game: "snake", difficulty: "hard", period: "month", page: 3,
  }), {
    game: "snake", difficulty: "hard", period: "month", page: "3", pageSize: "10",
  });
});

test("leaderboard view distinguishes loading, error, empty, and ready states", () => {
  assert.equal(getLeaderboardViewState({ loading: true, error: "", items: [] }), "loading");
  assert.equal(getLeaderboardViewState({ loading: false, error: "Network", items: [] }), "error");
  assert.equal(getLeaderboardViewState({ loading: false, error: "", items: [] }), "empty");
  assert.equal(getLeaderboardViewState({ loading: false, error: "", items: [{ rank: 1 }] }), "ready");
});

test("leaderboard duration uses compact millisecond, second, and minute labels", () => {
  assert.equal(formatLeaderboardDuration(420), "420 ms");
  assert.equal(formatLeaderboardDuration(9000), "9s");
  assert.equal(formatLeaderboardDuration(125000), "2m 5s");
});

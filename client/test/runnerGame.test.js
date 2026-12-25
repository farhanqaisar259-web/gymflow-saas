import test from "node:test";
import assert from "node:assert/strict";
import {
  MAX_FRAME_DELTA_MS,
  RUNNER_STATES,
  RUNNER_WORLD,
  advanceRunnerState,
  calculateRunnerScore,
  createInitialRunnerState,
  createRunnerObstacle,
  finishRunnerGame,
  getRunnerDifficulty,
  getRunnerPlayerBounds,
  hasRunnerCollision,
  jumpRunner,
  nextRunnerSpawnGap,
  pauseRunnerGame,
  resumeRunnerGame,
  setRunnerDuck,
  startRunnerGame,
} from "../src/features/games/runner/runner.logic.js";

function runningState(overrides = {}) {
  return { ...startRunnerGame("normal", () => 0.5), ...overrides };
}

test("runner difficulties differ in speed, acceleration, gaps, and forgiveness", () => {
  const easy = getRunnerDifficulty("easy");
  const normal = getRunnerDifficulty("normal");
  const hard = getRunnerDifficulty("hard");
  assert.ok(easy.initialSpeed < normal.initialSpeed && normal.initialSpeed < hard.initialSpeed);
  assert.ok(easy.acceleration < normal.acceleration && normal.acceleration < hard.acceleration);
  assert.ok(easy.minSpawnGap > normal.minSpawnGap && normal.minSpawnGap > hard.minSpawnGap);
  assert.ok(easy.collisionPadding > normal.collisionPadding && normal.collisionPadding > hard.collisionPadding);
});

test("initial, start, pause, resume, finish, and restart states are complete", () => {
  const initial = createInitialRunnerState("hard");
  assert.equal(initial.status, RUNNER_STATES.IDLE);
  assert.deepEqual(initial.obstacles, []);
  const started = startRunnerGame("hard", () => 0);
  assert.equal(started.status, RUNNER_STATES.RUNNING);
  const paused = pauseRunnerGame(started);
  assert.equal(paused.status, RUNNER_STATES.PAUSED);
  assert.equal(advanceRunnerState(paused, 50), paused);
  assert.equal(resumeRunnerGame(paused).status, RUNNER_STATES.RUNNING);
  assert.equal(finishRunnerGame(started).status, RUNNER_STATES.FINISHED);
  const restarted = startRunnerGame("hard", () => 1);
  assert.equal(restarted.score, 0);
  assert.equal(restarted.distance, 0);
  assert.deepEqual(restarted.obstacles, []);
});

test("jump applies impulse, gravity changes velocity, and landing clamps to ground", () => {
  const jumped = jumpRunner(runningState());
  assert.ok(jumped.player.velocityY > 0);
  const airborne = advanceRunnerState(jumped, 50, () => 0.5);
  assert.ok(airborne.player.y > 0);
  assert.ok(airborne.player.velocityY < jumped.player.velocityY);
  let landed = airborne;
  for (let step = 0; step < 100 && landed.player.y > 0; step += 1) {
    landed = advanceRunnerState(landed, 50, () => 0.5);
  }
  assert.equal(landed.player.y, 0);
  assert.equal(landed.player.velocityY, 0);
});

test("jump and duck rules require a running grounded player", () => {
  const initial = createInitialRunnerState();
  assert.equal(jumpRunner(initial), initial);
  const ducked = setRunnerDuck(runningState(), true);
  assert.equal(ducked.player.ducking, true);
  assert.equal(setRunnerDuck(ducked, false).player.ducking, false);
  const airborne = jumpRunner(runningState());
  assert.equal(setRunnerDuck(airborne, true), airborne);
  assert.equal(jumpRunner(airborne), airborne);
});

test("collision detection handles clear paths and ground obstacles", () => {
  const state = runningState();
  const clear = createRunnerObstacle(() => 0, 1, 400);
  const ground = createRunnerObstacle(() => 0, 2, RUNNER_WORLD.playerX + 5);
  assert.equal(hasRunnerCollision(state, clear), false);
  assert.equal(hasRunnerCollision(state, ground), true);
  const jumped = { ...state, player: { y: 55, velocityY: 0, ducking: false } };
  assert.equal(hasRunnerCollision(jumped, ground), false);
});

test("hanging obstacles require ducking and boundary contact is not overlap", () => {
  const hanging = createRunnerObstacle(() => 0.99, 1, RUNNER_WORLD.playerX + 4);
  const standing = runningState();
  const ducked = setRunnerDuck(standing, true);
  assert.equal(hanging.type, "hanging");
  assert.equal(hasRunnerCollision(standing, hanging), true);
  assert.equal(hasRunnerCollision(ducked, hanging), false);
  assert.equal(hasRunnerCollision({
    ...standing, player: { y: 100, velocityY: 0, ducking: false },
  }, hanging), true);
  const touching = { ...hanging, x: getRunnerPlayerBounds(standing).right - 3 };
  assert.equal(hasRunnerCollision(standing, touching), false);
});

test("obstacle creation and spawn gaps are deterministic and safely separated", () => {
  assert.equal(createRunnerObstacle(() => 0, 1).type, "ground");
  assert.equal(createRunnerObstacle(() => 0.5, 2).type, "wide");
  assert.equal(createRunnerObstacle(() => 0.99, 3).type, "hanging");
  const easyGap = nextRunnerSpawnGap("easy", () => 0);
  const hardGap = nextRunnerSpawnGap("hard", () => 0.99);
  assert.equal(easyGap, getRunnerDifficulty("easy").minSpawnGap);
  assert.ok(hardGap <= getRunnerDifficulty("hard").maxSpawnGap);
  const hard = getRunnerDifficulty("hard");
  const fullJumpSeconds = (2 * hard.jumpVelocity) / hard.gravity;
  assert.ok(hard.minSpawnGap / hard.maxSpeed > fullJumpSeconds);
});

test("advancement spawns, moves, passes, and removes obstacles", () => {
  let state = runningState({ spawnDistanceRemaining: 1 });
  state = advanceRunnerState(state, 50, () => 0);
  assert.equal(state.obstacles.length, 1);
  const spawnedX = state.obstacles[0].x;
  state = advanceRunnerState(state, 50, () => 0.5);
  assert.ok(state.obstacles[0].x < spawnedX);

  const passedObstacle = { ...createRunnerObstacle(() => 0, 10, 20), passed: false };
  state = advanceRunnerState(runningState({ obstacles: [passedObstacle] }), 50, () => 0.5);
  assert.equal(state.obstaclesPassed, 1);
  const gone = { ...passedObstacle, x: -100 };
  state = advanceRunnerState(runningState({ obstacles: [gone] }), 50, () => 0.5);
  assert.deepEqual(state.obstacles, []);
});

test("speed, distance, and deterministic integer score progress safely", () => {
  const state = runningState();
  const advanced = advanceRunnerState(state, 50, () => 0.5);
  assert.ok(advanced.speed > state.speed);
  assert.ok(advanced.distance > 0);
  assert.ok(Number.isInteger(advanced.score));
  assert.ok(advanced.score >= 0);
  assert.equal(calculateRunnerScore(Number.NaN, -5), 0);
  assert.equal(calculateRunnerScore(Number.MAX_VALUE, Number.MAX_VALUE), 10000000);
});

test("invalid and huge frame deltas are ignored or clamped", () => {
  const state = runningState();
  assert.equal(advanceRunnerState(state, 0), state);
  assert.equal(advanceRunnerState(state, -10), state);
  assert.equal(advanceRunnerState(state, Number.NaN), state);
  const huge = advanceRunnerState(state, 100000, () => 0.5);
  assert.equal(huge.elapsedMs, MAX_FRAME_DELTA_MS);
});

test("a geometric collision finishes the run and empty obstacle lists stay safe", () => {
  const clear = advanceRunnerState(runningState({ obstacles: [] }), 16, () => 0.5);
  assert.equal(clear.status, RUNNER_STATES.RUNNING);
  const obstacle = createRunnerObstacle(() => 0, 1, RUNNER_WORLD.playerX + 8);
  const collided = advanceRunnerState(runningState({ obstacles: [obstacle] }), 16, () => 0.5);
  assert.equal(collided.status, RUNNER_STATES.FINISHED);
  assert.equal(collided.gameOverReason, "Obstacle collision");
});

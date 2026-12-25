import test from "node:test";
import assert from "node:assert/strict";
import {
  EMOJI_BOUNCE_MAX_FRAME_DELTA_MS,
  EMOJI_BOUNCE_STATES,
  EMOJI_BOUNCE_WORLD,
  advanceEmojiBounceState,
  calculateEmojiBounceScore,
  createInitialEmojiBounceState,
  createNextEmojiBouncePlatform,
  findEmojiBounceLanding,
  generateEmojiBouncePlatforms,
  getEmojiBounceDifficulty,
  getEmojiBounceProgression,
  pauseEmojiBounceGame,
  resumeEmojiBounceGame,
  setEmojiBounceDirection,
  startEmojiBounceGame,
} from "../src/features/games/emoji-bounce/emojiBounce.logic.js";

function sequenceRandom(values) {
  let index = 0;
  return () => values[index++ % values.length];
}

function runningState(overrides = {}) {
  return { ...startEmojiBounceGame("normal", () => 0.5), ...overrides };
}

function platform(overrides = {}) {
  return {
    id: 20, x: 400, y: 100, width: 200, type: "normal",
    direction: 0, speed: 0, minX: 0, maxX: 800, ...overrides,
  };
}

test("Emoji Bounce difficulties meaningfully change movement, platforms, progression, and recovery", () => {
  const easy = getEmojiBounceDifficulty("easy");
  const normal = getEmojiBounceDifficulty("normal");
  const hard = getEmojiBounceDifficulty("hard");
  assert.ok(easy.platformWidth > normal.platformWidth && normal.platformWidth > hard.platformWidth);
  assert.ok(easy.maxHorizontalGap < normal.maxHorizontalGap && normal.maxHorizontalGap < hard.maxHorizontalGap);
  assert.ok(easy.movingSpeed < normal.movingSpeed && normal.movingSpeed < hard.movingSpeed);
  assert.ok(easy.recoveryMargin > normal.recoveryMargin && normal.recoveryMargin > hard.recoveryMargin);
  assert.ok(easy.progressionHeight > normal.progressionHeight && normal.progressionHeight > hard.progressionHeight);
});

test("idle, start, pause, resume, finish, and restart use explicit resettable states", () => {
  const initial = createInitialEmojiBounceState("hard");
  assert.equal(initial.status, EMOJI_BOUNCE_STATES.IDLE);
  assert.equal(initial.score, 0);
  const started = startEmojiBounceGame("hard", () => 0.5);
  assert.equal(started.status, EMOJI_BOUNCE_STATES.RUNNING);
  assert.ok(started.player.velocityY > 0);
  const paused = pauseEmojiBounceGame(started);
  assert.equal(paused.status, EMOJI_BOUNCE_STATES.PAUSED);
  assert.equal(advanceEmojiBounceState(paused, 50), paused);
  assert.equal(resumeEmojiBounceGame(paused).status, EMOJI_BOUNCE_STATES.RUNNING);
  const restarted = startEmojiBounceGame("hard", () => 0.5);
  assert.equal(restarted.height, 0);
  assert.equal(restarted.platformsLanded, 0);
  assert.equal(restarted.cameraY, 0);
});

test("gravity, horizontal acceleration, friction, and player boundaries are elapsed-time based", () => {
  let state = runningState({
    platforms: [],
    player: { x: 500, y: 300, velocityX: 0, velocityY: 300 },
    input: { left: false, right: true },
  });
  const moved = advanceEmojiBounceState(state, 50, () => 0.5);
  assert.ok(moved.player.x > state.player.x);
  assert.ok(moved.player.velocityX > 0);
  assert.ok(moved.player.velocityY < state.player.velocityY);
  state = { ...moved, input: { left: false, right: false } };
  assert.ok(advanceEmojiBounceState(state, 50, () => 0.5).player.velocityX < moved.player.velocityX);
  const bounded = advanceEmojiBounceState({
    ...state,
    player: { x: EMOJI_BOUNCE_WORLD.width, y: 300, velocityX: 500, velocityY: 200 },
  }, 50, () => 0.5);
  assert.equal(bounded.player.x, EMOJI_BOUNCE_WORLD.width - EMOJI_BOUNCE_WORLD.playerWidth);
  assert.equal(bounded.player.velocityX, 0);
});

test("direction controls only update a running game", () => {
  const idle = createInitialEmojiBounceState();
  assert.equal(setEmojiBounceDirection(idle, "left", true), idle);
  const running = runningState();
  assert.equal(setEmojiBounceDirection(running, "left", true).input.left, true);
  assert.equal(setEmojiBounceDirection(running, "right", true).input.right, true);
  assert.equal(setEmojiBounceDirection(running, "up", true), running);
});

test("landing requires downward top crossing and horizontal overlap", () => {
  const target = platform();
  const successful = findEmojiBounceLanding({
    previousPlayer: { x: 450, y: 110, velocityY: -100 },
    nextPlayer: { x: 450, y: 95, velocityY: -200 },
    platforms: [target],
  });
  assert.equal(successful.id, target.id);
  assert.equal(findEmojiBounceLanding({
    previousPlayer: { x: 450, y: 95, velocityY: 200 },
    nextPlayer: { x: 450, y: 110, velocityY: 100 },
    platforms: [target],
  }), null, "must not land while moving upward or from underneath");
  assert.equal(findEmojiBounceLanding({
    previousPlayer: { x: 100, y: 110, velocityY: -100 },
    nextPlayer: { x: 100, y: 95, velocityY: -200 },
    platforms: [target],
  }), null, "must horizontally overlap");
  assert.equal(findEmojiBounceLanding({
    previousPlayer: { x: target.x - EMOJI_BOUNCE_WORLD.playerWidth, y: 110, velocityY: -100 },
    nextPlayer: { x: target.x - EMOJI_BOUNCE_WORLD.playerWidth, y: 95, velocityY: -200 },
    platforms: [target],
  }), null, "edge contact alone is not overlap");
});

test("crossing a platform lands exactly on its surface and applies an automatic bounce", () => {
  const target = platform();
  const state = runningState({
    platforms: [target],
    player: { x: 450, y: 105, velocityX: 0, velocityY: -200 },
    platformsLanded: 0,
  });
  const landed = advanceEmojiBounceState(state, 50, () => 0.5);
  assert.equal(landed.player.y, target.y);
  assert.ok(landed.player.velocityY > 0);
  assert.equal(landed.platformsLanded, 1);
  assert.equal(landed.currentPlatform, "Training mat");
});

test("boost plates provide a stronger deterministic bounce and record the landing", () => {
  const target = platform({ type: "boost" });
  const state = runningState({
    platforms: [target],
    player: { x: 450, y: 105, velocityX: 0, velocityY: -200 },
  });
  const landed = advanceEmojiBounceState(state, 50, () => 0.5);
  assert.ok(landed.player.velocityY > getEmojiBounceDifficulty("normal").bounceVelocity);
  assert.equal(landed.boostLandings, 1);
  assert.equal(landed.currentPlatform, "Boost plate");
});

test("procedural platform generation is deterministic, reachable, bounded, and finite", () => {
  const values = [0.2, 0.7, 0.1, 0.9, 0.4, 0.6];
  const first = generateEmojiBouncePlatforms({
    difficulty: "normal", targetY: 900, random: sequenceRandom(values),
  });
  const second = generateEmojiBouncePlatforms({
    difficulty: "normal", targetY: 900, random: sequenceRandom(values),
  });
  assert.deepEqual(first, second);
  assert.ok(first.platforms.length > 2);
  const start = first.platforms[0];
  assert.ok(EMOJI_BOUNCE_WORLD.startX + EMOJI_BOUNCE_WORLD.playerWidth > start.x);
  assert.ok(EMOJI_BOUNCE_WORLD.startX < start.x + start.width);
  for (let index = 1; index < first.platforms.length; index += 1) {
    const previous = first.platforms[index - 1];
    const current = first.platforms[index];
    const progression = getEmojiBounceProgression("normal", 0);
    const verticalGap = current.y - previous.y;
    const centerGap = Math.abs((current.x + current.width / 2) -
      (previous.x + previous.width / 2));
    assert.ok(verticalGap >= progression.minVerticalGap);
    assert.ok(verticalGap <= progression.maxVerticalGap);
    assert.ok(centerGap <= progression.maxHorizontalGap);
    assert.ok(Number.isFinite(current.x) && Number.isFinite(current.y));
    assert.ok(current.x >= 0 && current.x + current.width <= EMOJI_BOUNCE_WORLD.width);
  }
});

test("individual generated platforms respect gradual progression and capped upper bounds", () => {
  const base = platform({ x: 400, y: 400 });
  const early = createNextEmojiBouncePlatform({
    previousPlatform: base, difficulty: "hard", height: 0, random: () => 0.99,
  });
  const lateProgression = getEmojiBounceProgression("hard", Number.MAX_VALUE);
  const late = createNextEmojiBouncePlatform({
    previousPlatform: base, difficulty: "hard", height: Number.MAX_VALUE, random: () => 0.99,
  });
  assert.ok(late.width <= early.width);
  assert.ok(lateProgression.progress === 1);
  assert.ok(lateProgression.movingChance <= 0.42);
  assert.ok(lateProgression.movingSpeed <= 145);
  assert.ok(late.y - base.y <= lateProgression.maxVerticalGap);
});

test("moving platforms stay within their deterministic movement bounds", () => {
  const moving = platform({
    type: "moving", x: 499, minX: 400, maxX: 500, direction: 1, speed: 100,
  });
  const state = runningState({
    platforms: [moving],
    player: { x: 50, y: 300, velocityX: 0, velocityY: 200 },
  });
  const advanced = advanceEmojiBounceState(state, 50, () => 0.5);
  const updated = advanced.platforms.find(({ id }) => id === moving.id);
  assert.ok(updated.x >= moving.minX && updated.x <= moving.maxX);
  assert.equal(updated.direction, -1);
});

test("camera follows upward progress, tracks maximum height, and keeps coordinates bounded", () => {
  const state = runningState({
    platforms: [],
    player: { x: 450, y: 520, velocityX: 0, velocityY: 120 },
    cameraY: 0,
  });
  const advanced = advanceEmojiBounceState(state, 50, () => 0.5);
  assert.ok(advanced.cameraY > 0);
  assert.ok(advanced.height > 0);
  assert.ok(Number.isFinite(advanced.cameraY));
  assert.ok(advanced.cameraY <= 100000000);
});

test("platforms far below the camera are cleaned up and generation recovers from an empty set", () => {
  const stale = platform({ id: 99, y: -500 });
  const state = runningState({
    platforms: [stale],
    player: { x: 450, y: 350, velocityX: 0, velocityY: 100 },
    cameraY: 300,
    nextPlatformId: 100,
  });
  const advanced = advanceEmojiBounceState(state, 16, () => 0.5);
  assert.ok(!advanced.platforms.some(({ id }) => id === stale.id));
  assert.ok(advanced.platforms.length > 0);
  assert.ok(advanced.platforms.every(({ x, y }) => Number.isFinite(x) && Number.isFinite(y)));
});

test("empty-platform recovery remains bounded near an advanced camera", () => {
  const generated = generateEmojiBouncePlatforms({
    platforms: [],
    nextPlatformId: 50,
    difficulty: "normal",
    fallbackY: 50100,
    targetY: 51000,
    height: 5000,
    random: () => 0.5,
  });
  assert.equal(generated.platforms[0].y, 50100);
  assert.ok(generated.platforms.at(-1).y >= 51000);
  assert.ok(generated.platforms.length < 20);
});

test("falling beyond the difficulty recovery window cleanly finishes the run", () => {
  const state = runningState({
    platforms: [],
    cameraY: 500,
    player: { x: 450, y: 250, velocityX: 0, velocityY: -500 },
  });
  const finished = advanceEmojiBounceState(state, 50, () => 0.5);
  assert.equal(finished.status, EMOJI_BOUNCE_STATES.FINISHED);
  assert.match(finished.gameOverReason, /Fell below/);
  assert.deepEqual(finished.input, { left: false, right: false });
});

test("height scoring is deterministic, integer, nonnegative, finite, and capped", () => {
  assert.equal(calculateEmojiBounceScore(12.34), 1234);
  assert.equal(calculateEmojiBounceScore(12.34), 1234);
  assert.equal(calculateEmojiBounceScore(-5), 0);
  assert.equal(calculateEmojiBounceScore(Number.NaN), 0);
  assert.equal(calculateEmojiBounceScore(Number.POSITIVE_INFINITY), 0);
  assert.equal(calculateEmojiBounceScore(Number.MAX_VALUE), 10000000);
  assert.ok(Number.isInteger(calculateEmojiBounceScore(19.999)));
});

test("zero, negative, NaN, and huge elapsed times are ignored or safely clamped", () => {
  const state = runningState();
  assert.equal(advanceEmojiBounceState(state, 0), state);
  assert.equal(advanceEmojiBounceState(state, -1), state);
  assert.equal(advanceEmojiBounceState(state, Number.NaN), state);
  const advanced = advanceEmojiBounceState(state, 100000, () => 0.5);
  assert.equal(advanced.elapsedMs, EMOJI_BOUNCE_MAX_FRAME_DELTA_MS);
  assert.ok(Number.isFinite(advanced.player.x));
  assert.ok(Number.isFinite(advanced.player.y));
});

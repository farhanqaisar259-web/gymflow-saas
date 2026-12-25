import test from "node:test";
import assert from "node:assert/strict";
import {
  SNAKE_DIFFICULTIES,
  SNAKE_DIRECTIONS,
  SNAKE_STATES,
  advanceSnakeTick,
  calculateSnakeItemScore,
  createInitialSnakeState,
  generateSnakeFood,
  getNextSnakeHead,
  getSnakeRating,
  getSnakeTickMs,
  pauseSnakeGame,
  requestSnakeDirection,
  resumeSnakeGame,
  startSnakeGame,
} from "../src/features/games/snake/snake.logic.js";

test("difficulty configurations provide valid boards and progressively faster movement", () => {
  const { easy, normal, hard } = SNAKE_DIFFICULTIES;
  assert.ok(easy.initialTickMs > normal.initialTickMs);
  assert.ok(normal.initialTickMs > hard.initialTickMs);
  assert.ok(easy.columns * easy.rows > normal.columns * normal.rows);
  assert.ok(normal.columns * normal.rows > hard.columns * hard.rows);
  for (const config of Object.values(SNAKE_DIFFICULTIES)) {
    assert.ok(config.columns >= 10 && config.rows >= 10);
    assert.ok(config.minTickMs > 0 && config.minTickMs <= config.initialTickMs);
    assert.ok(config.scoreMultiplier > 0);
  }
});

test("initial state starts centered, idle, and reset", () => {
  const state = createInitialSnakeState("normal");
  assert.equal(state.status, SNAKE_STATES.IDLE);
  assert.equal(state.direction, SNAKE_DIRECTIONS.RIGHT);
  assert.equal(state.queuedDirection, SNAKE_DIRECTIONS.RIGHT);
  assert.equal(state.snake.length, 3);
  assert.equal(state.score, 0);
  assert.equal(state.collected, 0);
  assert.equal(state.gameOverReason, null);
  assert.equal(state.food, null);
});

test("head movement advances exactly one grid cell in every direction", () => {
  const head = { x: 5, y: 5 };
  assert.deepEqual(getNextSnakeHead(head, SNAKE_DIRECTIONS.UP), { x: 5, y: 4 });
  assert.deepEqual(getNextSnakeHead(head, SNAKE_DIRECTIONS.DOWN), { x: 5, y: 6 });
  assert.deepEqual(getNextSnakeHead(head, SNAKE_DIRECTIONS.LEFT), { x: 4, y: 5 });
  assert.deepEqual(getNextSnakeHead(head, SNAKE_DIRECTIONS.RIGHT), { x: 6, y: 5 });
});

test("ticks move the full snake one cell without changing length", () => {
  const state = startSnakeGame("normal", () => 0);
  const moved = advanceSnakeTick(state, () => 0);
  assert.deepEqual(moved.snake[0], {
    x: state.snake[0].x + 1,
    y: state.snake[0].y,
  });
  assert.equal(moved.snake.length, state.snake.length);
  assert.equal(moved.ticks, 1);
});

test("direction changes allow a valid turn and block reversal and rapid double turns", () => {
  const state = startSnakeGame("normal", () => 0);
  assert.equal(requestSnakeDirection(state, SNAKE_DIRECTIONS.LEFT), state);

  const turned = requestSnakeDirection(state, SNAKE_DIRECTIONS.UP);
  assert.equal(turned.queuedDirection, SNAKE_DIRECTIONS.UP);
  assert.equal(requestSnakeDirection(turned, SNAKE_DIRECTIONS.LEFT), turned);

  const moved = advanceSnakeTick(turned, () => 0);
  assert.equal(moved.direction, SNAKE_DIRECTIONS.UP);
  assert.deepEqual(moved.snake[0], {
    x: state.snake[0].x,
    y: state.snake[0].y - 1,
  });
});

test("food generation stays in bounds, avoids the snake, and is deterministic", () => {
  const board = { columns: 4, rows: 3 };
  const snake = [{ x: 0, y: 0 }, { x: 1, y: 0 }];
  const values = [0, 0.5];
  const food = generateSnakeFood(board, snake, () => values.shift());
  assert.deepEqual(food, { x: 2, y: 0, id: "protein", label: "Protein", glyph: "P" });
  assert.ok(food.x >= 0 && food.x < board.columns);
  assert.ok(food.y >= 0 && food.y < board.rows);
  assert.ok(!snake.some((segment) => segment.x === food.x && segment.y === food.y));
});

test("food generation handles nearly full and full boards safely", () => {
  const board = { columns: 2, rows: 2 };
  const nearlyFull = [{ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 0, y: 1 }];
  const food = generateSnakeFood(board, nearlyFull, () => 0);
  assert.equal(food.x, 1);
  assert.equal(food.y, 1);
  assert.equal(generateSnakeFood(board, [...nearlyFull, { x: 1, y: 1 }], () => 0), null);
  assert.equal(generateSnakeFood({ columns: 0, rows: 2 }, [], () => 0), null);
});

test("collecting food grows the snake, increases score/count, and generates new food", () => {
  const base = startSnakeGame("normal", () => 0);
  const nextHead = getNextSnakeHead(base.snake[0], base.direction);
  const state = { ...base, food: { ...nextHead, id: "water", label: "Water", glyph: "💧" } };
  const collected = advanceSnakeTick(state, () => 0.5);
  assert.equal(collected.snake.length, state.snake.length + 1);
  assert.equal(collected.collected, 1);
  assert.equal(collected.score, calculateSnakeItemScore("normal", 0));
  assert.ok(collected.food);
  assert.ok(!collected.snake.some(
    (segment) => segment.x === collected.food.x && segment.y === collected.food.y
  ));
});

test("top, bottom, left, and right wall collisions finish with the correct reason", () => {
  const cases = [
    [{ x: 2, y: 0 }, SNAKE_DIRECTIONS.UP],
    [{ x: 2, y: 3 }, SNAKE_DIRECTIONS.DOWN],
    [{ x: 0, y: 2 }, SNAKE_DIRECTIONS.LEFT],
    [{ x: 3, y: 2 }, SNAKE_DIRECTIONS.RIGHT],
  ];
  for (const [head, direction] of cases) {
    const state = {
      ...startSnakeGame("normal", () => 0),
      board: { columns: 4, rows: 4 },
      snake: [head, { x: 1, y: 1 }],
      direction,
      queuedDirection: direction,
      food: { x: 3, y: 3 },
    };
    const result = advanceSnakeTick(state);
    assert.equal(result.status, SNAKE_STATES.FINISHED);
    assert.equal(result.gameOverReason, "Wall collision");
  }
});

test("self collision ends the game", () => {
  const state = {
    ...startSnakeGame("normal", () => 0),
    board: { columns: 6, rows: 6 },
    snake: [
      { x: 2, y: 2 },
      { x: 2, y: 1 },
      { x: 1, y: 1 },
      { x: 1, y: 2 },
      { x: 1, y: 3 },
    ],
    direction: SNAKE_DIRECTIONS.UP,
    queuedDirection: SNAKE_DIRECTIONS.LEFT,
    food: { x: 5, y: 5 },
  };
  const result = advanceSnakeTick(state);
  assert.equal(result.status, SNAKE_STATES.FINISHED);
  assert.equal(result.gameOverReason, "Self collision");
});

test("moving into the departing tail cell is valid on a non-food move", () => {
  const state = {
    ...startSnakeGame("normal", () => 0),
    board: { columns: 5, rows: 5 },
    snake: [
      { x: 1, y: 1 },
      { x: 1, y: 2 },
      { x: 0, y: 2 },
      { x: 0, y: 1 },
    ],
    direction: SNAKE_DIRECTIONS.UP,
    queuedDirection: SNAKE_DIRECTIONS.LEFT,
    food: { x: 4, y: 4 },
  };
  const result = advanceSnakeTick(state);
  assert.equal(result.status, SNAKE_STATES.PLAYING);
  assert.deepEqual(result.snake[0], { x: 0, y: 1 });
  assert.equal(result.snake.length, 4);
});

test("the tail cell still collides when food prevents the tail from moving", () => {
  const state = {
    ...startSnakeGame("normal", () => 0),
    board: { columns: 5, rows: 5 },
    snake: [
      { x: 1, y: 1 },
      { x: 1, y: 2 },
      { x: 0, y: 2 },
      { x: 0, y: 1 },
    ],
    direction: SNAKE_DIRECTIONS.UP,
    queuedDirection: SNAKE_DIRECTIONS.LEFT,
    food: { x: 0, y: 1 },
  };
  const result = advanceSnakeTick(state);
  assert.equal(result.status, SNAKE_STATES.FINISHED);
  assert.equal(result.gameOverReason, "Self collision");
});

test("pause stops ticks, resume restores play, and game over cannot resume", () => {
  const playing = startSnakeGame("normal", () => 0);
  const paused = pauseSnakeGame(playing);
  assert.equal(paused.status, SNAKE_STATES.PAUSED);
  assert.equal(advanceSnakeTick(paused), paused);

  const resumed = resumeSnakeGame(paused);
  assert.equal(resumed.status, SNAKE_STATES.PLAYING);
  assert.equal(advanceSnakeTick(resumed).ticks, 1);

  const finished = { ...playing, status: SNAKE_STATES.FINISHED, gameOverReason: "Wall collision" };
  assert.equal(resumeSnakeGame(finished), finished);
  assert.equal(advanceSnakeTick(finished), finished);
});

test("scoring is finite, non-negative, difficulty-aware, and speed progresses safely", () => {
  const easyScore = calculateSnakeItemScore("easy", 0);
  const hardScore = calculateSnakeItemScore("hard", 0);
  assert.ok(Number.isFinite(easyScore) && easyScore >= 0);
  assert.ok(hardScore > easyScore);
  assert.ok(calculateSnakeItemScore("normal", 5) > calculateSnakeItemScore("normal", 0));
  assert.equal(getSnakeTickMs("hard", 999), SNAKE_DIFFICULTIES.hard.minTickMs);
});

test("rating returns representative levels", () => {
  const state = createInitialSnakeState("easy");
  assert.equal(getSnakeRating({ ...state, collected: 0 }), "Keep Practicing");
  assert.equal(getSnakeRating({ ...state, collected: 3 }), "Good");
  assert.equal(getSnakeRating({ ...state, collected: 6 }), "Great");
  assert.equal(getSnakeRating({ ...state, collected: 10 }), "Excellent");
  assert.equal(getSnakeRating({ ...state, collected: 15 }), "Snake Master");
  assert.equal(getSnakeRating({ ...state, difficulty: "hard", collected: 10 }), "Snake Master");
});

test("restart creates a fresh playing state with all progress cleared", () => {
  const progressed = {
    ...startSnakeGame("hard", () => 0),
    status: SNAKE_STATES.PAUSED,
    score: 900,
    collected: 6,
    gameOverReason: "Self collision",
  };
  const restarted = startSnakeGame(progressed.difficulty, () => 0.5);
  assert.equal(restarted.status, SNAKE_STATES.PLAYING);
  assert.equal(restarted.snake.length, 3);
  assert.equal(restarted.score, 0);
  assert.equal(restarted.collected, 0);
  assert.equal(restarted.gameOverReason, null);
  assert.ok(restarted.food);
});

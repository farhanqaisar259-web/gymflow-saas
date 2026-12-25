export const SNAKE_STATES = Object.freeze({
  IDLE: "idle",
  PLAYING: "playing",
  PAUSED: "paused",
  FINISHED: "finished",
});

export const SNAKE_DIRECTIONS = Object.freeze({
  UP: "up",
  DOWN: "down",
  LEFT: "left",
  RIGHT: "right",
});

const DIRECTION_VECTORS = Object.freeze({
  [SNAKE_DIRECTIONS.UP]: Object.freeze({ x: 0, y: -1 }),
  [SNAKE_DIRECTIONS.DOWN]: Object.freeze({ x: 0, y: 1 }),
  [SNAKE_DIRECTIONS.LEFT]: Object.freeze({ x: -1, y: 0 }),
  [SNAKE_DIRECTIONS.RIGHT]: Object.freeze({ x: 1, y: 0 }),
});

const OPPOSITE_DIRECTIONS = Object.freeze({
  [SNAKE_DIRECTIONS.UP]: SNAKE_DIRECTIONS.DOWN,
  [SNAKE_DIRECTIONS.DOWN]: SNAKE_DIRECTIONS.UP,
  [SNAKE_DIRECTIONS.LEFT]: SNAKE_DIRECTIONS.RIGHT,
  [SNAKE_DIRECTIONS.RIGHT]: SNAKE_DIRECTIONS.LEFT,
});

export const SNAKE_DIFFICULTIES = Object.freeze({
  easy: Object.freeze({
    label: "Easy",
    columns: 20,
    rows: 16,
    initialTickMs: 240,
    minTickMs: 170,
    speedStepMs: 5,
    scoreMultiplier: 1,
  }),
  normal: Object.freeze({
    label: "Normal",
    columns: 18,
    rows: 16,
    initialTickMs: 180,
    minTickMs: 110,
    speedStepMs: 7,
    scoreMultiplier: 1.25,
  }),
  hard: Object.freeze({
    label: "Hard",
    columns: 16,
    rows: 14,
    initialTickMs: 135,
    minTickMs: 75,
    speedStepMs: 9,
    scoreMultiplier: 1.6,
  }),
});

export const SNAKE_DIFFICULTY_OPTIONS = Object.freeze(
  Object.entries(SNAKE_DIFFICULTIES).map(([value, config]) =>
    Object.freeze({ value, label: config.label })
  )
);

export const SNAKE_ITEMS = Object.freeze([
  Object.freeze({ id: "apple", label: "Apple", glyph: "●" }),
  Object.freeze({ id: "water", label: "Water", glyph: "💧" }),
  Object.freeze({ id: "protein", label: "Protein", glyph: "P" }),
  Object.freeze({ id: "energy", label: "Energy", glyph: "⚡" }),
  Object.freeze({ id: "dumbbell", label: "Dumbbell", glyph: "✦" }),
]);

export function getSnakeDifficulty(difficulty = "normal") {
  return SNAKE_DIFFICULTIES[difficulty] || SNAKE_DIFFICULTIES.normal;
}

export function createInitialSnakeState(difficulty = "normal") {
  const selectedDifficulty = SNAKE_DIFFICULTIES[difficulty] ? difficulty : "normal";
  const config = getSnakeDifficulty(selectedDifficulty);
  const centerX = Math.floor(config.columns / 2);
  const centerY = Math.floor(config.rows / 2);

  return {
    status: SNAKE_STATES.IDLE,
    difficulty: selectedDifficulty,
    board: { columns: config.columns, rows: config.rows },
    snake: [
      { x: centerX, y: centerY },
      { x: centerX - 1, y: centerY },
      { x: centerX - 2, y: centerY },
    ],
    direction: SNAKE_DIRECTIONS.RIGHT,
    queuedDirection: SNAKE_DIRECTIONS.RIGHT,
    food: null,
    score: 0,
    collected: 0,
    ticks: 0,
    gameOverReason: null,
  };
}

function cellKey(cell) {
  return `${cell.x}:${cell.y}`;
}

function safeRandomIndex(length, random) {
  const randomValue = Math.min(Math.max(Number(random()) || 0, 0), 0.999999999);
  return Math.floor(randomValue * length);
}

export function generateSnakeFood(
  board,
  snake,
  random = Math.random,
  items = SNAKE_ITEMS
) {
  if (
    !board ||
    !Number.isInteger(board.columns) ||
    !Number.isInteger(board.rows) ||
    board.columns <= 0 ||
    board.rows <= 0 ||
    items.length === 0
  ) return null;

  const occupied = new Set(snake.map(cellKey));
  const availableCells = [];
  for (let y = 0; y < board.rows; y += 1) {
    for (let x = 0; x < board.columns; x += 1) {
      if (!occupied.has(`${x}:${y}`)) availableCells.push({ x, y });
    }
  }

  if (availableCells.length === 0) return null;
  const position = availableCells[safeRandomIndex(availableCells.length, random)];
  const item = items[safeRandomIndex(items.length, random)];
  return { ...position, ...item };
}

export function startSnakeGame(difficulty = "normal", random = Math.random) {
  const initial = createInitialSnakeState(difficulty);
  return {
    ...initial,
    status: SNAKE_STATES.PLAYING,
    food: generateSnakeFood(initial.board, initial.snake, random),
  };
}

export function requestSnakeDirection(state, nextDirection) {
  if (state.status !== SNAKE_STATES.PLAYING || !DIRECTION_VECTORS[nextDirection]) return state;
  if (state.queuedDirection !== state.direction) return state;
  if (nextDirection === state.direction || OPPOSITE_DIRECTIONS[state.direction] === nextDirection) {
    return state;
  }
  return { ...state, queuedDirection: nextDirection };
}

export function getNextSnakeHead(head, direction) {
  const vector = DIRECTION_VECTORS[direction];
  return { x: head.x + vector.x, y: head.y + vector.y };
}

export function hasSnakeWallCollision(position, board) {
  return position.x < 0 ||
    position.y < 0 ||
    position.x >= board.columns ||
    position.y >= board.rows;
}

export function hasSnakeSelfCollision(position, snake, ignoreTail = false) {
  const body = ignoreTail ? snake.slice(0, -1) : snake;
  return body.some((segment) => segment.x === position.x && segment.y === position.y);
}

export function calculateSnakeItemScore(difficulty, collectedBefore = 0) {
  const config = getSnakeDifficulty(difficulty);
  const safeCollected = Math.max(0, Number(collectedBefore) || 0);
  return Math.max(0, Math.round((100 + safeCollected * 10) * config.scoreMultiplier));
}

export function advanceSnakeTick(state, random = Math.random) {
  if (state.status !== SNAKE_STATES.PLAYING) return state;

  const direction = state.queuedDirection;
  const nextHead = getNextSnakeHead(state.snake[0], direction);
  if (hasSnakeWallCollision(nextHead, state.board)) {
    return {
      ...state,
      status: SNAKE_STATES.FINISHED,
      direction,
      queuedDirection: direction,
      ticks: state.ticks + 1,
      gameOverReason: "Wall collision",
    };
  }

  const ateFood = Boolean(
    state.food && nextHead.x === state.food.x && nextHead.y === state.food.y
  );
  if (hasSnakeSelfCollision(nextHead, state.snake, !ateFood)) {
    return {
      ...state,
      status: SNAKE_STATES.FINISHED,
      direction,
      queuedDirection: direction,
      ticks: state.ticks + 1,
      gameOverReason: "Self collision",
    };
  }

  const nextSnake = ateFood
    ? [nextHead, ...state.snake]
    : [nextHead, ...state.snake.slice(0, -1)];

  if (!ateFood) {
    return {
      ...state,
      snake: nextSnake,
      direction,
      queuedDirection: direction,
      ticks: state.ticks + 1,
    };
  }

  const collected = state.collected + 1;
  const score = state.score + calculateSnakeItemScore(state.difficulty, state.collected);
  const food = generateSnakeFood(state.board, nextSnake, random);
  if (!food) {
    return {
      ...state,
      status: SNAKE_STATES.FINISHED,
      snake: nextSnake,
      direction,
      queuedDirection: direction,
      food: null,
      score,
      collected,
      ticks: state.ticks + 1,
      gameOverReason: "Board cleared",
    };
  }

  return {
    ...state,
    snake: nextSnake,
    direction,
    queuedDirection: direction,
    food,
    score,
    collected,
    ticks: state.ticks + 1,
  };
}

export function pauseSnakeGame(state) {
  return state.status === SNAKE_STATES.PLAYING
    ? { ...state, status: SNAKE_STATES.PAUSED }
    : state;
}

export function resumeSnakeGame(state) {
  return state.status === SNAKE_STATES.PAUSED
    ? { ...state, status: SNAKE_STATES.PLAYING }
    : state;
}

export function getSnakeTickMs(difficulty, collected = 0) {
  const config = getSnakeDifficulty(difficulty);
  return Math.max(
    config.minTickMs,
    config.initialTickMs - Math.max(0, Number(collected) || 0) * config.speedStepMs
  );
}

export function calculateSnakeStatistics(state) {
  return {
    score: Math.max(0, Number(state.score) || 0),
    length: state.snake.length,
    collected: Math.max(0, Number(state.collected) || 0),
    difficulty: getSnakeDifficulty(state.difficulty).label,
    gameOverReason: state.gameOverReason,
    speedMs: getSnakeTickMs(state.difficulty, state.collected),
  };
}

export function getSnakeRating(state) {
  const config = getSnakeDifficulty(state.difficulty);
  const weightedItems = state.collected * config.scoreMultiplier;
  if (weightedItems >= 15) return "Snake Master";
  if (weightedItems >= 10) return "Excellent";
  if (weightedItems >= 6) return "Great";
  if (weightedItems >= 3) return "Good";
  return "Keep Practicing";
}

export const RUNNER_STATES = Object.freeze({
  IDLE: "idle",
  RUNNING: "running",
  PAUSED: "paused",
  FINISHED: "finished",
});

export const RUNNER_WORLD = Object.freeze({ width: 1000, height: 240, playerX: 110 });
export const MAX_FRAME_DELTA_MS = 50;
export const MAX_RUNNER_SCORE = 10000000;

const DIFFICULTIES = Object.freeze({
  easy: Object.freeze({
    value: "easy", label: "Easy", initialSpeed: 250, acceleration: 4,
    maxSpeed: 380, minSpawnGap: 500, maxSpawnGap: 680,
    jumpVelocity: 610, gravity: 1650, collisionPadding: 6, scoreMultiplier: 0.9,
  }),
  normal: Object.freeze({
    value: "normal", label: "Normal", initialSpeed: 300, acceleration: 6,
    maxSpeed: 460, minSpawnGap: 420, maxSpawnGap: 590,
    jumpVelocity: 640, gravity: 1780, collisionPadding: 4, scoreMultiplier: 1,
  }),
  hard: Object.freeze({
    value: "hard", label: "Hard", initialSpeed: 345, acceleration: 8,
    maxSpeed: 535, minSpawnGap: 390, maxSpawnGap: 520,
    jumpVelocity: 665, gravity: 1900, collisionPadding: 2, scoreMultiplier: 1.2,
  }),
});

export const RUNNER_DIFFICULTY_OPTIONS = Object.freeze(
  Object.values(DIFFICULTIES).map(({ value, label }) => Object.freeze({ value, label }))
);

const OBSTACLE_TYPES = Object.freeze([
  Object.freeze({ type: "ground", label: "Dumbbell", width: 56, height: 48, bottom: 0 }),
  Object.freeze({ type: "wide", label: "Gym bench", width: 102, height: 40, bottom: 0 }),
  Object.freeze({
    type: "hanging", label: "Hanging bag", width: 66, height: 38,
    bottom: 52, collisionTop: RUNNER_WORLD.height,
  }),
]);

function safeRandom(random) {
  return Math.min(0.999999, Math.max(0, Number(random?.()) || 0));
}

export function getRunnerDifficulty(difficulty) {
  return DIFFICULTIES[difficulty] || DIFFICULTIES.normal;
}

export function nextRunnerSpawnGap(difficulty, random = Math.random) {
  const config = getRunnerDifficulty(difficulty);
  return config.minSpawnGap +
    (config.maxSpawnGap - config.minSpawnGap) * safeRandom(random);
}

export function createRunnerObstacle(random = Math.random, id = 1, x = RUNNER_WORLD.width + 24) {
  const template = OBSTACLE_TYPES[Math.floor(safeRandom(random) * OBSTACLE_TYPES.length)];
  return { ...template, id, x, passed: false };
}

export function createInitialRunnerState(difficulty = "normal") {
  const config = getRunnerDifficulty(difficulty);
  return {
    status: RUNNER_STATES.IDLE,
    difficulty: config.value,
    player: { y: 0, velocityY: 0, ducking: false },
    obstacles: [],
    nextObstacleId: 1,
    spawnDistanceRemaining: config.maxSpawnGap,
    elapsedMs: 0,
    distance: 0,
    score: 0,
    speed: config.initialSpeed,
    maxSpeed: config.initialSpeed,
    obstaclesPassed: 0,
    gameOverReason: null,
  };
}

export function startRunnerGame(difficulty = "normal", random = Math.random) {
  return {
    ...createInitialRunnerState(difficulty),
    status: RUNNER_STATES.RUNNING,
    spawnDistanceRemaining: nextRunnerSpawnGap(difficulty, random),
  };
}

export function pauseRunnerGame(state) {
  return state.status === RUNNER_STATES.RUNNING
    ? { ...state, status: RUNNER_STATES.PAUSED, player: { ...state.player, ducking: false } }
    : state;
}

export function resumeRunnerGame(state) {
  return state.status === RUNNER_STATES.PAUSED
    ? { ...state, status: RUNNER_STATES.RUNNING }
    : state;
}

export function finishRunnerGame(state, reason = "Obstacle collision") {
  return [RUNNER_STATES.RUNNING, RUNNER_STATES.PAUSED].includes(state.status)
    ? { ...state, status: RUNNER_STATES.FINISHED,
      player: { ...state.player, ducking: false }, gameOverReason: reason }
    : state;
}

export function jumpRunner(state) {
  if (state.status !== RUNNER_STATES.RUNNING || state.player.y > 0 ||
    state.player.velocityY !== 0) return state;
  const config = getRunnerDifficulty(state.difficulty);
  return {
    ...state,
    player: { y: 0, velocityY: config.jumpVelocity, ducking: false },
  };
}

export function setRunnerDuck(state, ducking) {
  if (state.status !== RUNNER_STATES.RUNNING || state.player.y > 0 ||
    state.player.velocityY !== 0) return state;
  return { ...state, player: { ...state.player, ducking: Boolean(ducking) } };
}

export function getRunnerPlayerDimensions(state) {
  return state.player.ducking ? { width: 76, height: 44 } : { width: 60, height: 78 };
}

export function getRunnerPlayerBounds(state) {
  const config = getRunnerDifficulty(state.difficulty);
  const { height, width } = getRunnerPlayerDimensions(state);
  const padding = config.collisionPadding;
  return {
    left: RUNNER_WORLD.playerX + padding,
    right: RUNNER_WORLD.playerX + width - padding,
    bottom: state.player.y + padding,
    top: state.player.y + height - padding,
  };
}

export function getRunnerObstacleBounds(obstacle) {
  const padding = obstacle.type === "wide" ? 5 : 3;
  return {
    left: obstacle.x + padding,
    right: obstacle.x + obstacle.width - padding,
    bottom: obstacle.bottom + 2,
    top: obstacle.collisionTop ?? obstacle.bottom + obstacle.height - 2,
  };
}

export function runnerBoundsCollide(first, second) {
  return first.left < second.right && first.right > second.left &&
    first.bottom < second.top && first.top > second.bottom;
}

export function hasRunnerCollision(state, obstacle) {
  return runnerBoundsCollide(
    getRunnerPlayerBounds(state),
    getRunnerObstacleBounds(obstacle)
  );
}

export function calculateRunnerScore(distance, obstaclesPassed, multiplier = 1) {
  const safeDistance = Math.max(0, Number.isFinite(distance) ? distance : 0);
  const safePassed = Math.max(0, Number.isFinite(obstaclesPassed) ? obstaclesPassed : 0);
  const score = Math.floor((safeDistance * 12 + safePassed * 75) * multiplier);
  return Math.min(MAX_RUNNER_SCORE, Math.max(0, score));
}

export function advanceRunnerState(state, elapsedMs, random = Math.random) {
  if (state.status !== RUNNER_STATES.RUNNING || !Number.isFinite(elapsedMs) || elapsedMs <= 0) {
    return state;
  }

  const frameMs = Math.min(elapsedMs, MAX_FRAME_DELTA_MS);
  const seconds = frameMs / 1000;
  const config = getRunnerDifficulty(state.difficulty);
  const speed = Math.min(config.maxSpeed, state.speed + config.acceleration * seconds);
  const travelled = ((state.speed + speed) / 2) * seconds;
  const velocityY = state.player.velocityY - config.gravity * seconds;
  const rawY = state.player.y + state.player.velocityY * seconds -
    0.5 * config.gravity * seconds * seconds;
  const landed = rawY <= 0;
  const player = {
    y: landed ? 0 : rawY,
    velocityY: landed ? 0 : velocityY,
    ducking: landed ? state.player.ducking : false,
  };

  let obstaclesPassed = state.obstaclesPassed;
  let obstacles = state.obstacles.map((obstacle) => {
    const moved = { ...obstacle, x: obstacle.x - travelled };
    if (!moved.passed && moved.x + moved.width < RUNNER_WORLD.playerX) {
      obstaclesPassed += 1;
      return { ...moved, passed: true };
    }
    return moved;
  }).filter((obstacle) => obstacle.x + obstacle.width > -24);

  let spawnDistanceRemaining = state.spawnDistanceRemaining - travelled;
  let nextObstacleId = state.nextObstacleId;
  if (spawnDistanceRemaining <= 0) {
    obstacles = [...obstacles, createRunnerObstacle(
      random,
      nextObstacleId,
      RUNNER_WORLD.width + 24
    )];
    nextObstacleId += 1;
    spawnDistanceRemaining = nextRunnerSpawnGap(state.difficulty, random);
  }

  const distance = Math.max(0, state.distance + travelled / 10);
  const nextState = {
    ...state,
    player,
    obstacles,
    nextObstacleId,
    spawnDistanceRemaining,
    elapsedMs: state.elapsedMs + frameMs,
    distance,
    speed,
    maxSpeed: Math.max(state.maxSpeed, speed),
    obstaclesPassed,
    score: calculateRunnerScore(distance, obstaclesPassed, config.scoreMultiplier),
  };

  return obstacles.some((obstacle) => hasRunnerCollision(nextState, obstacle))
    ? finishRunnerGame(nextState)
    : nextState;
}

export function getRunnerRating(score) {
  if (score >= 12000) return "Gym Legend";
  if (score >= 7000) return "Excellent Run";
  if (score >= 3500) return "Strong Run";
  if (score >= 1200) return "Good Run";
  return "Keep Training";
}

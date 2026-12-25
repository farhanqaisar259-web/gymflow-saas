export const EMOJI_BOUNCE_STATES = Object.freeze({
  IDLE: "idle",
  RUNNING: "running",
  PAUSED: "paused",
  FINISHED: "finished",
});

export const EMOJI_BOUNCE_WORLD = Object.freeze({
  width: 1000,
  height: 700,
  playerWidth: 72,
  playerHeight: 72,
  startX: 464,
  startY: 72,
  cameraThreshold: 410,
});
export const EMOJI_BOUNCE_MAX_FRAME_DELTA_MS = 50;
export const EMOJI_BOUNCE_MAX_SCORE = 10000000;
const MAX_WORLD_COORDINATE = 100000000;
const GENERATION_BUFFER = 360;
const CLEANUP_MARGIN = 260;

const DIFFICULTIES = Object.freeze({
  easy: Object.freeze({
    value: "easy", label: "Easy", gravity: 1750, bounceVelocity: 740,
    acceleration: 1150, friction: 1500, maxHorizontalSpeed: 310,
    platformWidth: 235, minimumPlatformWidth: 185, widthReduction: 28,
    minVerticalGap: 88, maxVerticalGap: 116, gapGrowth: 8,
    maxHorizontalGap: 145, horizontalGapGrowth: 22,
    movingChance: 0.08, movingChanceGrowth: 0.08, movingSpeed: 48,
    movingSpeedGrowth: 25, boostChance: 0.14, boostMultiplier: 1.16,
    progressionHeight: 420, recoveryMargin: 150,
  }),
  normal: Object.freeze({
    value: "normal", label: "Normal", gravity: 1850, bounceVelocity: 760,
    acceleration: 1320, friction: 1640, maxHorizontalSpeed: 350,
    platformWidth: 205, minimumPlatformWidth: 145, widthReduction: 42,
    minVerticalGap: 96, maxVerticalGap: 124, gapGrowth: 9,
    maxHorizontalGap: 180, horizontalGapGrowth: 30,
    movingChance: 0.12, movingChanceGrowth: 0.13, movingSpeed: 62,
    movingSpeedGrowth: 38, boostChance: 0.12, boostMultiplier: 1.18,
    progressionHeight: 330, recoveryMargin: 110,
  }),
  hard: Object.freeze({
    value: "hard", label: "Hard", gravity: 1950, bounceVelocity: 780,
    acceleration: 1450, friction: 1750, maxHorizontalSpeed: 390,
    platformWidth: 175, minimumPlatformWidth: 118, widthReduction: 48,
    minVerticalGap: 102, maxVerticalGap: 130, gapGrowth: 8,
    maxHorizontalGap: 210, horizontalGapGrowth: 34,
    movingChance: 0.18, movingChanceGrowth: 0.18, movingSpeed: 78,
    movingSpeedGrowth: 48, boostChance: 0.1, boostMultiplier: 1.2,
    progressionHeight: 250, recoveryMargin: 76,
  }),
});

export const EMOJI_BOUNCE_DIFFICULTY_OPTIONS = Object.freeze(
  Object.values(DIFFICULTIES).map(({ value, label }) => Object.freeze({ value, label }))
);

function clamp(value, minimum, maximum) {
  return Math.min(maximum, Math.max(minimum, value));
}

function finite(value, fallback = 0) {
  return Number.isFinite(value) ? value : fallback;
}

function safeRandom(random) {
  return clamp(finite(Number(random?.()), 0), 0, 0.999999);
}

export function getEmojiBounceDifficulty(difficulty) {
  return DIFFICULTIES[difficulty] || DIFFICULTIES.normal;
}

export function getEmojiBounceProgression(difficulty, height = 0) {
  const config = getEmojiBounceDifficulty(difficulty);
  const safeHeight = clamp(finite(height), 0, MAX_WORLD_COORDINATE);
  const progress = clamp(safeHeight / config.progressionHeight, 0, 1);
  return {
    progress,
    platformWidth: Math.max(
      config.minimumPlatformWidth,
      config.platformWidth - config.widthReduction * progress
    ),
    minVerticalGap: config.minVerticalGap + config.gapGrowth * progress * 0.45,
    maxVerticalGap: config.maxVerticalGap + config.gapGrowth * progress,
    maxHorizontalGap: config.maxHorizontalGap + config.horizontalGapGrowth * progress,
    movingChance: Math.min(0.42, config.movingChance + config.movingChanceGrowth * progress),
    movingSpeed: Math.min(145, config.movingSpeed + config.movingSpeedGrowth * progress),
  };
}

function createStartingPlatform(difficulty, y = EMOJI_BOUNCE_WORLD.startY) {
  const config = getEmojiBounceDifficulty(difficulty);
  const width = config.platformWidth + 30;
  return {
    id: 1,
    x: (EMOJI_BOUNCE_WORLD.width - width) / 2,
    y: clamp(finite(y, EMOJI_BOUNCE_WORLD.startY), 0, MAX_WORLD_COORDINATE),
    width,
    type: "normal",
    direction: 0,
    speed: 0,
    minX: 0,
    maxX: EMOJI_BOUNCE_WORLD.width - width,
  };
}

export function createNextEmojiBouncePlatform({
  previousPlatform,
  difficulty = "normal",
  height = 0,
  id = 2,
  random = Math.random,
}) {
  const progression = getEmojiBounceProgression(difficulty, height);
  const config = getEmojiBounceDifficulty(difficulty);
  const verticalGap = progression.minVerticalGap +
    (progression.maxVerticalGap - progression.minVerticalGap) * safeRandom(random);
  const widthVariance = (safeRandom(random) - 0.5) * 20;
  const width = clamp(
    progression.platformWidth + widthVariance,
    config.minimumPlatformWidth,
    config.platformWidth + 10
  );
  const previousCenter = finite(previousPlatform?.x, EMOJI_BOUNCE_WORLD.width / 2) +
    finite(previousPlatform?.width, width) / 2;
  const horizontalOffset = (safeRandom(random) * 2 - 1) * progression.maxHorizontalGap;
  const center = clamp(previousCenter + horizontalOffset, width / 2, EMOJI_BOUNCE_WORLD.width - width / 2);
  const typeRoll = safeRandom(random);
  const type = typeRoll < progression.movingChance
    ? "moving"
    : typeRoll < progression.movingChance + config.boostChance ? "boost" : "normal";
  const x = center - width / 2;
  const movementRange = type === "moving" ? Math.min(105, 55 + progression.progress * 50) : 0;
  const minX = clamp(x - movementRange, 0, EMOJI_BOUNCE_WORLD.width - width);
  const maxX = clamp(x + movementRange, minX, EMOJI_BOUNCE_WORLD.width - width);
  return {
    id,
    x,
    y: clamp(finite(previousPlatform?.y, EMOJI_BOUNCE_WORLD.startY) + verticalGap,
      0, MAX_WORLD_COORDINATE),
    width,
    type,
    direction: type === "moving" && safeRandom(random) >= 0.5 ? -1 : type === "moving" ? 1 : 0,
    speed: type === "moving" ? progression.movingSpeed : 0,
    minX,
    maxX,
  };
}

export function generateEmojiBouncePlatforms({
  platforms = [],
  nextPlatformId = 1,
  difficulty = "normal",
  height = 0,
  targetY = EMOJI_BOUNCE_WORLD.height + GENERATION_BUFFER,
  fallbackY = EMOJI_BOUNCE_WORLD.startY,
  random = Math.random,
}) {
  const generated = platforms.filter((platform) =>
    Number.isFinite(platform?.x) && Number.isFinite(platform?.y) &&
    Number.isFinite(platform?.width) && platform.width > 0
  ).map((platform) => ({ ...platform }));
  let nextId = Math.max(
    1,
    Math.floor(finite(nextPlatformId, 1)),
    ...generated.map(({ id }) => Math.floor(finite(id)) + 1)
  );
  if (generated.length === 0) {
    const startingPlatform = createStartingPlatform(difficulty, fallbackY);
    generated.push({ ...startingPlatform, id: nextId });
    nextId += 1;
  }

  generated.sort((first, second) => first.y - second.y);
  let previousPlatform = generated.at(-1);
  const safeTargetY = clamp(finite(targetY, EMOJI_BOUNCE_WORLD.height), 0, MAX_WORLD_COORDINATE);
  let guard = 0;
  while (previousPlatform.y < safeTargetY && guard < 100) {
    const platform = createNextEmojiBouncePlatform({
      previousPlatform, difficulty, height, id: nextId, random,
    });
    generated.push(platform);
    previousPlatform = platform;
    nextId += 1;
    guard += 1;
  }
  return { platforms: generated, nextPlatformId: nextId };
}

export function createInitialEmojiBounceState(difficulty = "normal") {
  const config = getEmojiBounceDifficulty(difficulty);
  return {
    status: EMOJI_BOUNCE_STATES.IDLE,
    difficulty: config.value,
    player: {
      x: EMOJI_BOUNCE_WORLD.startX,
      y: EMOJI_BOUNCE_WORLD.startY,
      velocityX: 0,
      velocityY: 0,
    },
    input: { left: false, right: false },
    platforms: [createStartingPlatform(config.value)],
    nextPlatformId: 2,
    cameraY: 0,
    height: 0,
    score: 0,
    platformsLanded: 0,
    boostLandings: 0,
    elapsedMs: 0,
    currentPlatform: "Starting mat",
    gameOverReason: null,
  };
}

export function startEmojiBounceGame(difficulty = "normal", random = Math.random) {
  const initial = createInitialEmojiBounceState(difficulty);
  const generated = generateEmojiBouncePlatforms({
    platforms: initial.platforms,
    nextPlatformId: initial.nextPlatformId,
    difficulty: initial.difficulty,
    targetY: EMOJI_BOUNCE_WORLD.height + GENERATION_BUFFER,
    random,
  });
  return {
    ...initial,
    ...generated,
    status: EMOJI_BOUNCE_STATES.RUNNING,
    player: {
      ...initial.player,
      velocityY: getEmojiBounceDifficulty(initial.difficulty).bounceVelocity,
    },
    currentPlatform: "Auto bounce",
  };
}

export function pauseEmojiBounceGame(state) {
  return state.status === EMOJI_BOUNCE_STATES.RUNNING
    ? { ...state, status: EMOJI_BOUNCE_STATES.PAUSED, input: { left: false, right: false } }
    : state;
}

export function resumeEmojiBounceGame(state) {
  return state.status === EMOJI_BOUNCE_STATES.PAUSED
    ? { ...state, status: EMOJI_BOUNCE_STATES.RUNNING }
    : state;
}

export function finishEmojiBounceGame(state, reason = "Fell below the training zone") {
  return [EMOJI_BOUNCE_STATES.RUNNING, EMOJI_BOUNCE_STATES.PAUSED].includes(state.status)
    ? {
      ...state,
      status: EMOJI_BOUNCE_STATES.FINISHED,
      input: { left: false, right: false },
      gameOverReason: reason,
    }
    : state;
}

export function setEmojiBounceDirection(state, direction, pressed) {
  if (state.status !== EMOJI_BOUNCE_STATES.RUNNING || !["left", "right"].includes(direction)) {
    return state;
  }
  return { ...state, input: { ...state.input, [direction]: Boolean(pressed) } };
}

export function calculateEmojiBounceScore(height) {
  const safeHeight = clamp(finite(height), 0, MAX_WORLD_COORDINATE);
  return Math.min(EMOJI_BOUNCE_MAX_SCORE, Math.max(0, Math.floor(safeHeight * 100)));
}

function movePlatform(platform, seconds) {
  if (platform.type !== "moving") {
    return platform;
  }
  const maximumAllowedX = EMOJI_BOUNCE_WORLD.width - platform.width;
  const minX = clamp(finite(platform.minX), 0, maximumAllowedX);
  const maxX = clamp(finite(platform.maxX, maximumAllowedX), minX, maximumAllowedX);
  const speed = clamp(finite(platform.speed), 0, 500);
  let direction = platform.direction === -1 ? -1 : 1;
  let x = clamp(finite(platform.x, minX), minX, maxX) + direction * speed * seconds;
  if (x > maxX) {
    x = maxX - (x - maxX);
    direction = -1;
  } else if (x < minX) {
    x = minX + (minX - x);
    direction = 1;
  }
  return { ...platform, x: clamp(x, minX, maxX), direction, speed, minX, maxX };
}

export function findEmojiBounceLanding({ previousPlayer, nextPlayer, platforms }) {
  if (nextPlayer.velocityY >= 0 || nextPlayer.y >= previousPlayer.y) return null;
  const playerLeft = nextPlayer.x;
  const playerRight = nextPlayer.x + EMOJI_BOUNCE_WORLD.playerWidth;
  return [...platforms]
    .sort((first, second) => second.y - first.y)
    .find((platform) =>
      previousPlayer.y >= platform.y &&
      nextPlayer.y <= platform.y &&
      playerRight > platform.x &&
      playerLeft < platform.x + platform.width
    ) || null;
}

export function advanceEmojiBounceState(state, elapsedMs, random = Math.random) {
  if (state.status !== EMOJI_BOUNCE_STATES.RUNNING ||
    !Number.isFinite(elapsedMs) || elapsedMs <= 0) return state;

  const frameMs = Math.min(elapsedMs, EMOJI_BOUNCE_MAX_FRAME_DELTA_MS);
  const seconds = frameMs / 1000;
  const config = getEmojiBounceDifficulty(state.difficulty);
  const horizontalIntent = Number(Boolean(state.input?.right)) - Number(Boolean(state.input?.left));
  let velocityX = finite(state.player?.velocityX);
  if (horizontalIntent !== 0) {
    velocityX += horizontalIntent * config.acceleration * seconds;
  } else {
    const friction = config.friction * seconds;
    velocityX = Math.abs(velocityX) <= friction ? 0 : velocityX - Math.sign(velocityX) * friction;
  }
  velocityX = clamp(velocityX, -config.maxHorizontalSpeed, config.maxHorizontalSpeed);

  let x = finite(state.player?.x, EMOJI_BOUNCE_WORLD.startX) + velocityX * seconds;
  const maxPlayerX = EMOJI_BOUNCE_WORLD.width - EMOJI_BOUNCE_WORLD.playerWidth;
  if (x <= 0 || x >= maxPlayerX) velocityX = 0;
  x = clamp(x, 0, maxPlayerX);

  const previousY = clamp(finite(state.player?.y, EMOJI_BOUNCE_WORLD.startY),
    -MAX_WORLD_COORDINATE, MAX_WORLD_COORDINATE);
  const previousVelocityY = clamp(finite(state.player?.velocityY), -5000, 5000);
  const velocityY = previousVelocityY - config.gravity * seconds;
  const nextY = clamp(previousY + previousVelocityY * seconds -
    0.5 * config.gravity * seconds * seconds, -MAX_WORLD_COORDINATE, MAX_WORLD_COORDINATE);
  let player = { x, y: nextY, velocityX, velocityY };
  let platforms = (Array.isArray(state.platforms) ? state.platforms : [])
    .filter((platform) => Number.isFinite(platform?.x) && Number.isFinite(platform?.y) &&
      Number.isFinite(platform?.width) && platform.width > 0)
    .map((platform) => movePlatform(platform, seconds));
  const landing = findEmojiBounceLanding({
    previousPlayer: { ...state.player, y: previousY },
    nextPlayer: player,
    platforms,
  });
  let platformsLanded = Math.max(0, Math.floor(finite(state.platformsLanded)));
  let boostLandings = Math.max(0, Math.floor(finite(state.boostLandings)));
  let currentPlatform = state.currentPlatform || "In flight";
  if (landing) {
    const boost = landing.type === "boost";
    player = {
      ...player,
      y: landing.y,
      velocityY: config.bounceVelocity * (boost ? config.boostMultiplier : 1),
    };
    platformsLanded += 1;
    if (boost) boostLandings += 1;
    currentPlatform = boost ? "Boost plate" : landing.type === "moving" ? "Moving bench" : "Training mat";
  }

  const climbedWorldUnits = Math.max(0, player.y - EMOJI_BOUNCE_WORLD.startY);
  const height = Math.max(clamp(finite(state.height), 0, MAX_WORLD_COORDINATE), climbedWorldUnits / 10);
  const cameraY = clamp(Math.max(
    finite(state.cameraY),
    player.y - EMOJI_BOUNCE_WORLD.cameraThreshold
  ), 0, MAX_WORLD_COORDINATE);
  const nextStateBase = {
    ...state,
    player,
    platforms,
    cameraY,
    height,
    score: calculateEmojiBounceScore(height),
    platformsLanded,
    boostLandings,
    currentPlatform,
    elapsedMs: Math.max(0, finite(state.elapsedMs)) + frameMs,
  };

  if (player.y + EMOJI_BOUNCE_WORLD.playerHeight < cameraY - config.recoveryMargin) {
    return finishEmojiBounceGame(nextStateBase);
  }

  platforms = platforms.filter((platform) => platform.y >= cameraY - CLEANUP_MARGIN);
  const generated = generateEmojiBouncePlatforms({
    platforms,
    nextPlatformId: state.nextPlatformId,
    difficulty: state.difficulty,
    height,
    targetY: cameraY + EMOJI_BOUNCE_WORLD.height + GENERATION_BUFFER,
    fallbackY: cameraY + 100,
    random,
  });
  return { ...nextStateBase, ...generated };
}

export function getEmojiBounceRating(score) {
  if (score >= 18000) return "Gym Champion";
  if (score >= 10000) return "Elite Climber";
  if (score >= 5000) return "Strong Climb";
  if (score >= 1800) return "Good Effort";
  return "Keep Training";
}

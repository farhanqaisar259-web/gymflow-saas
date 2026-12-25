export const TARGET_TRAINER_STATES = Object.freeze({
  IDLE: "idle",
  PLAYING: "playing",
  FINISHED: "finished",
});

export const TARGET_TRAINER_DIFFICULTIES = Object.freeze({
  easy: Object.freeze({
    label: "Easy",
    targetSize: 82,
    durationSeconds: 45,
    edgePadding: 24,
    respawnDelayMs: 180,
    scoreMultiplier: 1,
    missPenalty: 25,
  }),
  normal: Object.freeze({
    label: "Normal",
    targetSize: 64,
    durationSeconds: 30,
    edgePadding: 16,
    respawnDelayMs: 110,
    scoreMultiplier: 1.2,
    missPenalty: 40,
  }),
  hard: Object.freeze({
    label: "Hard",
    targetSize: 48,
    durationSeconds: 20,
    edgePadding: 8,
    respawnDelayMs: 60,
    scoreMultiplier: 1.5,
    missPenalty: 55,
  }),
});

export const TARGET_TRAINER_DIFFICULTY_OPTIONS = Object.freeze(
  Object.entries(TARGET_TRAINER_DIFFICULTIES).map(([value, config]) =>
    Object.freeze({ value, label: config.label })
  )
);

export function getTargetTrainerDifficulty(difficulty = "normal") {
  return TARGET_TRAINER_DIFFICULTIES[difficulty] || TARGET_TRAINER_DIFFICULTIES.normal;
}

export function createInitialTargetState(difficulty = "normal") {
  const selectedDifficulty = TARGET_TRAINER_DIFFICULTIES[difficulty] ? difficulty : "normal";
  const config = getTargetTrainerDifficulty(selectedDifficulty);

  return {
    status: TARGET_TRAINER_STATES.IDLE,
    difficulty: selectedDifficulty,
    score: 0,
    hits: 0,
    misses: 0,
    reactionTimes: [],
    target: null,
    remainingMs: config.durationSeconds * 1000,
  };
}

export function startTargetGame(difficulty = "normal", target = null) {
  return {
    ...createInitialTargetState(difficulty),
    status: TARGET_TRAINER_STATES.PLAYING,
    target,
  };
}

function safeRandomValue(random) {
  return Math.min(Math.max(Number(random()) || 0, 0), 0.999999999);
}

export function isTargetPositionValid(position, bounds, targetSize, edgePadding = 0) {
  if (!position || !bounds) return false;
  const width = Number(bounds.width);
  const height = Number(bounds.height);
  const size = Number(targetSize);
  const padding = Math.max(0, Number(edgePadding) || 0);

  if (![position.x, position.y, width, height, size].every(Number.isFinite)) return false;
  if (size <= 0 || width < size + padding * 2 || height < size + padding * 2) return false;

  return position.x >= padding &&
    position.y >= padding &&
    position.x + size <= width - padding &&
    position.y + size <= height - padding;
}

export function generateTargetPosition(
  bounds,
  targetSize,
  edgePadding = 0,
  random = Math.random,
  previousPosition = null
) {
  const width = Number(bounds?.width);
  const height = Number(bounds?.height);
  const size = Number(targetSize);
  const requestedPadding = Math.max(0, Number(edgePadding) || 0);

  if (![width, height, size].every(Number.isFinite) || size <= 0 || width < size || height < size) {
    return null;
  }

  const padding = Math.min(
    requestedPadding,
    Math.max(0, (width - size) / 2),
    Math.max(0, (height - size) / 2)
  );
  const maxX = width - size - padding;
  const maxY = height - size - padding;
  const position = {
    x: Math.round(padding + safeRandomValue(random) * (maxX - padding)),
    y: Math.round(padding + safeRandomValue(random) * (maxY - padding)),
  };

  if (previousPosition && position.x === previousPosition.x && position.y === previousPosition.y) {
    if (maxX > padding) position.x = position.x === Math.round(padding) ? Math.round(maxX) : Math.round(padding);
    else if (maxY > padding) position.y = position.y === Math.round(padding) ? Math.round(maxY) : Math.round(padding);
  }

  return position;
}

export function calculateTargetAccuracy(hits, misses) {
  const safeHits = Math.max(0, Number(hits) || 0);
  const safeMisses = Math.max(0, Number(misses) || 0);
  const attempts = safeHits + safeMisses;
  if (attempts === 0) return 0;
  return Math.min(100, Math.max(0, (safeHits / attempts) * 100));
}

export function calculateTargetHitScore(reactionTime, accuracy, config) {
  if (!Number.isFinite(reactionTime) || reactionTime < 0) return 0;
  const safeAccuracy = Math.min(100, Math.max(0, Number(accuracy) || 0));
  const speedPoints = Math.max(100, 1000 - Math.max(0, reactionTime - 150) * 1.8);
  const accuracyFactor = 0.7 + safeAccuracy / 100 * 0.3;
  const multiplier = Math.max(0, Number(config?.scoreMultiplier) || 0);
  return Math.max(0, Math.round(speedPoints * accuracyFactor * multiplier));
}

export function handleTargetHit(state, reactionTime, nextTarget = null) {
  if (state.status !== TARGET_TRAINER_STATES.PLAYING) return state;
  const config = getTargetTrainerDifficulty(state.difficulty);
  const hits = state.hits + 1;
  const accuracy = calculateTargetAccuracy(hits, state.misses);
  const points = calculateTargetHitScore(reactionTime, accuracy, config);

  return {
    ...state,
    score: Math.max(0, state.score + points),
    hits,
    reactionTimes: [...state.reactionTimes, Math.max(0, Math.round(reactionTime))],
    target: nextTarget,
  };
}

export function handleTargetMiss(state) {
  if (state.status !== TARGET_TRAINER_STATES.PLAYING) return state;
  const config = getTargetTrainerDifficulty(state.difficulty);

  return {
    ...state,
    score: Math.max(0, state.score - config.missPenalty),
    misses: state.misses + 1,
  };
}

export function calculateTargetStatistics(state) {
  const reactionTimes = state.reactionTimes.filter(
    (reactionTime) => Number.isFinite(reactionTime) && reactionTime >= 0
  );

  return {
    score: Math.max(0, Number(state.score) || 0),
    hits: Math.max(0, Number(state.hits) || 0),
    misses: Math.max(0, Number(state.misses) || 0),
    accuracy: calculateTargetAccuracy(state.hits, state.misses),
    fastestReaction: reactionTimes.length > 0 ? Math.min(...reactionTimes) : null,
    slowestReaction: reactionTimes.length > 0 ? Math.max(...reactionTimes) : null,
    averageReaction: reactionTimes.length > 0
      ? Math.round(reactionTimes.reduce((total, time) => total + time, 0) / reactionTimes.length)
      : null,
  };
}

export function updateTargetTime(state, elapsedMs) {
  if (state.status !== TARGET_TRAINER_STATES.PLAYING) return state;
  const config = getTargetTrainerDifficulty(state.difficulty);
  const remainingMs = Math.max(0, config.durationSeconds * 1000 - Math.max(0, Number(elapsedMs) || 0));

  if (remainingMs === 0) {
    return {
      ...state,
      status: TARGET_TRAINER_STATES.FINISHED,
      remainingMs: 0,
      target: null,
    };
  }

  return { ...state, remainingMs };
}

export function getTargetTrainerRating(statistics) {
  if (!statistics || statistics.hits <= 0) return "Keep Practicing";
  const averagePoints = statistics.score / statistics.hits;

  if (statistics.accuracy >= 95 && statistics.averageReaction <= 350 && averagePoints >= 500) {
    return "Target Master";
  }
  if (statistics.accuracy >= 85 && statistics.averageReaction <= 500 && averagePoints >= 350) {
    return "Excellent";
  }
  if (statistics.accuracy >= 70 && statistics.averageReaction <= 700) return "Great";
  if (statistics.accuracy >= 50) return "Good";
  return "Keep Practicing";
}

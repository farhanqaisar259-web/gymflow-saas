export const REACTION_STATES = Object.freeze({
  IDLE: "idle",
  WAITING: "waiting",
  TARGET: "target",
  RESULT: "result",
  FINISHED: "finished",
  FALSE_START: "falseStart",
});

export const REACTION_DIFFICULTIES = Object.freeze({
  easy: Object.freeze({
    label: "Easy",
    minDelay: 1600,
    maxDelay: 2800,
    targetSize: 176,
    rounds: 5,
  }),
  normal: Object.freeze({
    label: "Normal",
    minDelay: 1000,
    maxDelay: 3000,
    targetSize: 148,
    rounds: 5,
  }),
  hard: Object.freeze({
    label: "Hard",
    minDelay: 700,
    maxDelay: 3400,
    targetSize: 120,
    rounds: 5,
  }),
});

export const DIFFICULTY_OPTIONS = Object.freeze(
  Object.entries(REACTION_DIFFICULTIES).map(([value, config]) =>
    Object.freeze({ value, label: config.label })
  )
);

export function getDifficultyConfig(difficulty = "normal") {
  return REACTION_DIFFICULTIES[difficulty] || REACTION_DIFFICULTIES.normal;
}

export function generateRandomDelay(config, random = Math.random) {
  const randomValue = Math.min(Math.max(Number(random()) || 0, 0), 1);
  return Math.round(config.minDelay + (config.maxDelay - config.minDelay) * randomValue);
}

export function calculateRoundScore(reactionTime, isFalseStart = false) {
  if (isFalseStart || !Number.isFinite(reactionTime) || reactionTime < 0) return 0;

  // A 150 ms reaction earns 1,000 points. Each additional millisecond costs
  // 2.5 points, with 100 points retained for any valid reaction.
  return Math.max(100, Math.min(1000, Math.round(1000 - (reactionTime - 150) * 2.5)));
}

export function calculateReactionStatistics(roundResults = []) {
  const successfulResults = roundResults.filter(
    (result) => !result.falseStart && Number.isFinite(result.reactionTime)
  );
  const reactionTimes = successfulResults.map((result) => result.reactionTime);
  const totalScore = roundResults.reduce(
    (total, result) => total + Math.max(0, Number(result.score) || 0),
    0
  );

  if (reactionTimes.length === 0) {
    return {
      reactionTimes: [],
      successfulReactions: 0,
      falseStarts: roundResults.filter((result) => result.falseStart).length,
      fastestReaction: null,
      slowestReaction: null,
      averageReaction: null,
      totalScore,
    };
  }

  return {
    reactionTimes,
    successfulReactions: reactionTimes.length,
    falseStarts: roundResults.filter((result) => result.falseStart).length,
    fastestReaction: Math.min(...reactionTimes),
    slowestReaction: Math.max(...reactionTimes),
    averageReaction: Math.round(
      reactionTimes.reduce((total, reactionTime) => total + reactionTime, 0) /
        reactionTimes.length
    ),
    totalScore,
  };
}

export function getPerformanceRating(averageReaction) {
  if (!Number.isFinite(averageReaction)) return "Keep Training";
  if (averageReaction <= 220) return "Lightning Fast";
  if (averageReaction <= 280) return "Very Fast";
  if (averageReaction <= 350) return "Fast";
  if (averageReaction <= 450) return "Average";
  return "Keep Training";
}

export function getRoundProgress(currentRound, totalRounds) {
  if (currentRound >= totalRounds) {
    return { round: totalRounds, finished: true };
  }

  return { round: currentRound + 1, finished: false };
}

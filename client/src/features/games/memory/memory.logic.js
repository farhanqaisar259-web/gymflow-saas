export const MEMORY_STATES = Object.freeze({
  IDLE: "idle",
  PLAYING: "playing",
  RESOLVING: "resolving",
  FINISHED: "finished",
});

export const CARD_STATES = Object.freeze({
  HIDDEN: "hidden",
  REVEALED: "revealed",
  MATCHED: "matched",
});

export const MEMORY_DIFFICULTIES = Object.freeze({
  easy: Object.freeze({ label: "Easy", pairs: 4, columns: 4 }),
  normal: Object.freeze({ label: "Normal", pairs: 6, columns: 4 }),
  hard: Object.freeze({ label: "Hard", pairs: 8, columns: 4 }),
});

export const MEMORY_DIFFICULTY_OPTIONS = Object.freeze(
  Object.entries(MEMORY_DIFFICULTIES).map(([value, config]) =>
    Object.freeze({ value, label: config.label })
  )
);

export const MEMORY_SYMBOLS = Object.freeze([
  Object.freeze({ id: "dumbbell", label: "Dumbbell", glyph: "🏋" }),
  Object.freeze({ id: "water", label: "Water bottle", glyph: "💧" }),
  Object.freeze({ id: "shoe", label: "Running shoe", glyph: "👟" }),
  Object.freeze({ id: "stopwatch", label: "Stopwatch", glyph: "⏱" }),
  Object.freeze({ id: "heart", label: "Heart", glyph: "♥" }),
  Object.freeze({ id: "lightning", label: "Lightning", glyph: "⚡" }),
  Object.freeze({ id: "target", label: "Target", glyph: "◎" }),
  Object.freeze({ id: "trophy", label: "Trophy", glyph: "🏆" }),
]);

export function getMemoryDifficultyConfig(difficulty = "normal") {
  return MEMORY_DIFFICULTIES[difficulty] || MEMORY_DIFFICULTIES.normal;
}

export function createCardPairs(pairCount, symbols = MEMORY_SYMBOLS) {
  const safePairCount = Math.max(0, Math.min(Math.floor(pairCount), symbols.length));

  return symbols.slice(0, safePairCount).flatMap((symbol) => [
    {
      id: `${symbol.id}-a`,
      symbolId: symbol.id,
      label: symbol.label,
      glyph: symbol.glyph,
      state: CARD_STATES.HIDDEN,
    },
    {
      id: `${symbol.id}-b`,
      symbolId: symbol.id,
      label: symbol.label,
      glyph: symbol.glyph,
      state: CARD_STATES.HIDDEN,
    },
  ]);
}

export function shuffleCards(cards, random = Math.random) {
  const shuffled = cards.map((card) => ({ ...card }));

  for (let index = shuffled.length - 1; index > 0; index -= 1) {
    const randomValue = Math.min(Math.max(Number(random()) || 0, 0), 0.999999999);
    const swapIndex = Math.floor(randomValue * (index + 1));
    [shuffled[index], shuffled[swapIndex]] = [shuffled[swapIndex], shuffled[index]];
  }

  return shuffled;
}

export function createMemoryDeck(config, random = Math.random) {
  return shuffleCards(createCardPairs(config.pairs), random);
}

function rejectedSelection(cards, selectedIds) {
  return {
    cards,
    selectedIds,
    accepted: false,
    moveCompleted: false,
    pairMatched: false,
    resolving: selectedIds.length === 2,
  };
}

export function selectMemoryCard(cards, selectedIds, cardId, isResolving = false) {
  if (isResolving || selectedIds.length >= 2) {
    return rejectedSelection(cards, selectedIds);
  }

  const selectedCard = cards.find((card) => card.id === cardId);
  if (!selectedCard || selectedCard.state !== CARD_STATES.HIDDEN) {
    return rejectedSelection(cards, selectedIds);
  }

  const nextSelectedIds = [...selectedIds, cardId];
  let nextCards = cards.map((card) =>
    card.id === cardId ? { ...card, state: CARD_STATES.REVEALED } : card
  );

  if (nextSelectedIds.length === 1) {
    return {
      cards: nextCards,
      selectedIds: nextSelectedIds,
      accepted: true,
      moveCompleted: false,
      pairMatched: false,
      resolving: false,
    };
  }

  const firstCard = nextCards.find((card) => card.id === nextSelectedIds[0]);
  const pairMatched = firstCard.symbolId === selectedCard.symbolId;

  if (pairMatched) {
    nextCards = nextCards.map((card) =>
      nextSelectedIds.includes(card.id) ? { ...card, state: CARD_STATES.MATCHED } : card
    );
  }

  return {
    cards: nextCards,
    selectedIds: pairMatched ? [] : nextSelectedIds,
    accepted: true,
    moveCompleted: true,
    pairMatched,
    resolving: !pairMatched,
  };
}

export function hideUnmatchedCards(cards, selectedIds) {
  return cards.map((card) =>
    selectedIds.includes(card.id) && card.state === CARD_STATES.REVEALED
      ? { ...card, state: CARD_STATES.HIDDEN }
      : card
  );
}

export function isMemoryComplete(cards) {
  return cards.length > 0 && cards.every((card) => card.state === CARD_STATES.MATCHED);
}

export function calculateMemoryScore(pairCount, moves, elapsedSeconds) {
  const safePairs = Math.max(0, Number(pairCount) || 0);
  const safeMoves = Math.max(safePairs, Number(moves) || 0);
  const safeSeconds = Math.max(0, Number(elapsedSeconds) || 0);
  const extraMoves = Math.max(0, safeMoves - safePairs);
  const completionPoints = safePairs > 0 ? 1000 : 0;
  const movePoints = Math.max(0, safePairs * 500 - extraMoves * 150);
  const timePoints = Math.max(0, safePairs * 250 - safeSeconds * 10);

  return Math.max(0, Math.round(completionPoints + movePoints + timePoints));
}

export function calculateMemoryStatistics(cards, moves, elapsedSeconds) {
  const totalPairs = cards.length / 2;
  const matches = cards.filter((card) => card.state === CARD_STATES.MATCHED).length / 2;

  return {
    elapsedSeconds: Math.max(0, Math.floor(Number(elapsedSeconds) || 0)),
    moves: Math.max(0, Math.floor(Number(moves) || 0)),
    matches,
    totalPairs,
    remainingPairs: Math.max(0, totalPairs - matches),
  };
}

export function getMemoryRating(pairCount, moves) {
  if (!Number.isFinite(pairCount) || pairCount <= 0 || !Number.isFinite(moves) || moves <= 0) {
    return "Keep Practicing";
  }

  const efficiency = (pairCount / moves) * 100;
  if (efficiency >= 95) return "Memory Master";
  if (efficiency >= 80) return "Excellent";
  if (efficiency >= 65) return "Great";
  if (efficiency >= 50) return "Good";
  return "Keep Practicing";
}

export function formatElapsedTime(elapsedSeconds) {
  const totalSeconds = Math.max(0, Math.floor(Number(elapsedSeconds) || 0));
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`;
}

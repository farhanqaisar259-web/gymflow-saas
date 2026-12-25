import test from "node:test";
import assert from "node:assert/strict";
import {
  CARD_STATES,
  MEMORY_DIFFICULTIES,
  calculateMemoryScore,
  calculateMemoryStatistics,
  createCardPairs,
  createMemoryDeck,
  formatElapsedTime,
  getMemoryRating,
  hideUnmatchedCards,
  isMemoryComplete,
  selectMemoryCard,
  shuffleCards,
} from "../src/features/games/memory/memory.logic.js";

test("memory difficulties provide valid 4, 6, and 8-pair boards", () => {
  assert.equal(MEMORY_DIFFICULTIES.easy.pairs, 4);
  assert.equal(MEMORY_DIFFICULTIES.normal.pairs, 6);
  assert.equal(MEMORY_DIFFICULTIES.hard.pairs, 8);
  for (const config of Object.values(MEMORY_DIFFICULTIES)) {
    assert.ok(config.pairs > 0);
    assert.ok(config.columns > 0);
    assert.equal((config.pairs * 2) % config.columns, 0);
  }
});

test("pair generation creates unique cards with exactly two of every identity", () => {
  for (const pairCount of [4, 6, 8]) {
    const cards = createCardPairs(pairCount);
    assert.equal(cards.length, pairCount * 2);
    assert.equal(new Set(cards.map((card) => card.id)).size, cards.length);

    const identityCounts = Object.groupBy(cards, (card) => card.symbolId);
    assert.equal(Object.keys(identityCounts).length, pairCount);
    assert.ok(Object.values(identityCounts).every((matches) => matches.length === 2));
    assert.ok(cards.every((card) => card.state === CARD_STATES.HIDDEN));
  }
});

test("shuffle retains cards, does not mutate input, and accepts deterministic randomness", () => {
  const cards = createCardPairs(4);
  const originalIds = cards.map((card) => card.id);
  const first = shuffleCards(cards, () => 0);
  const second = shuffleCards(cards, () => 0);
  const alternate = shuffleCards(cards, () => 0.999);

  assert.deepEqual(first, second);
  assert.deepEqual(cards.map((card) => card.id), originalIds);
  assert.deepEqual(first.map((card) => card.id).toSorted(), originalIds.toSorted());
  assert.notDeepEqual(first.map((card) => card.id), alternate.map((card) => card.id));
  assert.notEqual(first[0], cards.find((card) => card.id === first[0].id));
});

test("fresh decks can use different injected shuffle sequences", () => {
  const config = MEMORY_DIFFICULTIES.normal;
  const first = createMemoryDeck(config, () => 0).map((card) => card.id);
  const second = createMemoryDeck(config, () => 0.75).map((card) => card.id);
  assert.notDeepEqual(first, second);
});

test("selection reveals the first card without recording a move", () => {
  const cards = createCardPairs(2);
  const result = selectMemoryCard(cards, [], cards[0].id);
  assert.equal(result.accepted, true);
  assert.equal(result.moveCompleted, false);
  assert.deepEqual(result.selectedIds, [cards[0].id]);
  assert.equal(result.cards[0].state, CARD_STATES.REVEALED);
});

test("matching second selection records one move and matches both cards", () => {
  const cards = createCardPairs(2);
  const first = selectMemoryCard(cards, [], "dumbbell-a");
  const second = selectMemoryCard(first.cards, first.selectedIds, "dumbbell-b");
  assert.equal(second.moveCompleted, true);
  assert.equal(second.pairMatched, true);
  assert.equal(second.resolving, false);
  assert.deepEqual(second.selectedIds, []);
  assert.equal(
    second.cards.filter((card) => card.state === CARD_STATES.MATCHED).length,
    2
  );
});

test("non-matching cards remain revealed until they are hidden", () => {
  const cards = createCardPairs(2);
  const first = selectMemoryCard(cards, [], "dumbbell-a");
  const second = selectMemoryCard(first.cards, first.selectedIds, "water-a");
  assert.equal(second.moveCompleted, true);
  assert.equal(second.pairMatched, false);
  assert.equal(second.resolving, true);
  assert.equal(
    second.cards.filter((card) => card.state === CARD_STATES.REVEALED).length,
    2
  );

  const hidden = hideUnmatchedCards(second.cards, second.selectedIds);
  assert.equal(hidden.filter((card) => card.state === CARD_STATES.REVEALED).length, 0);
});

test("same, matched, and third-card selections are rejected without moves", () => {
  const cards = createCardPairs(2);
  const first = selectMemoryCard(cards, [], "dumbbell-a");
  const repeated = selectMemoryCard(first.cards, first.selectedIds, "dumbbell-a");
  assert.equal(repeated.accepted, false);
  assert.equal(repeated.moveCompleted, false);

  const matched = selectMemoryCard(first.cards, first.selectedIds, "dumbbell-b");
  const matchedAgain = selectMemoryCard(matched.cards, [], "dumbbell-a");
  assert.equal(matchedAgain.accepted, false);

  const mismatchFirst = selectMemoryCard(cards, [], "dumbbell-a");
  const mismatch = selectMemoryCard(mismatchFirst.cards, mismatchFirst.selectedIds, "water-a");
  const third = selectMemoryCard(mismatch.cards, mismatch.selectedIds, "water-b", true);
  assert.equal(third.accepted, false);
  assert.equal(third.moveCompleted, false);
  assert.equal(third.cards, mismatch.cards);
});

test("completion remains false until every pair is matched", () => {
  const cards = createCardPairs(2);
  const firstPairFirst = selectMemoryCard(cards, [], "dumbbell-a");
  const firstPair = selectMemoryCard(
    firstPairFirst.cards,
    firstPairFirst.selectedIds,
    "dumbbell-b"
  );
  assert.equal(isMemoryComplete(firstPair.cards), false);

  const secondPairFirst = selectMemoryCard(firstPair.cards, [], "water-a");
  const complete = selectMemoryCard(
    secondPairFirst.cards,
    secondPairFirst.selectedIds,
    "water-b"
  );
  assert.equal(isMemoryComplete(complete.cards), true);
});

test("scoring rewards move and time efficiency and stays deterministic", () => {
  const efficient = calculateMemoryScore(6, 8, 40);
  assert.ok(efficient > calculateMemoryScore(6, 12, 40));
  assert.ok(efficient > calculateMemoryScore(6, 8, 80));
  assert.equal(calculateMemoryScore(6, 8, 40), efficient);
  assert.equal(calculateMemoryScore(6, 999, 9999), 1000);
  assert.ok(calculateMemoryScore(0, -1, -1) >= 0);
});

test("statistics report elapsed time, moves, matches, and remaining pairs", () => {
  const cards = createCardPairs(2).map((card) =>
    card.symbolId === "dumbbell" ? { ...card, state: CARD_STATES.MATCHED } : card
  );
  assert.deepEqual(calculateMemoryStatistics(cards, 3, 17.9), {
    elapsedSeconds: 17,
    moves: 3,
    matches: 1,
    totalPairs: 2,
    remainingPairs: 1,
  });
  assert.equal(formatElapsedTime(37), "00:37");
  assert.equal(formatElapsedTime(125), "02:05");
});

test("memory rating boundaries are stable", () => {
  assert.equal(getMemoryRating(0, 0), "Keep Practicing");
  assert.equal(getMemoryRating(20, 21), "Memory Master");
  assert.equal(getMemoryRating(4, 5), "Excellent");
  assert.equal(getMemoryRating(13, 20), "Great");
  assert.equal(getMemoryRating(5, 10), "Good");
  assert.equal(getMemoryRating(4, 9), "Keep Practicing");
});

test("a restart during resolution can discard the old pair and create a clean deck", () => {
  const cards = createCardPairs(2);
  const first = selectMemoryCard(cards, [], "dumbbell-a");
  const mismatch = selectMemoryCard(first.cards, first.selectedIds, "water-a");
  assert.equal(mismatch.resolving, true);

  const restarted = createMemoryDeck(MEMORY_DIFFICULTIES.easy, () => 0.5);
  assert.equal(restarted.length, 8);
  assert.ok(restarted.every((card) => card.state === CARD_STATES.HIDDEN));
  assert.equal(calculateMemoryStatistics(restarted, 0, 0).matches, 0);
});

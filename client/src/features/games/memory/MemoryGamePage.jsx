import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import Button from "../../../components/ui/Button.jsx";
import DifficultySelector from "../components/DifficultySelector.jsx";
import GameResultPanel from "../components/GameResultPanel.jsx";
import GameShell from "../components/GameShell.jsx";
import GameStats from "../components/GameStats.jsx";
import { findGame } from "../gameCatalog.js";
import { useGameResultSubmission } from "../useGameResultSubmission.js";
import {
  CARD_STATES,
  MEMORY_DIFFICULTY_OPTIONS,
  MEMORY_STATES,
  calculateMemoryScore,
  calculateMemoryStatistics,
  createMemoryDeck,
  formatElapsedTime,
  getMemoryDifficultyConfig,
  getMemoryRating,
  hideUnmatchedCards,
  isMemoryComplete,
  selectMemoryCard,
} from "./memory.logic.js";

const MISMATCH_PAUSE_MS = 850;

function currentTime() {
  return typeof performance !== "undefined" && typeof performance.now === "function"
    ? performance.now()
    : Date.now();
}

function getCardLabel(card) {
  if (card.state === CARD_STATES.MATCHED) return `Matched ${card.label} card`;
  if (card.state === CARD_STATES.REVEALED) return `Revealed ${card.label} card`;
  return "Hidden card";
}

function MemoryGamePage() {
  const game = findGame("memory");
  const { beginGameRun, submitCompletedResult } = useGameResultSubmission();
  const [difficulty, setDifficulty] = useState("normal");
  const [gameState, setGameState] = useState(MEMORY_STATES.IDLE);
  const [cards, setCards] = useState([]);
  const [moves, setMoves] = useState(0);
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const [feedback, setFeedback] = useState("Choose a card to begin.");
  const mismatchTimerRef = useRef(null);
  const clockTimerRef = useRef(null);
  const startTimeRef = useRef(null);
  const runIdRef = useRef(0);
  const cardsRef = useRef([]);
  const selectedIdsRef = useRef([]);
  const movesRef = useRef(0);
  const resolvingRef = useRef(false);
  const persistenceRunRef = useRef(null);

  const config = getMemoryDifficultyConfig(difficulty);
  const statistics = useMemo(
    () => calculateMemoryStatistics(cards, moves, elapsedSeconds),
    [cards, elapsedSeconds, moves]
  );
  const score = calculateMemoryScore(config.pairs, moves, elapsedSeconds);
  const isActive = [MEMORY_STATES.PLAYING, MEMORY_STATES.RESOLVING].includes(gameState);

  const clearMismatchTimer = useCallback(() => {
    if (mismatchTimerRef.current !== null) {
      clearTimeout(mismatchTimerRef.current);
      mismatchTimerRef.current = null;
    }
  }, []);

  const clearClockTimer = useCallback(() => {
    if (clockTimerRef.current !== null) {
      clearInterval(clockTimerRef.current);
      clockTimerRef.current = null;
    }
  }, []);

  const resetSession = useCallback(() => {
    clearMismatchTimer();
    clearClockTimer();
    runIdRef.current += 1;
    startTimeRef.current = null;
    cardsRef.current = [];
    selectedIdsRef.current = [];
    movesRef.current = 0;
    resolvingRef.current = false;
    setCards([]);
    setMoves(0);
    setElapsedSeconds(0);
    setFeedback("Choose a card to begin.");
  }, [clearClockTimer, clearMismatchTimer]);

  const startGame = useCallback(() => {
    resetSession();
    persistenceRunRef.current = beginGameRun();
    const nextCards = createMemoryDeck(getMemoryDifficultyConfig(difficulty));
    cardsRef.current = nextCards;
    startTimeRef.current = currentTime();
    setCards(nextCards);
    setGameState(MEMORY_STATES.PLAYING);
  }, [beginGameRun, difficulty, resetSession]);

  const changeDifficulty = useCallback((nextDifficulty) => {
    resetSession();
    setDifficulty(nextDifficulty);
    setGameState(MEMORY_STATES.IDLE);
  }, [resetSession]);

  useEffect(() => {
    if (!isActive) return undefined;

    const activeRunId = runIdRef.current;
    const updateElapsedTime = () => {
      if (runIdRef.current !== activeRunId || startTimeRef.current === null) return;
      setElapsedSeconds(Math.floor((currentTime() - startTimeRef.current) / 1000));
    };

    updateElapsedTime();
    clockTimerRef.current = setInterval(updateElapsedTime, 250);
    return clearClockTimer;
  }, [clearClockTimer, isActive]);

  useEffect(() => () => {
    runIdRef.current += 1;
    clearMismatchTimer();
    clearClockTimer();
  }, [clearClockTimer, clearMismatchTimer]);

  useEffect(() => {
    if (gameState !== MEMORY_STATES.FINISHED || !persistenceRunRef.current) return;
    void submitCompletedResult(persistenceRunRef.current, {
      game: "memory",
      difficulty,
      score,
      durationMs: elapsedSeconds * 1000,
      metrics: {
        moves,
        pairs: config.pairs,
        matchedPairs: statistics.matches,
      },
    });
  }, [config.pairs, difficulty, elapsedSeconds, gameState, moves, score, statistics.matches, submitCompletedResult]);

  const selectCard = useCallback((cardId) => {
    if (resolvingRef.current) return;

    const selection = selectMemoryCard(
      cardsRef.current,
      selectedIdsRef.current,
      cardId,
      resolvingRef.current
    );
    if (!selection.accepted) return;

    cardsRef.current = selection.cards;
    selectedIdsRef.current = selection.selectedIds;
    setCards(selection.cards);

    if (!selection.moveCompleted) {
      setFeedback("One card revealed. Find its match.");
      return;
    }

    const nextMoves = movesRef.current + 1;
    movesRef.current = nextMoves;
    setMoves(nextMoves);

    if (selection.pairMatched) {
      const matchedCard = selection.cards.find((card) => card.id === cardId);
      setFeedback(`${matchedCard.label} pair matched!`);
      if (isMemoryComplete(selection.cards)) {
        resolvingRef.current = true;
        const finalElapsed = Math.floor((currentTime() - startTimeRef.current) / 1000);
        setElapsedSeconds(finalElapsed);
        setGameState(MEMORY_STATES.FINISHED);
      }
      return;
    }

    resolvingRef.current = true;
    setFeedback("No match. Remember these cards.");
    setGameState(MEMORY_STATES.RESOLVING);
    const activeRunId = runIdRef.current;
    const cardsToHide = selection.selectedIds;
    mismatchTimerRef.current = setTimeout(() => {
      if (runIdRef.current !== activeRunId) return;
      mismatchTimerRef.current = null;
      const hiddenCards = hideUnmatchedCards(cardsRef.current, cardsToHide);
      cardsRef.current = hiddenCards;
      selectedIdsRef.current = [];
      resolvingRef.current = false;
      setCards(hiddenCards);
      setFeedback("Choose a card.");
      setGameState(MEMORY_STATES.PLAYING);
    }, MISMATCH_PAUSE_MS);
  }, []);

  const liveStats = [
    { label: "Time", value: formatElapsedTime(elapsedSeconds) },
    { label: "Moves", value: moves },
    { label: "Matches", value: `${statistics.matches} / ${config.pairs}` },
    { label: "Score", value: score.toLocaleString() },
  ];

  const finalStats = [
    { label: "Score", value: score.toLocaleString() },
    { label: "Time", value: formatElapsedTime(elapsedSeconds) },
    { label: "Moves", value: moves },
    { label: "Pairs", value: `${statistics.matches} / ${config.pairs}` },
    { label: "Remaining", value: statistics.remainingPairs },
  ];

  return (
    <GameShell game={game}>
      <div className="memory-game">
        <section className="memory-settings panel">
          <div>
            <span className="eyebrow">Card-matching challenge</span>
            <p>Match every GymFlow pair using as few moves as possible.</p>
          </div>
          <DifficultySelector
            disabled={isActive}
            onChange={changeDifficulty}
            options={MEMORY_DIFFICULTY_OPTIONS}
            value={difficulty}
          />
        </section>

        {gameState === MEMORY_STATES.IDLE && (
          <section className="memory-start panel">
            <span className="memory-start__pairs">{config.pairs} pairs · {config.pairs * 2} cards</span>
            <h2>Match all the pairs</h2>
            <p>Remember their positions and clear the board using as few moves—and as little time—as possible.</p>
            <Button aria-label={`Start ${config.label} Memory Challenge`} onClick={startGame}>
              Start Game
            </Button>
          </section>
        )}

        {isActive && (
          <section aria-label="Memory Challenge game" className="memory-session">
            <GameStats items={liveStats} label="Current memory game statistics" />
            <p aria-live="polite" className="memory-feedback">{feedback}</p>
            <div
              aria-busy={gameState === MEMORY_STATES.RESOLVING}
              aria-label={`${config.label} memory board`}
              className={`memory-board memory-board--${difficulty}`}
              style={{ "--memory-columns": config.columns }}
            >
              {cards.map((card) => {
                const isVisible = card.state !== CARD_STATES.HIDDEN;
                const isMatched = card.state === CARD_STATES.MATCHED;
                return (
                  <button
                    aria-label={getCardLabel(card)}
                    aria-pressed={isVisible}
                    className={`memory-card memory-card--${card.state}`}
                    disabled={gameState === MEMORY_STATES.RESOLVING || isVisible}
                    key={card.id}
                    onClick={() => selectCard(card.id)}
                    type="button"
                  >
                    <span className="memory-card__inner">
                      <span aria-hidden="true" className="memory-card__back">
                        <span>GF</span>
                      </span>
                      <span aria-hidden="true" className="memory-card__face">
                        <span className="memory-card__glyph">{card.glyph}</span>
                        <small>{card.label}</small>
                        {isMatched && <span className="memory-card__check">✓</span>}
                      </span>
                    </span>
                  </button>
                );
              })}
            </div>
          </section>
        )}

        {gameState === MEMORY_STATES.FINISHED && (
          <GameResultPanel
            actions={(
              <>
                <Button onClick={startGame}>Play Again</Button>
                <Link className="button button--secondary" to="/games">Back to Games</Link>
              </>
            )}
            message={(
              <span className="memory-performance">
                <span>Efficiency</span>
                <strong>{getMemoryRating(config.pairs, moves)}</strong>
                <small>Game rating only — not a scientific memory assessment.</small>
              </span>
            )}
            stats={finalStats}
            title="Memory Challenge Complete!"
          />
        )}
      </div>
    </GameShell>
  );
}

export default MemoryGamePage;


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
  DIFFICULTY_OPTIONS,
  REACTION_STATES,
  calculateReactionStatistics,
  calculateRoundScore,
  generateRandomDelay,
  getDifficultyConfig,
  getPerformanceRating,
  getRoundProgress,
} from "./reaction.logic.js";

const RESULT_PAUSE_MS = 1100;

function currentTime() {
  return typeof performance !== "undefined" && typeof performance.now === "function"
    ? performance.now()
    : Date.now();
}

function formatReaction(reactionTime) {
  return Number.isFinite(reactionTime) ? `${reactionTime} ms` : "—";
}

function ReactionGamePage() {
  const game = findGame("reaction");
  const { beginGameRun, submitCompletedResult } = useGameResultSubmission();
  const [difficulty, setDifficulty] = useState("normal");
  const [gameState, setGameState] = useState(REACTION_STATES.IDLE);
  const [currentRound, setCurrentRound] = useState(1);
  const [roundResults, setRoundResults] = useState([]);
  const timerRef = useRef(null);
  const runIdRef = useRef(0);
  const targetShownAtRef = useRef(null);
  const roundResolvedRef = useRef(false);
  const persistenceRunRef = useRef(null);

  const config = getDifficultyConfig(difficulty);
  const statistics = useMemo(
    () => calculateReactionStatistics(roundResults),
    [roundResults]
  );
  const latestResult = roundResults.at(-1);
  const isPlaying = [
    REACTION_STATES.WAITING,
    REACTION_STATES.TARGET,
    REACTION_STATES.RESULT,
    REACTION_STATES.FALSE_START,
  ].includes(gameState);

  const clearPendingTimer = useCallback(() => {
    if (timerRef.current !== null) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  }, []);

  const startGame = useCallback(() => {
    clearPendingTimer();
    runIdRef.current += 1;
    targetShownAtRef.current = null;
    roundResolvedRef.current = false;
    persistenceRunRef.current = beginGameRun();
    setRoundResults([]);
    setCurrentRound(1);
    setGameState(REACTION_STATES.WAITING);
  }, [beginGameRun, clearPendingTimer]);

  const changeDifficulty = useCallback((nextDifficulty) => {
    clearPendingTimer();
    runIdRef.current += 1;
    targetShownAtRef.current = null;
    roundResolvedRef.current = false;
    setDifficulty(nextDifficulty);
    setRoundResults([]);
    setCurrentRound(1);
    setGameState(REACTION_STATES.IDLE);
  }, [clearPendingTimer]);

  useEffect(() => {
    if (gameState !== REACTION_STATES.WAITING) return undefined;

    const activeRunId = runIdRef.current;
    const delay = generateRandomDelay(config);
    roundResolvedRef.current = false;
    timerRef.current = setTimeout(() => {
      if (runIdRef.current !== activeRunId || roundResolvedRef.current) return;
      timerRef.current = null;
      targetShownAtRef.current = currentTime();
      setGameState(REACTION_STATES.TARGET);
    }, delay);

    return clearPendingTimer;
  }, [clearPendingTimer, config, currentRound, gameState]);

  useEffect(() => {
    if (![REACTION_STATES.RESULT, REACTION_STATES.FALSE_START].includes(gameState)) {
      return undefined;
    }

    const activeRunId = runIdRef.current;
    timerRef.current = setTimeout(() => {
      if (runIdRef.current !== activeRunId) return;
      timerRef.current = null;
      const progress = getRoundProgress(currentRound, config.rounds);
      if (progress.finished) {
        setGameState(REACTION_STATES.FINISHED);
        return;
      }

      targetShownAtRef.current = null;
      roundResolvedRef.current = false;
      setCurrentRound(progress.round);
      setGameState(REACTION_STATES.WAITING);
    }, RESULT_PAUSE_MS);

    return clearPendingTimer;
  }, [clearPendingTimer, config.rounds, currentRound, gameState]);

  useEffect(() => () => {
    runIdRef.current += 1;
    clearPendingTimer();
  }, [clearPendingTimer]);

  useEffect(() => {
    if (gameState !== REACTION_STATES.FINISHED || !persistenceRunRef.current) return;
    const run = persistenceRunRef.current;
    void submitCompletedResult(run, {
      game: "reaction",
      difficulty,
      score: statistics.totalScore,
      durationMs: Math.max(0, Date.now() - run.startedAt),
      metrics: {
        successfulReactions: statistics.successfulReactions,
        falseStarts: statistics.falseStarts,
        fastestMs: statistics.fastestReaction,
        slowestMs: statistics.slowestReaction,
        averageMs: statistics.averageReaction,
      },
    });
  }, [difficulty, gameState, statistics, submitCompletedResult]);

  const resolveRound = useCallback((falseStart) => {
    if (roundResolvedRef.current) return;

    roundResolvedRef.current = true;
    clearPendingTimer();
    const reactionTime = falseStart
      ? null
      : Math.round(Math.max(0, currentTime() - targetShownAtRef.current));
    const score = calculateRoundScore(reactionTime, falseStart);

    setRoundResults((results) => [
      ...results,
      { round: currentRound, falseStart, reactionTime, score },
    ]);
    setGameState(falseStart ? REACTION_STATES.FALSE_START : REACTION_STATES.RESULT);
  }, [clearPendingTimer, currentRound]);

  const handleArenaAction = useCallback(() => {
    if (gameState === REACTION_STATES.WAITING) {
      resolveRound(true);
    } else if (gameState === REACTION_STATES.TARGET) {
      resolveRound(false);
    }
  }, [gameState, resolveRound]);

  const liveStats = [
    { label: "Round", value: `${currentRound} / ${config.rounds}` },
    { label: "Score", value: statistics.totalScore.toLocaleString() },
    { label: "Last reaction", value: formatReaction(latestResult?.reactionTime) },
  ];

  const finalStats = [
    { label: "Score", value: statistics.totalScore.toLocaleString() },
    { label: "Average Reaction", value: formatReaction(statistics.averageReaction) },
    { label: "Fastest Reaction", value: formatReaction(statistics.fastestReaction) },
    { label: "Slowest Reaction", value: formatReaction(statistics.slowestReaction) },
    {
      label: "Successful Rounds",
      value: `${statistics.successfulReactions} / ${config.rounds}`,
    },
    { label: "False Starts", value: statistics.falseStarts },
  ];

  return (
    <GameShell game={game}>
      <div className="reaction-game">
        <section className="reaction-settings panel">
          <div>
            <span className="eyebrow">Five-round challenge</span>
            <p>Wait for the target, then hit it as quickly as you can.</p>
          </div>
          <DifficultySelector
            disabled={isPlaying}
            onChange={changeDifficulty}
            options={DIFFICULTY_OPTIONS}
            value={difficulty}
          />
        </section>

        {gameState === REACTION_STATES.IDLE && (
          <section className="reaction-start panel">
            <span className="reaction-start__rounds">5 rounds</span>
            <h2>Ready to test your reaction speed?</h2>
            <p>Keep your focus. Press only when the target turns green and says TAP!</p>
            <Button aria-label="Start Gym Reaction" onClick={startGame}>Start Game</Button>
          </section>
        )}

        {isPlaying && (
          <section aria-label="Gym Reaction game" className="reaction-session">
            <GameStats items={liveStats} label="Current game statistics" />

            {gameState === REACTION_STATES.WAITING && (
              <button
                aria-label="Waiting for target. Activating now causes a false start."
                className="reaction-arena reaction-arena--waiting"
                onClick={handleArenaAction}
                type="button"
              >
                <span className="reaction-arena__pulse" aria-hidden="true" />
                <strong>Get ready…</strong>
                <small>Wait for green</small>
              </button>
            )}

            {gameState === REACTION_STATES.TARGET && (
              <div aria-live="assertive" className="reaction-arena reaction-arena--target">
                <button
                  aria-label="Target ready. Tap now."
                  className="reaction-target"
                  onClick={handleArenaAction}
                  style={{ "--reaction-target-size": `${config.targetSize}px` }}
                  type="button"
                >
                  <span>TAP!</span>
                  <small>Now</small>
                </button>
              </div>
            )}

            {gameState === REACTION_STATES.RESULT && (
              <div aria-live="polite" className="reaction-arena reaction-arena--feedback reaction-arena--success">
                <span className="eyebrow">Nice reflexes</span>
                <strong>Reaction: {formatReaction(latestResult?.reactionTime)}</strong>
                <small>+{latestResult?.score.toLocaleString()} points</small>
              </div>
            )}

            {gameState === REACTION_STATES.FALSE_START && (
              <div aria-live="assertive" className="reaction-arena reaction-arena--feedback reaction-arena--false-start">
                <span className="eyebrow">False start</span>
                <strong>Too early!</strong>
                <small>This round scores zero. Keep your focus for the next one.</small>
              </div>
            )}
          </section>
        )}

        {gameState === REACTION_STATES.FINISHED && (
          <GameResultPanel
            actions={(
              <>
                <Button onClick={startGame}>Play Again</Button>
                <Link className="button button--secondary" to="/games">Back to Games</Link>
              </>
            )}
            message={(
              <span className="reaction-performance">
                <span>Performance</span>
                <strong>{getPerformanceRating(statistics.averageReaction)}</strong>
                <small>Game rating only — not a scientific measurement.</small>
              </span>
            )}
            stats={finalStats}
            title="Your Result"
          />
        )}
      </div>
    </GameShell>
  );
}

export default ReactionGamePage;


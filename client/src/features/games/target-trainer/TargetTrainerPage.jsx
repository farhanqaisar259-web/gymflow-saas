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
  TARGET_TRAINER_DIFFICULTY_OPTIONS,
  TARGET_TRAINER_STATES,
  calculateTargetStatistics,
  createInitialTargetState,
  generateTargetPosition,
  getTargetTrainerDifficulty,
  getTargetTrainerRating,
  handleTargetHit,
  handleTargetMiss,
  isTargetPositionValid,
  startTargetGame,
  updateTargetTime,
} from "./targetTrainer.logic.js";

function currentTime() {
  return typeof performance !== "undefined" && typeof performance.now === "function"
    ? performance.now()
    : Date.now();
}

function formatReaction(reactionTime) {
  return Number.isFinite(reactionTime) ? `${reactionTime} ms` : "—";
}

function TargetTrainerPage() {
  const game = findGame("target-trainer");
  const { beginGameRun, submitCompletedResult } = useGameResultSubmission();
  const [difficulty, setDifficulty] = useState("normal");
  const [session, setSession] = useState(() => createInitialTargetState("normal"));
  const [feedback, setFeedback] = useState("Hit the target as quickly as you can.");
  const arenaRef = useRef(null);
  const clockTimerRef = useRef(null);
  const respawnTimerRef = useRef(null);
  const startTimeRef = useRef(null);
  const targetShownAtRef = useRef(null);
  const lastTargetPositionRef = useRef(null);
  const targetLockedRef = useRef(true);
  const runIdRef = useRef(0);
  const sessionRef = useRef(session);
  const persistenceRunRef = useRef(null);

  const config = getTargetTrainerDifficulty(difficulty);
  const statistics = useMemo(() => calculateTargetStatistics(session), [session]);
  const isPlaying = session.status === TARGET_TRAINER_STATES.PLAYING;

  const clearClockTimer = useCallback(() => {
    if (clockTimerRef.current !== null) {
      clearInterval(clockTimerRef.current);
      clockTimerRef.current = null;
    }
  }, []);

  const clearRespawnTimer = useCallback(() => {
    if (respawnTimerRef.current !== null) {
      clearTimeout(respawnTimerRef.current);
      respawnTimerRef.current = null;
    }
  }, []);

  const updateSession = useCallback((nextSession) => {
    sessionRef.current = nextSession;
    setSession(nextSession);
  }, []);

  const scheduleTarget = useCallback((delay, activeRunId) => {
    clearRespawnTimer();
    respawnTimerRef.current = setTimeout(() => {
      if (
        runIdRef.current !== activeRunId ||
        sessionRef.current.status !== TARGET_TRAINER_STATES.PLAYING ||
        !arenaRef.current
      ) return;

      respawnTimerRef.current = null;
      const activeConfig = getTargetTrainerDifficulty(sessionRef.current.difficulty);
      const bounds = arenaRef.current.getBoundingClientRect();
      const target = generateTargetPosition(
        bounds,
        activeConfig.targetSize,
        activeConfig.edgePadding,
        Math.random,
        lastTargetPositionRef.current
      );
      if (!target) return;

      lastTargetPositionRef.current = target;
      targetShownAtRef.current = currentTime();
      targetLockedRef.current = false;
      updateSession({ ...sessionRef.current, target });
      setFeedback("Target ready!");
    }, delay);
  }, [clearRespawnTimer, updateSession]);

  const resetRuntime = useCallback(() => {
    clearClockTimer();
    clearRespawnTimer();
    runIdRef.current += 1;
    startTimeRef.current = null;
    targetShownAtRef.current = null;
    lastTargetPositionRef.current = null;
    targetLockedRef.current = true;
  }, [clearClockTimer, clearRespawnTimer]);

  const startGame = useCallback(() => {
    resetRuntime();
    persistenceRunRef.current = beginGameRun();
    const nextSession = startTargetGame(difficulty);
    const activeRunId = runIdRef.current;
    startTimeRef.current = currentTime();
    updateSession(nextSession);
    setFeedback("Find the first target.");
    scheduleTarget(0, activeRunId);
  }, [beginGameRun, difficulty, resetRuntime, scheduleTarget, updateSession]);

  const changeDifficulty = useCallback((nextDifficulty) => {
    resetRuntime();
    setDifficulty(nextDifficulty);
    updateSession(createInitialTargetState(nextDifficulty));
    setFeedback("Hit the target as quickly as you can.");
  }, [resetRuntime, updateSession]);

  useEffect(() => {
    if (!isPlaying) return undefined;

    const activeRunId = runIdRef.current;
    const updateClock = () => {
      if (runIdRef.current !== activeRunId || startTimeRef.current === null) return;
      const elapsedMs = currentTime() - startTimeRef.current;
      const timedSession = updateTargetTime(sessionRef.current, elapsedMs);

      if (timedSession.status === TARGET_TRAINER_STATES.FINISHED) {
        targetLockedRef.current = true;
        targetShownAtRef.current = null;
        clearClockTimer();
        clearRespawnTimer();
        updateSession(timedSession);
        return;
      }

      updateSession(timedSession);
    };

    updateClock();
    clockTimerRef.current = setInterval(updateClock, 100);
    return clearClockTimer;
  }, [clearClockTimer, clearRespawnTimer, isPlaying, updateSession]);

  useEffect(() => {
    if (!isPlaying || !arenaRef.current || typeof ResizeObserver === "undefined") {
      return undefined;
    }

    const observer = new ResizeObserver(() => {
      const currentSession = sessionRef.current;
      if (!currentSession.target || !arenaRef.current) return;
      const activeConfig = getTargetTrainerDifficulty(currentSession.difficulty);
      const bounds = arenaRef.current.getBoundingClientRect();
      if (isTargetPositionValid(
        currentSession.target,
        bounds,
        activeConfig.targetSize,
        activeConfig.edgePadding
      )) return;

      const target = generateTargetPosition(
        bounds,
        activeConfig.targetSize,
        activeConfig.edgePadding,
        Math.random,
        currentSession.target
      );
      if (!target) return;
      lastTargetPositionRef.current = target;
      targetShownAtRef.current = currentTime();
      updateSession({ ...currentSession, target });
    });

    observer.observe(arenaRef.current);
    return () => observer.disconnect();
  }, [isPlaying, updateSession]);

  useEffect(() => () => {
    runIdRef.current += 1;
    clearClockTimer();
    clearRespawnTimer();
  }, [clearClockTimer, clearRespawnTimer]);

  useEffect(() => {
    if (session.status !== TARGET_TRAINER_STATES.FINISHED || !persistenceRunRef.current) return;
    void submitCompletedResult(persistenceRunRef.current, {
      game: "target-trainer",
      difficulty,
      score: statistics.score,
      durationMs: config.durationSeconds * 1000,
      metrics: {
        hits: statistics.hits,
        misses: statistics.misses,
        accuracy: statistics.accuracy,
        fastestMs: statistics.fastestReaction,
        slowestMs: statistics.slowestReaction,
        averageMs: statistics.averageReaction,
      },
    });
  }, [config.durationSeconds, difficulty, session.status, statistics, submitCompletedResult]);

  const hitTarget = useCallback((event) => {
    event.stopPropagation();
    const currentSession = sessionRef.current;
    if (
      targetLockedRef.current ||
      !currentSession.target ||
      currentSession.status !== TARGET_TRAINER_STATES.PLAYING ||
      targetShownAtRef.current === null
    ) return;

    const now = currentTime();
    const timedSession = updateTargetTime(currentSession, now - startTimeRef.current);
    if (timedSession.status === TARGET_TRAINER_STATES.FINISHED) {
      targetLockedRef.current = true;
      clearClockTimer();
      clearRespawnTimer();
      updateSession(timedSession);
      return;
    }

    targetLockedRef.current = true;
    const reactionTime = Math.round(Math.max(0, now - targetShownAtRef.current));
    const nextSession = handleTargetHit(timedSession, reactionTime);
    const points = nextSession.score - timedSession.score;
    targetShownAtRef.current = null;
    updateSession(nextSession);
    setFeedback(`Hit! +${points.toLocaleString()} points · ${reactionTime} ms`);
    scheduleTarget(
      getTargetTrainerDifficulty(currentSession.difficulty).respawnDelayMs,
      runIdRef.current
    );
  }, [clearClockTimer, clearRespawnTimer, scheduleTarget, updateSession]);

  const missTarget = useCallback(() => {
    const currentSession = sessionRef.current;
    if (currentSession.status !== TARGET_TRAINER_STATES.PLAYING) return;
    const timedSession = updateTargetTime(
      currentSession,
      currentTime() - startTimeRef.current
    );
    if (timedSession.status === TARGET_TRAINER_STATES.FINISHED) {
      targetLockedRef.current = true;
      clearClockTimer();
      clearRespawnTimer();
      updateSession(timedSession);
      return;
    }
    updateSession(handleTargetMiss(timedSession));
    setFeedback("Miss — keep tracking the target.");
  }, [clearClockTimer, clearRespawnTimer, updateSession]);

  const remainingSeconds = Math.max(0, Math.ceil(session.remainingMs / 1000));
  const liveStats = [
    { label: "Score", value: statistics.score.toLocaleString() },
    { label: "Hits", value: statistics.hits },
    { label: "Misses", value: statistics.misses },
    { label: "Accuracy", value: `${Math.round(statistics.accuracy)}%` },
    { label: "Average", value: formatReaction(statistics.averageReaction) },
    { label: "Time", value: `${remainingSeconds}s` },
    { label: "Difficulty", value: config.label },
  ];
  const finalStats = [
    { label: "Score", value: statistics.score.toLocaleString() },
    { label: "Hits", value: statistics.hits },
    { label: "Misses", value: statistics.misses },
    { label: "Accuracy", value: `${Math.round(statistics.accuracy)}%` },
    { label: "Average Reaction", value: formatReaction(statistics.averageReaction) },
    { label: "Fastest Reaction", value: formatReaction(statistics.fastestReaction) },
    { label: "Difficulty", value: config.label },
  ];

  return (
    <GameShell game={game}>
      <div className="target-trainer-game">
        <section className="target-trainer-settings panel">
          <div>
            <span className="eyebrow">Speed and accuracy challenge</span>
            <p>Hit each target quickly. Clicking empty arena space counts as a miss.</p>
          </div>
          <DifficultySelector
            disabled={isPlaying}
            onChange={changeDifficulty}
            options={TARGET_TRAINER_DIFFICULTY_OPTIONS}
            value={difficulty}
          />
        </section>

        {session.status === TARGET_TRAINER_STATES.IDLE && (
          <section className="target-trainer-start panel">
            <span className="target-trainer-start__details">
              {config.durationSeconds} seconds · {config.targetSize}px target
            </span>
            <h2>Lock on. Hit fast.</h2>
            <p>Targets move after every hit. Build your score with quick reactions and accurate taps.</p>
            <Button aria-label={`Start ${config.label} Target Trainer`} onClick={startGame}>
              Start Game
            </Button>
          </section>
        )}

        {isPlaying && (
          <section aria-label="Target Trainer game" className="target-trainer-session">
            <GameStats items={liveStats} label="Current target trainer statistics" />
            <div className="target-trainer-session__status">
              <p aria-live="polite" className="target-trainer-feedback">{feedback}</p>
              <Button className="target-trainer-restart" onClick={startGame} variant="secondary">
                Restart
              </Button>
            </div>
            <div
              aria-label="Target Trainer play area. Empty-space clicks count as misses."
              className="target-trainer-arena"
              onClick={missTarget}
              ref={arenaRef}
              role="region"
            >
              {session.target ? (
                <button
                  aria-label="Target ready. Hit target now."
                  className="target-trainer-target"
                  onClick={hitTarget}
                  style={{
                    "--target-size": `${config.targetSize}px`,
                    left: `${session.target.x}px`,
                    top: `${session.target.y}px`,
                  }}
                  type="button"
                >
                  <span aria-hidden="true" className="target-trainer-target__ring" />
                  <span className="target-trainer-target__text">HIT</span>
                </button>
              ) : (
                <span aria-live="polite" className="target-trainer-arena__waiting">
                  Next target…
                </span>
              )}
            </div>
          </section>
        )}

        {session.status === TARGET_TRAINER_STATES.FINISHED && (
          <GameResultPanel
            actions={(
              <>
                <Button onClick={startGame}>Play Again</Button>
                <Link className="button button--secondary" to="/games">Back to Games</Link>
              </>
            )}
            message={(
              <span className="target-trainer-performance">
                <span>Performance</span>
                <strong>{getTargetTrainerRating(statistics)}</strong>
                <small>Game rating based on speed and accuracy.</small>
              </span>
            )}
            stats={finalStats}
            title="Target Training Complete!"
          />
        )}
      </div>
    </GameShell>
  );
}

export default TargetTrainerPage;


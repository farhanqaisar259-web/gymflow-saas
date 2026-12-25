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
  EMOJI_BOUNCE_DIFFICULTY_OPTIONS,
  EMOJI_BOUNCE_STATES,
  EMOJI_BOUNCE_WORLD,
  advanceEmojiBounceState,
  createInitialEmojiBounceState,
  getEmojiBounceDifficulty,
  getEmojiBounceRating,
  pauseEmojiBounceGame,
  resumeEmojiBounceGame,
  setEmojiBounceDirection,
  startEmojiBounceGame,
} from "./emojiBounce.logic.js";

function platformStyle(platform, cameraY) {
  return {
    bottom: `${((platform.y - cameraY) / EMOJI_BOUNCE_WORLD.height) * 100}%`,
    left: `${(platform.x / EMOJI_BOUNCE_WORLD.width) * 100}%`,
    width: `${(platform.width / EMOJI_BOUNCE_WORLD.width) * 100}%`,
  };
}

function playerStyle(player, cameraY) {
  return {
    bottom: `${((player.y - cameraY) / EMOJI_BOUNCE_WORLD.height) * 100}%`,
    left: `${(player.x / EMOJI_BOUNCE_WORLD.width) * 100}%`,
    width: `${(EMOJI_BOUNCE_WORLD.playerWidth / EMOJI_BOUNCE_WORLD.width) * 100}%`,
  };
}

function BouncePlatform({ platform, cameraY }) {
  const labels = {
    normal: "Training mat",
    moving: "Moving bench",
    boost: "Boost plate",
  };
  return (
    <span
      aria-hidden="true"
      className={`emoji-bounce-platform emoji-bounce-platform--${platform.type}`}
      data-platform-label={labels[platform.type]}
      style={platformStyle(platform, cameraY)}
    >
      <span className="emoji-bounce-platform__surface" />
    </span>
  );
}

function EmojiBounceGamePage() {
  const game = findGame("emoji-bounce");
  const { beginGameRun, submitCompletedResult } = useGameResultSubmission();
  const [difficulty, setDifficulty] = useState("normal");
  const [session, setSession] = useState(() => createInitialEmojiBounceState("normal"));
  const [runVersion, setRunVersion] = useState(0);
  const [bestScore, setBestScore] = useState(0);
  const [announcement, setAnnouncement] = useState(
    "Choose a difficulty and start climbing."
  );
  const animationFrameRef = useRef(null);
  const lastFrameTimeRef = useRef(null);
  const runTokenRef = useRef(0);
  const sessionRef = useRef(session);
  const persistenceRunRef = useRef(null);

  const config = getEmojiBounceDifficulty(difficulty);
  const isActive = [EMOJI_BOUNCE_STATES.RUNNING, EMOJI_BOUNCE_STATES.PAUSED]
    .includes(session.status);

  const clearAnimationFrame = useCallback(() => {
    if (animationFrameRef.current !== null) {
      cancelAnimationFrame(animationFrameRef.current);
      animationFrameRef.current = null;
    }
    lastFrameTimeRef.current = null;
  }, []);

  const updateSession = useCallback((nextSession) => {
    sessionRef.current = nextSession;
    setSession(nextSession);
  }, []);

  const startGame = useCallback(() => {
    clearAnimationFrame();
    runTokenRef.current += 1;
    persistenceRunRef.current = beginGameRun();
    updateSession(startEmojiBounceGame(difficulty));
    setRunVersion((version) => version + 1);
    setAnnouncement("Climb started. Move left and right to land on the platforms.");
  }, [beginGameRun, clearAnimationFrame, difficulty, updateSession]);

  const changeDifficulty = useCallback((nextDifficulty) => {
    clearAnimationFrame();
    runTokenRef.current += 1;
    setDifficulty(nextDifficulty);
    updateSession(createInitialEmojiBounceState(nextDifficulty));
    setRunVersion((version) => version + 1);
    setAnnouncement(`${getEmojiBounceDifficulty(nextDifficulty).label} difficulty selected.`);
  }, [clearAnimationFrame, updateSession]);

  const setDirection = useCallback((direction, pressed) => {
    const nextSession = setEmojiBounceDirection(sessionRef.current, direction, pressed);
    if (nextSession !== sessionRef.current) updateSession(nextSession);
  }, [updateSession]);

  const togglePause = useCallback(() => {
    const currentSession = sessionRef.current;
    if (currentSession.status === EMOJI_BOUNCE_STATES.RUNNING) {
      updateSession(pauseEmojiBounceGame(currentSession));
      setAnnouncement("Climb paused.");
    } else if (currentSession.status === EMOJI_BOUNCE_STATES.PAUSED) {
      lastFrameTimeRef.current = null;
      updateSession(resumeEmojiBounceGame(currentSession));
      setAnnouncement("Climb resumed.");
    }
  }, [updateSession]);

  useEffect(() => {
    if (session.status !== EMOJI_BOUNCE_STATES.RUNNING) return undefined;
    const activeRunToken = runTokenRef.current;
    const animate = (timestamp) => {
      if (activeRunToken !== runTokenRef.current ||
        sessionRef.current.status !== EMOJI_BOUNCE_STATES.RUNNING) return;

      if (lastFrameTimeRef.current === null) {
        lastFrameTimeRef.current = timestamp;
      } else {
        const nextSession = advanceEmojiBounceState(
          sessionRef.current,
          timestamp - lastFrameTimeRef.current
        );
        lastFrameTimeRef.current = timestamp;
        updateSession(nextSession);
        if (nextSession.status === EMOJI_BOUNCE_STATES.FINISHED) {
          setBestScore((current) => Math.max(current, nextSession.score));
          setAnnouncement(`Climb finished. Score ${nextSession.score}.`);
          animationFrameRef.current = null;
          return;
        }
      }
      animationFrameRef.current = requestAnimationFrame(animate);
    };
    animationFrameRef.current = requestAnimationFrame(animate);
    return clearAnimationFrame;
  }, [clearAnimationFrame, runVersion, session.status, updateSession]);

  useEffect(() => {
    const editableTags = new Set(["INPUT", "TEXTAREA", "SELECT", "BUTTON", "A"]);
    const isEditable = (target) => editableTags.has(target?.tagName) || target?.isContentEditable;
    const keyDirection = (key) => {
      if (["ArrowLeft", "a", "A"].includes(key)) return "left";
      if (["ArrowRight", "d", "D"].includes(key)) return "right";
      return null;
    };
    const handleKeyDown = (event) => {
      if (isEditable(event.target)) return;
      const direction = keyDirection(event.key);
      if (direction && sessionRef.current.status === EMOJI_BOUNCE_STATES.RUNNING) {
        event.preventDefault();
        setDirection(direction, true);
      } else if ((event.key === "p" || event.key === "P") && isActive) {
        event.preventDefault();
        togglePause();
      }
    };
    const handleKeyUp = (event) => {
      if (isEditable(event.target)) return;
      const direction = keyDirection(event.key);
      if (direction) setDirection(direction, false);
    };
    window.addEventListener("keydown", handleKeyDown);
    window.addEventListener("keyup", handleKeyUp);
    return () => {
      window.removeEventListener("keydown", handleKeyDown);
      window.removeEventListener("keyup", handleKeyUp);
    };
  }, [isActive, setDirection, togglePause]);

  useEffect(() => () => {
    runTokenRef.current += 1;
    clearAnimationFrame();
  }, [clearAnimationFrame]);

  useEffect(() => {
    if (session.status !== EMOJI_BOUNCE_STATES.FINISHED || !persistenceRunRef.current) return;
    void submitCompletedResult(persistenceRunRef.current, {
      game: "emoji-bounce",
      difficulty,
      score: session.score,
      durationMs: Math.round(session.elapsedMs),
      metrics: {
        height: Math.floor(session.height),
        platformsLanded: session.platformsLanded,
        boostLandings: session.boostLandings,
      },
    });
  }, [difficulty, session, submitCompletedResult]);

  const liveStats = useMemo(() => [
    { label: "Score", value: session.score.toLocaleString() },
    { label: "Height", value: `${Math.floor(session.height)} m` },
    { label: "Platforms", value: session.platformsLanded },
    { label: "Difficulty", value: config.label },
  ], [config.label, session.height, session.platformsLanded, session.score]);
  const finalStats = [
    { label: "Final Score", value: session.score.toLocaleString() },
    { label: "Maximum Height", value: `${Math.floor(session.height)} m` },
    { label: "Platforms Landed", value: session.platformsLanded },
    { label: "Boost Landings", value: session.boostLandings },
    { label: "Difficulty", value: config.label },
    { label: "Session Best", value: bestScore.toLocaleString() },
  ];

  const releaseDirection = (direction) => setDirection(direction, false);
  const pressDirection = (event, direction) => {
    event.preventDefault();
    event.currentTarget.setPointerCapture?.(event.pointerId);
    setDirection(direction, true);
  };

  return (
    <GameShell game={game}>
      <div className="emoji-bounce-game">
        <section className="emoji-bounce-settings panel">
          <div>
            <span className="eyebrow">Vertical fitness climb</span>
            <p>Guide the GymFlow athlete across mats, moving benches, and boost plates.</p>
          </div>
          <DifficultySelector
            disabled={isActive}
            onChange={changeDifficulty}
            options={EMOJI_BOUNCE_DIFFICULTY_OPTIONS}
            value={difficulty}
          />
        </section>

        {session.status === EMOJI_BOUNCE_STATES.IDLE && (
          <section className="emoji-bounce-start panel">
            <span className="emoji-bounce-start__details">Bounce · Steer · Climb</span>
            <h2>Ready to climb the training tower?</h2>
            <p>Move with Arrow Left and Arrow Right or A and D. Bouncing is automatic. Press P to pause.</p>
            <Button aria-label={`Start ${config.label} Emoji Bounce`} onClick={startGame}>
              Start Climb
            </Button>
          </section>
        )}

        {isActive && (
          <section aria-label="Emoji Bounce game" className="emoji-bounce-session">
            <GameStats items={liveStats} label="Current Emoji Bounce statistics" />
            <div className="emoji-bounce-session__toolbar">
              <p aria-live="polite">{announcement}</p>
              <div>
                <Button onClick={togglePause} variant="secondary">
                  {session.status === EMOJI_BOUNCE_STATES.PAUSED ? "Resume" : "Pause"}
                </Button>
                <Button onClick={startGame} variant="secondary">Restart</Button>
              </div>
            </div>

            <div
              aria-label={`Training tower. Score ${session.score}. Height ${Math.floor(session.height)} metres. Current landing ${session.currentPlatform}.`}
              className="emoji-bounce-arena"
              role="img"
            >
              <span aria-hidden="true" className="emoji-bounce-arena__grid" />
              {session.platforms.map((platform) => (
                <BouncePlatform cameraY={session.cameraY} key={platform.id} platform={platform} />
              ))}
              <span
                aria-hidden="true"
                className="emoji-bounce-player"
                style={playerStyle(session.player, session.cameraY)}
              >
                <span className="emoji-bounce-player__face">GF</span>
                <span className="emoji-bounce-player__arms" />
              </span>
              {session.status === EMOJI_BOUNCE_STATES.PAUSED && (
                <span className="emoji-bounce-arena__paused">
                  <strong>Paused</strong>
                  <small>Your position is safely frozen</small>
                </span>
              )}
            </div>

            <div aria-label="Emoji Bounce touch controls" className="emoji-bounce-controls">
              {[["left", "←", "Move left"], ["right", "→", "Move right"]].map(
                ([direction, arrow, label]) => (
                  <button
                    aria-label={label}
                    className="emoji-bounce-control"
                    key={direction}
                    onBlur={() => releaseDirection(direction)}
                    onKeyDown={(event) => {
                      if (["Enter", " "].includes(event.key)) setDirection(direction, true);
                    }}
                    onKeyUp={(event) => {
                      if (["Enter", " "].includes(event.key)) releaseDirection(direction);
                    }}
                    onLostPointerCapture={() => releaseDirection(direction)}
                    onPointerCancel={() => releaseDirection(direction)}
                    onPointerDown={(event) => pressDirection(event, direction)}
                    onPointerUp={() => releaseDirection(direction)}
                    type="button"
                  >
                    <span aria-hidden="true">{arrow}</span><strong>{label}</strong>
                  </button>
                )
              )}
            </div>
          </section>
        )}

        {session.status === EMOJI_BOUNCE_STATES.FINISHED && (
          <GameResultPanel
            actions={(
              <>
                <Button onClick={startGame}>Climb Again</Button>
                <Link className="button button--secondary" to="/games">Back to Games</Link>
              </>
            )}
            message={(
              <span className="emoji-bounce-performance">
                <span>Performance</span>
                <strong>{getEmojiBounceRating(session.score)}</strong>
                <small>{session.gameOverReason}. Reset and aim for the next platform.</small>
              </span>
            )}
            stats={finalStats}
            title="Emoji Bounce Complete!"
          />
        )}
      </div>
    </GameShell>
  );
}

export default EmojiBounceGamePage;

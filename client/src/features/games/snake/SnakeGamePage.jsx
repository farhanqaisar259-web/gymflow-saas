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
  SNAKE_DIFFICULTY_OPTIONS,
  SNAKE_DIRECTIONS,
  SNAKE_STATES,
  advanceSnakeTick,
  calculateSnakeStatistics,
  createInitialSnakeState,
  getSnakeDifficulty,
  getSnakeRating,
  getSnakeTickMs,
  pauseSnakeGame,
  requestSnakeDirection,
  resumeSnakeGame,
  startSnakeGame,
} from "./snake.logic.js";

const KEY_DIRECTIONS = Object.freeze({
  ArrowUp: SNAKE_DIRECTIONS.UP,
  w: SNAKE_DIRECTIONS.UP,
  W: SNAKE_DIRECTIONS.UP,
  ArrowDown: SNAKE_DIRECTIONS.DOWN,
  s: SNAKE_DIRECTIONS.DOWN,
  S: SNAKE_DIRECTIONS.DOWN,
  ArrowLeft: SNAKE_DIRECTIONS.LEFT,
  a: SNAKE_DIRECTIONS.LEFT,
  A: SNAKE_DIRECTIONS.LEFT,
  ArrowRight: SNAKE_DIRECTIONS.RIGHT,
  d: SNAKE_DIRECTIONS.RIGHT,
  D: SNAKE_DIRECTIONS.RIGHT,
});

const CONTROL_BUTTONS = Object.freeze([
  Object.freeze({ direction: SNAKE_DIRECTIONS.UP, label: "Move up", symbol: "↑" }),
  Object.freeze({ direction: SNAKE_DIRECTIONS.LEFT, label: "Move left", symbol: "←" }),
  Object.freeze({ direction: SNAKE_DIRECTIONS.DOWN, label: "Move down", symbol: "↓" }),
  Object.freeze({ direction: SNAKE_DIRECTIONS.RIGHT, label: "Move right", symbol: "→" }),
]);

function SnakeGamePage() {
  const game = findGame("snake");
  const { beginGameRun, submitCompletedResult } = useGameResultSubmission();
  const [difficulty, setDifficulty] = useState("normal");
  const [session, setSession] = useState(() => createInitialSnakeState("normal"));
  const [runVersion, setRunVersion] = useState(0);
  const [announcement, setAnnouncement] = useState("Use the controls to guide the snake.");
  const loopTimerRef = useRef(null);
  const runIdRef = useRef(0);
  const sessionRef = useRef(session);
  const persistenceRunRef = useRef(null);
  const swipeRef = useRef(null);

  const config = getSnakeDifficulty(difficulty);
  const statistics = useMemo(() => calculateSnakeStatistics(session), [session]);
  const isActive = [SNAKE_STATES.PLAYING, SNAKE_STATES.PAUSED].includes(session.status);
  const snakePositions = useMemo(
    () => new Map(session.snake.map((segment, index) => [`${segment.x}:${segment.y}`, index])),
    [session.snake]
  );
  const boardCells = useMemo(() => {
    const cells = [];
    for (let y = 0; y < session.board.rows; y += 1) {
      for (let x = 0; x < session.board.columns; x += 1) cells.push({ x, y });
    }
    return cells;
  }, [session.board.columns, session.board.rows]);

  const clearLoopTimer = useCallback(() => {
    if (loopTimerRef.current !== null) {
      clearTimeout(loopTimerRef.current);
      loopTimerRef.current = null;
    }
  }, []);

  const updateSession = useCallback((nextSession) => {
    sessionRef.current = nextSession;
    setSession(nextSession);
  }, []);

  const startGame = useCallback(() => {
    clearLoopTimer();
    runIdRef.current += 1;
    persistenceRunRef.current = beginGameRun();
    const nextSession = startSnakeGame(difficulty);
    updateSession(nextSession);
    setRunVersion((version) => version + 1);
    setAnnouncement("Game started. Guide the snake to the gym item.");
  }, [beginGameRun, clearLoopTimer, difficulty, updateSession]);

  const changeDifficulty = useCallback((nextDifficulty) => {
    clearLoopTimer();
    runIdRef.current += 1;
    setDifficulty(nextDifficulty);
    updateSession(createInitialSnakeState(nextDifficulty));
    setAnnouncement("Use the controls to guide the snake.");
  }, [clearLoopTimer, updateSession]);

  const changeDirection = useCallback((nextDirection) => {
    const nextSession = requestSnakeDirection(sessionRef.current, nextDirection);
    if (nextSession !== sessionRef.current) updateSession(nextSession);
  }, [updateSession]);

  const togglePause = useCallback(() => {
    const currentSession = sessionRef.current;
    if (currentSession.status === SNAKE_STATES.PLAYING) {
      updateSession(pauseSnakeGame(currentSession));
      setAnnouncement("Game paused.");
    } else if (currentSession.status === SNAKE_STATES.PAUSED) {
      updateSession(resumeSnakeGame(currentSession));
      setAnnouncement("Game resumed.");
    }
  }, [updateSession]);

  useEffect(() => {
    if (session.status !== SNAKE_STATES.PLAYING) return undefined;

    const activeRunId = runIdRef.current;
    const tickMs = getSnakeTickMs(session.difficulty, session.collected);
    loopTimerRef.current = setTimeout(() => {
      if (
        runIdRef.current !== activeRunId ||
        sessionRef.current.status !== SNAKE_STATES.PLAYING
      ) return;

      loopTimerRef.current = null;
      const previousCollected = sessionRef.current.collected;
      const collectedItem = sessionRef.current.food?.label;
      const nextSession = advanceSnakeTick(sessionRef.current);
      updateSession(nextSession);
      if (nextSession.status === SNAKE_STATES.FINISHED) {
        setAnnouncement(`Game over. ${nextSession.gameOverReason}.`);
      } else if (nextSession.collected > previousCollected) {
        setAnnouncement(`${collectedItem || "Item"} collected. Snake length ${nextSession.snake.length}.`);
      }
    }, tickMs);

    return clearLoopTimer;
  }, [clearLoopTimer, runVersion, session.collected, session.difficulty, session.status, session.ticks, updateSession]);

  useEffect(() => {
    const handleKeyDown = (event) => {
      const nextDirection = KEY_DIRECTIONS[event.key];
      if (nextDirection && sessionRef.current.status === SNAKE_STATES.PLAYING) {
        event.preventDefault();
        changeDirection(nextDirection);
        return;
      }

      const isPauseLetter = event.key === "p" || event.key === "P";
      const isSpace = event.code === "Space";
      const isInteractive = ["BUTTON", "INPUT", "A"].includes(event.target?.tagName);
      if ((isPauseLetter || (isSpace && !isInteractive)) && [
        SNAKE_STATES.PLAYING,
        SNAKE_STATES.PAUSED,
      ].includes(sessionRef.current.status)) {
        event.preventDefault();
        togglePause();
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [changeDirection, togglePause]);

  useEffect(() => () => {
    runIdRef.current += 1;
    clearLoopTimer();
  }, [clearLoopTimer]);

  useEffect(() => {
    if (session.status !== SNAKE_STATES.FINISHED || !persistenceRunRef.current) return;
    const run = persistenceRunRef.current;
    void submitCompletedResult(run, {
      game: "snake",
      difficulty,
      score: statistics.score,
      durationMs: Math.max(0, Date.now() - run.startedAt),
      metrics: {
        length: statistics.length,
        itemsCollected: statistics.collected,
        gameOverReason: statistics.gameOverReason,
      },
    });
  }, [difficulty, session.status, statistics, submitCompletedResult]);

  const liveStats = [
    { label: "Score", value: statistics.score.toLocaleString() },
    { label: "Length", value: statistics.length },
    { label: "Items", value: statistics.collected },
    { label: "Difficulty", value: statistics.difficulty },
    { label: "Speed", value: `${statistics.speedMs} ms` },
  ];
  const finalStats = [
    { label: "Score", value: statistics.score.toLocaleString() },
    { label: "Length", value: statistics.length },
    { label: "Items Collected", value: statistics.collected },
    { label: "Difficulty", value: statistics.difficulty },
    { label: "Game Over", value: statistics.gameOverReason || "Board cleared" },
  ];

  return (
    <GameShell game={game}>
      <div className="snake-game">
        <section className="snake-settings panel">
          <div>
            <span className="eyebrow">Classic arcade challenge</span>
            <p>Collect gym items, grow longer, and avoid the walls and your own body.</p>
          </div>
          <DifficultySelector
            disabled={isActive}
            onChange={changeDifficulty}
            options={SNAKE_DIFFICULTY_OPTIONS}
            value={difficulty}
          />
        </section>

        {session.status === SNAKE_STATES.IDLE && (
          <section className="snake-start panel">
            <span className="snake-start__details">
              {config.columns} × {config.rows} board · {config.initialTickMs} ms start speed
            </span>
            <h2>Collect. Grow. Keep moving.</h2>
            <p>Use Arrow keys or W/A/S/D. Press P or Space to pause, or use the on-screen controls.</p>
            <Button aria-label={`Start ${config.label} Gym Snake`} onClick={startGame}>
              Start Game
            </Button>
          </section>
        )}

        {isActive && (
          <section aria-label="Gym Snake game" className="snake-session">
            <GameStats items={liveStats} label="Current snake game statistics" />
            <div className="snake-session__toolbar">
              <p aria-live="polite">{announcement}</p>
              <div>
                <Button onClick={togglePause} variant="secondary">
                  {session.status === SNAKE_STATES.PAUSED ? "Resume" : "Pause"}
                </Button>
                <Button onClick={startGame} variant="secondary">Restart</Button>
              </div>
            </div>

            <div
              aria-label={`Gym Snake board. Snake length ${statistics.length}. ${session.food?.label || "No item"} on the board.`}
              className="snake-board"
              role="img"
              style={{
                "--snake-columns": session.board.columns,
                "--snake-rows": session.board.rows,
                aspectRatio: `${session.board.columns} / ${session.board.rows}`,
                touchAction: "none",
              }}
              onTouchStart={(e) => {
                const t = e.touches[0];
                swipeRef.current = { x: t.clientX, y: t.clientY };
              }}
              onTouchEnd={(e) => {
                if (!swipeRef.current) return;
                const t = e.changedTouches[0];
                const dx = t.clientX - swipeRef.current.x;
                const dy = t.clientY - swipeRef.current.y;
                swipeRef.current = null;
                if (Math.abs(dx) < 20 && Math.abs(dy) < 20) return;
                if (Math.abs(dx) > Math.abs(dy)) {
                  changeDirection(dx > 0 ? SNAKE_DIRECTIONS.RIGHT : SNAKE_DIRECTIONS.LEFT);
                } else {
                  changeDirection(dy > 0 ? SNAKE_DIRECTIONS.DOWN : SNAKE_DIRECTIONS.UP);
                }
              }}
            >
              {boardCells.map((cell) => {
                const positionKey = `${cell.x}:${cell.y}`;
                const segmentIndex = snakePositions.get(positionKey);
                const isSnake = segmentIndex !== undefined;
                const isHead = segmentIndex === 0;
                const isFood = session.food?.x === cell.x && session.food?.y === cell.y;
                const classes = [
                  "snake-cell",
                  isSnake ? "snake-cell--snake" : "",
                  isHead ? `snake-cell--head snake-cell--head-${session.direction}` : "",
                  isFood ? `snake-cell--food snake-cell--food-${session.food.id}` : "",
                ].filter(Boolean).join(" ");
                return (
                  <span className={classes} key={positionKey}>
                    {isFood && <span aria-hidden="true">{session.food.glyph}</span>}
                  </span>
                );
              })}
              {session.status === SNAKE_STATES.PAUSED && (
                <span className="snake-board__paused">
                  <strong>Paused</strong>
                  <small>Resume when you’re ready</small>
                </span>
              )}
            </div>

            <div aria-label="Snake direction controls" className="snake-controls">
              {CONTROL_BUTTONS.map((control) => (
                <button
                  aria-label={control.label}
                  className={`snake-control snake-control--${control.direction}`}
                  disabled={session.status !== SNAKE_STATES.PLAYING}
                  key={control.direction}
                  onClick={() => changeDirection(control.direction)}
                  type="button"
                >
                  <span aria-hidden="true">{control.symbol}</span>
                </button>
              ))}
            </div>
          </section>
        )}

        {session.status === SNAKE_STATES.FINISHED && (
          <GameResultPanel
            actions={(
              <>
                <Button onClick={startGame}>Play Again</Button>
                <Link className="button button--secondary" to="/games">Back to Games</Link>
              </>
            )}
            message={(
              <span className="snake-performance">
                <span>Performance</span>
                <strong>{getSnakeRating(session)}</strong>
                <small>{session.gameOverReason}. Keep training your route.</small>
              </span>
            )}
            stats={finalStats}
            title="Gym Snake Complete!"
          />
        )}
      </div>
    </GameShell>
  );
}

export default SnakeGamePage;

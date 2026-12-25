# GymFlow Games

GymFlow Games is an authenticated challenge area with browser-based gameplay and server-persisted final results. It remains separate from Human Resources, members, attendance, accounting, and other business modules.

## Games foundation

The implemented foundation provides:

- An authenticated **Games** navigation item directly beneath Dashboard.
- A responsive `/games` hub driven by one game catalog.
- Protected routes and complete client-side implementations for Gym Reaction, Memory Challenge, Target Trainer, Gym Snake, Gym Runner, and Emoji Bounce.
- Shared presentation components for the game shell, difficulty controls, statistics, and result screens.
- Local SVG icons and responsive styling that use the existing GymFlow design variables and components.

The routes are:

- `/games`
- `/games/reaction`
- `/games/memory`
- `/games/target-trainer`
- `/games/snake`
- `/games/runner`
- `/games/emoji-bounce`

Games are available to every authenticated application user. There is no Games-specific permission or second player identity. This follows the same authenticated-only access model as Dashboard and Profile.

## Gym Reaction

Gym Reaction is implemented at `/games/reaction` as a five-round, client-side reaction challenge:

- Choose Easy, Normal, or Hard, then start the session.
- Wait through an unpredictable preparation delay and activate the green **TAP!** target as quickly as possible.
- Each valid reaction earns points. Faster reactions earn more points, while every valid reaction retains a small minimum score.
- Activating the waiting area before the target appears is a false start. That round records no reaction time, awards zero points, and the game proceeds automatically so a mistake is not overly punishing.
- The live display shows round progress, current score, and the last reaction time.
- After round five, the result screen shows total score, average, fastest and slowest reactions, successful rounds, false starts, and a simple game-performance rating.

Easy uses a longer minimum preparation delay and the largest target. Normal uses the standard delay range and target. Hard uses a wider, less predictable delay range and a smaller—but still touch-friendly—target. Every difficulty has five rounds.

Completed Reaction results are submitted once to the active organization. If the request fails, the local result screen remains available and a non-blocking error is shown.

## Memory Challenge

Memory Challenge is implemented at `/games/memory` as a responsive card-matching game:

- Flip two cards per move and remember their positions.
- Matching cards remain revealed and are counted as a completed pair.
- Non-matching cards stay visible briefly, then turn face-down automatically. Other selections are locked during this resolution period.
- The elapsed timer starts with the game and stops as soon as every pair is matched.
- The live display shows time, moves, matched pairs, and the current potential score.

Easy uses 4 pairs (8 cards), Normal uses 6 pairs (12 cards), and Hard uses 8 pairs (16 cards). Every new game creates a fresh shuffled deck from local GymFlow-themed symbols.

The score combines completion points with move-efficiency and time-efficiency bonuses. Fewer moves and faster completion produce a higher result, and the result screen provides a simple game-oriented efficiency rating. This rating is not a scientific memory assessment.

Completed Memory Challenge results are submitted once to the active organization. Intermediate flips and moves are never sent to the server.

## Target Trainer

Target Trainer is implemented at `/games/target-trainer` as a timed speed-and-accuracy challenge. Start a session, hit each target as quickly as possible, and avoid clicking empty arena space because empty-space clicks count as misses. Each successful hit records its reaction time and moves the target to a new randomized, in-bounds position.

Easy uses an 82 px target for 45 seconds with forgiving edge spacing and a relaxed respawn pace. Normal uses a 64 px target for 30 seconds. Hard uses a 48 px target for 20 seconds, wider placement, and the fastest respawn pace.

Hit points reward fast reactions and current accuracy, with difficulty multipliers compensating for smaller targets and shorter sessions. Misses apply a small score penalty without allowing the score to become negative. The game tracks score, hits, misses, accuracy, average/fastest/slowest reaction times, remaining time, difficulty, and a game-oriented performance rating.

Controls support mouse, touch, and standard keyboard activation when the target button is focused. Only the final completed result is submitted; individual hits and misses remain client-side.

## Gym Snake

Gym Snake is implemented at `/games/snake` as a grid-based arcade game. Guide the snake to gym-themed items, grow with every collection, and avoid colliding with the board boundary or the snake’s own body.

Use Arrow keys or W/A/S/D to steer. Immediate reversals are blocked, and only one turn can be queued per movement tick. Mobile and touch users can use the on-screen directional pad. Press P or Space, or use the visible control, to pause and resume; restarting clears the full session.

Easy uses a roomy 20×16 board and starts at a 240 ms movement interval. Normal uses an 18×16 board at 180 ms. Hard uses a tighter 16×14 board at 135 ms. Movement accelerates as items are collected, with a safe minimum speed for each difficulty.

Each item increases length and awards deterministic points based on progression and difficulty. The result records score, length, items collected, difficulty, game-over reason, and a game-oriented rating. Only the final game-over result is submitted.

## Gym Runner

Gym Runner is implemented at `/games/runner` as an original endless side-scrolling gym challenge. The athlete runs automatically while dumbbells, benches, and hanging bags move across the track. Ground equipment must be jumped and hanging equipment must be ducked. Collision ends the run.

Use Space, Arrow Up, or W to jump; hold Arrow Down or S to duck; and press P or the visible control to pause or resume. Large Jump and Duck touch controls support tablets and phones. Keyboard shortcuts ignore editable and interactive controls, focus indicators remain visible, status changes are announced, and reduced-motion preferences remove decorative transitions without disabling gameplay.

Easy starts slower, accelerates gradually, uses wider obstacle gaps, and has more forgiving collision padding. Normal provides the standard pace and gaps. Hard starts faster, accelerates more quickly, uses shorter safe gaps, and applies tighter collision bounds. Procedural obstacle selection accepts controlled randomness, while minimum gaps prevent overlapping or immediate impossible sequences.

The elapsed-time animation loop uses `requestAnimationFrame`, clamps delayed frames to 50 ms, and stops while paused, finished, restarted, or unmounted. Score is a deterministic nonnegative integer based on distance, passed obstacles, and difficulty. The live display shows score, distance, speed, and difficulty; the result includes distance, obstacles passed, top speed, session best, and rating.

Only a legitimate finished run is submitted. The persisted Runner metrics are integer `distance`, `obstaclesPassed`, and `maxSpeed`. Focused pure-logic tests cover physics, collision geometry, spawning, gaps, progression, scoring, state transitions, and edge cases.

## Emoji Bounce

Emoji Bounce is implemented at `/games/emoji-bounce` as an original vertical GymFlow platform challenge. The circular GymFlow athlete bounces automatically; players steer with Arrow Left/Arrow Right or A/D to land on training platforms and climb. Large holdable Left and Right controls support touch devices, and P or the visible Pause/Resume button freezes and resumes the exact game state.

Physics, platform generation, and scoring live in a deterministic pure-logic module. The elapsed-time `requestAnimationFrame` loop clamps delayed frames to 50 ms and prevents stale loops after pause, finish, restart, or unmount. A landing is accepted only while descending, when the player's bottom crosses a platform's top and the horizontal bounds overlap. Upward and underneath contact cannot land, and the bounce impulse is applied immediately after a valid landing.

Normal training mats are stable. Moving benches travel predictably inside stored bounds and display a bidirectional marker. Boost plates display upward markers and apply a stronger bounce. Injected randomness controls bounded vertical spacing, horizontal center offsets, width variation, and platform type. Platforms are generated ahead of the camera, kept within reachable spacing limits, and removed after falling well below the camera.

Easy uses wider platforms, smaller horizontal gaps, slower moving platforms, gentler progression, and the largest recovery window. Normal uses balanced values. Hard uses narrower platforms, greater horizontal range, faster moving platforms, faster progression, and a smaller recovery window. Progression gradually narrows future platforms and increases gaps and moving-platform frequency/speed, with explicit upper bounds.

The camera follows only upward progress while world positions remain bounded. Score is a deterministic nonnegative integer derived from maximum height. The live display includes score, height, landed-platform count, and difficulty. Falling below the active area's recovery window ends the run and shows maximum height, platforms landed, boost landings, session best, rating, and restart actions.

Keyboard handling ignores editable and interactive controls. Semantic buttons, visible focus, live start/pause/finish announcements, non-color platform symbols, readable contrast, responsive layouts down to 320 px, and reduced decorative motion are provided without disabling core gameplay. Only a legitimate finished run is submitted, using integer `height`, `platformsLanded`, and `boostLandings` metrics.

## Result persistence and leaderboard

Completed results for all six games are persisted in `game_results` with the authenticated user and selected organization. Supported game keys are `reaction`, `memory`, `target-trainer`, `snake`, `runner`, and `emoji-bounce`; every game supports `easy`, `normal`, and `hard`.

The client assigns each run a UUID and submits at most once when that run reaches its legitimate finished state. The API also enforces organization/user/run uniqueness, making a repeated request idempotent without preventing later legitimate sessions. Pauses, restarts, clicks, card flips, hits, movements, and ticks are not persisted. A failed request does not hide or invalidate the local result and is not retried automatically.

The Games hub provides an organization-scoped leaderboard with game, difficulty, and all-time/today/this-week/this-month filters. It shows each user's best matching result and is paginated at 10 players per page. Ranking is deterministic: higher score first, shorter duration second, earlier completion timestamp third, with the result ID as a final stable fallback. Display names are shown; email, session, and security data are not returned.

Both endpoints require the existing authenticated session and active `X-Organization-Id` membership context. Result submission also requires the existing CSRF token. Scores, duration, supported values, game-specific metrics, and metric payload size are validated by the server before storage.

Migration `005_game_results.js` adds result persistence for existing databases. Migration `006_gym_runner.js` adds `runner`, and migration `007_emoji_bounce.js` safely extends the same game-key constraint with `emoji-bounce`; migrations 001–006 were not rewritten. Fresh installations use the project's canonical `database/mysql/gymflow.sql` snapshot through migration 001 and then safely execute the idempotent 002–007 chain. The uniqueness key `(organization_id, user_id, client_run_id)` protects a run from duplicate storage without blocking later game sessions.

## Current boundary

Gameplay remains browser-based while only final results are stored. This stage does not add game history screens, anti-cheat scoring reconstruction, offline queues, achievements, badges, streaks, tournaments, or social features.


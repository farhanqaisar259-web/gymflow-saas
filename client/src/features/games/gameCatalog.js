export const gameCatalog = Object.freeze([
  Object.freeze({
    key: "chess", title: "Chess", description: "Think ahead. Play a friend or the computer.",
    route: "/games/chess", icon: "gameChess", status: "available", local: true,
  }),
  Object.freeze({
    key: "ludo", title: "Ludo", description: "Roll, race, and bring your team home.",
    route: "/games/ludo", icon: "gameLudo", status: "available", local: true,
  }),
  Object.freeze({
    key: "reaction",
    title: "Gym Reaction",
    description: "Test your reaction speed.",
    route: "/games/reaction",
    icon: "gameReaction",
    status: "available",
  }),
  Object.freeze({
    key: "memory",
    title: "Memory Challenge",
    description: "Test your memory and concentration.",
    route: "/games/memory",
    icon: "gameMemory",
    status: "available",
  }),
  Object.freeze({
    key: "target-trainer",
    title: "Target Trainer",
    description: "Test your speed and accuracy.",
    route: "/games/target-trainer",
    icon: "gameTarget",
    status: "available",
  }),
  Object.freeze({
    key: "snake",
    title: "Gym Snake",
    description: "Classic Snake with a GymFlow twist.",
    route: "/games/snake",
    icon: "gameSnake",
    status: "available",
  }),
  Object.freeze({
    key: "runner",
    title: "Gym Runner",
    description: "Run, jump, and duck through the gym floor.",
    route: "/games/runner",
    icon: "gameRunner",
    status: "available",
  }),
  Object.freeze({
    key: "emoji-bounce",
    title: "Emoji Bounce",
    description: "Bounce across gym platforms and climb higher.",
    route: "/games/emoji-bounce",
    icon: "gameEmojiBounce",
    status: "available",
  }),
]);

export function findGame(gameKey) {
  return gameCatalog.find((game) => game.key === gameKey) || null;
}


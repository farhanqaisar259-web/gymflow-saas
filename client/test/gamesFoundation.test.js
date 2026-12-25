import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { gameCatalog, findGame } from "../src/features/games/gameCatalog.js";

const appSource = fs.readFileSync(new URL("../src/App.jsx", import.meta.url), "utf8");
const hubSource = fs.readFileSync(
  new URL("../src/features/games/GamesPage.jsx", import.meta.url), "utf8"
);
const layoutSource = fs.readFileSync(
  new URL("../src/layouts/AppLayout.jsx", import.meta.url), "utf8"
);

const expectedGames = [
  ["chess", "Chess", "Think ahead. Play a friend or the computer.", "/games/chess"],
  ["ludo", "Ludo", "Roll, race, and bring your team home.", "/games/ludo"],
  ["reaction", "Gym Reaction", "Test your reaction speed.", "/games/reaction"],
  ["memory", "Memory Challenge", "Test your memory and concentration.", "/games/memory"],
  ["target-trainer", "Target Trainer", "Test your speed and accuracy.",
    "/games/target-trainer"],
  ["snake", "Gym Snake", "Classic Snake with a GymFlow twist.", "/games/snake"],
  ["runner", "Gym Runner", "Run, jump, and duck through the gym floor.", "/games/runner"],
  ["emoji-bounce", "Emoji Bounce", "Bounce across gym platforms and climb higher.",
    "/games/emoji-bounce"],
];

test("game catalog contains every available GymFlow game", () => {
  assert.equal(gameCatalog.length, 8);
  assert.deepEqual(
    gameCatalog.map(({ key, title, description, route }) => [key, title, description, route]),
    expectedGames
  );
  assert.equal(new Set(gameCatalog.map((game) => game.key)).size, 8);
  assert.equal(new Set(gameCatalog.map((game) => game.route)).size, 8);
  assert.ok(gameCatalog.every((game) => game.icon));
  assert.equal(findGame("reaction").status, "available");
  assert.equal(findGame("memory").status, "available");
  assert.equal(findGame("target-trainer").status, "available");
  assert.equal(findGame("snake").status, "available");
  assert.equal(findGame("runner").status, "available");
  assert.equal(findGame("emoji-bounce").status, "available");
  assert.equal(findGame("reaction"), gameCatalog.find((game) => game.key === "reaction"));
  assert.equal(findGame("chess").local, true);
  assert.equal(findGame("ludo").local, true);
  assert.equal(findGame("unknown"), null);
});

test("Games hub renders its cards and navigation targets from the catalog", () => {
  assert.match(hubSource, /gameCatalog\.map\(\(game\)/);
  assert.match(hubSource, /<h2>\{game\.title\}<\/h2>/);
  assert.match(hubSource, /<p>\{game\.description\}<\/p>/);
  assert.match(hubSource, /to=\{game\.route\}/);
});

test("every catalog entry has a protected application route", () => {
  assert.match(appSource, /path="\/games" element=\{<GamesPage \/>\}/);
  for (const game of gameCatalog) {
    assert.ok(appSource.includes(`path="${game.route}"`), `Missing route for ${game.key}`);
  }
});

test("sidebar links to Games and remains active for child routes", () => {
  assert.match(layoutSource, /<NavigationLink end=\{false\} icon="gamepad"/);
  assert.match(layoutSource, /to="\/games">Games<\/NavigationLink>/);
  assert.match(layoutSource, /end=\{end\}/);
});


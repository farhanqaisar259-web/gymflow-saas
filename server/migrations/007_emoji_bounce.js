const emojiBounceGames = "('reaction','memory','target-trainer','snake','runner','emoji-bounce')";
const previousGames = "('reaction','memory','target-trainer','snake','runner')";

async function replaceGameConstraint(client, allowedGames) {
  const versionResult = await client.query("SELECT VERSION() AS version");
  const isMariaDb = String(versionResult.rows[0]?.version || "").includes("MariaDB");
  const dropClause = isMariaDb
    ? "DROP CONSTRAINT game_results_game_chk"
    : "DROP CHECK game_results_game_chk";
  await client.query(`ALTER TABLE game_results
    ${dropClause},
    ADD CONSTRAINT game_results_game_chk CHECK (game_key IN ${allowedGames})`);
}

async function up(client) {
  await replaceGameConstraint(client, emojiBounceGames);
}

async function down(client) {
  const emojiBounceResults = await client.query(
    "SELECT COUNT(*) AS total FROM game_results WHERE game_key = ?",
    ["emoji-bounce"]
  );
  if (Number(emojiBounceResults.rows[0]?.total || 0) > 0) {
    throw new Error("Cannot remove Emoji Bounce support while emoji-bounce results exist.");
  }
  await replaceGameConstraint(client, previousGames);
}

module.exports = {
  up,
  down,
  replaceGameConstraint,
  emojiBounceGames,
  previousGames,
};

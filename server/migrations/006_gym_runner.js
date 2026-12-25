const runnerGames = "('reaction','memory','target-trainer','snake','runner')";
const previousGames = "('reaction','memory','target-trainer','snake')";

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
  await replaceGameConstraint(client, runnerGames);
}

async function down(client) {
  const runnerResults = await client.query(
    "SELECT COUNT(*) AS total FROM game_results WHERE game_key = ?",
    ["runner"]
  );
  if (Number(runnerResults.rows[0]?.total || 0) > 0) {
    throw new Error("Cannot remove Gym Runner support while runner results exist.");
  }
  await replaceGameConstraint(client, previousGames);
}

module.exports = { up, down, replaceGameConstraint, runnerGames, previousGames };

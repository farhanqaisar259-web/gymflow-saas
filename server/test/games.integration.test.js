const { after, test } = require("node:test");
const assert = require("node:assert/strict");
const { randomUUID } = require("node:crypto");
const pool = require("../src/db/pool");
const { createApp } = require("../src/app");
const { hashPassword } = require("../src/modules/auth/password");

const enabled = require("./helpers/test-database").databaseTestsEnabled();
const password = "Games integration 123!";
after(async () => pool.end());

function cookies(response) {
  const values = response.headers.getSetCookie?.() || [response.headers.get("set-cookie")].filter(Boolean);
  const jar = values.map((value) => value.split(";", 1)[0]).join("; ");
  const csrf = /(?:^|; )gym_csrf=([^;]+)/.exec(jar)?.[1];
  return { jar, csrf: csrf && decodeURIComponent(csrf) };
}

function resultBody(overrides = {}) {
  return {
    runId: randomUUID(),
    game: "reaction",
    difficulty: "normal",
    score: 3000,
    durationMs: 12000,
    metrics: {
      successfulReactions: 5,
      falseStarts: 0,
      fastestMs: 200,
      slowestMs: 350,
      averageMs: 275,
    },
    ...overrides,
  };
}

test("game result API enforces auth, validation, idempotency, tenant isolation, and ranking",
  { skip: !enabled }, async () => {
    const suffix = randomUUID().slice(0, 8);
    const organizations = [randomUUID(), randomUUID()];
    const users = [randomUUID(), randomUUID(), randomUUID(), randomUUID()];
    const memberships = users.map(() => randomUUID());
    const server = createApp().listen(0);
    await new Promise((resolve) => server.once("listening", resolve));
    const base = `http://127.0.0.1:${server.address().port}/api/v1`;
    const request = (path, options = {}) => fetch(`${base}${path}`, options);

    try {
      await pool.query("INSERT INTO organizations (id,name,slug) VALUES (?,?,?),(?,?,?)", [
        organizations[0], "Games Org A", `games-a-${suffix}`,
        organizations[1], "Games Org B", `games-b-${suffix}`,
      ]);
      for (let index = 0; index < users.length; index += 1) {
        await pool.query("INSERT INTO users (id,email,display_name) VALUES (?,?,?)", [
          users[index], `games-${suffix}-${index}@example.com`, `Player ${index + 1}`,
        ]);
        await pool.query("INSERT INTO user_credentials (user_id,password_hash) VALUES (?,?)", [
          users[index], await hashPassword(password),
        ]);
        const organizationId = index === 3 ? organizations[1] : organizations[0];
        await pool.query(`INSERT INTO organization_memberships
          (id,organization_id,user_id) VALUES (?,?,?)`,
        [memberships[index], organizationId, users[index]]);
      }

      const sessions = [];
      for (let index = 0; index < users.length; index += 1) {
        const login = await request("/auth/login", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ email: `games-${suffix}-${index}@example.com`, password }),
        });
        assert.equal(login.status, 200);
        sessions.push(cookies(login));
      }
      const headersFor = (index) => ({
        "Content-Type": "application/json",
        Cookie: sessions[index].jar,
        "X-CSRF-Token": sessions[index].csrf,
        "X-Organization-Id": index === 3 ? organizations[1] : organizations[0],
      });

      assert.equal((await request("/games/leaderboard?game=reaction")).status, 401);
      assert.equal((await request("/games/results", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify(resultBody()),
      })).status, 401);
      const missingCsrfHeaders = { ...headersFor(0) };
      delete missingCsrfHeaders["X-CSRF-Token"];
      assert.equal((await request("/games/results", {
        method: "POST", headers: missingCsrfHeaders, body: JSON.stringify(resultBody()),
      })).status, 403);

      const bodies = [
        resultBody({ score: 4000, durationMs: 8000 }),
        resultBody({ score: 5000, durationMs: 7000 }),
        resultBody({ score: 5000, durationMs: 7000 }),
        resultBody({ score: 9000, durationMs: 1000 }),
      ];
      for (let index = 0; index < bodies.length; index += 1) {
        const response = await request("/games/results", {
          method: "POST", headers: headersFor(index), body: JSON.stringify(bodies[index]),
        });
        assert.equal(response.status, 201);
        const created = (await response.json()).data;
        assert.equal(created.game, "reaction");
        assert.deepEqual(created.metrics, bodies[index].metrics);
      }
      await pool.query("UPDATE game_results SET completed_at=? WHERE client_run_id=?", [
        "2026-01-01 00:00:00.000", bodies[1].runId,
      ]);
      await pool.query("UPDATE game_results SET completed_at=? WHERE client_run_id=?", [
        "2026-01-02 00:00:00.000", bodies[2].runId,
      ]);
      const alternateDifficulty = resultBody({ difficulty: "easy", score: 9999 });
      assert.equal((await request("/games/results", {
        method: "POST", headers: headersFor(0), body: JSON.stringify(alternateDifficulty),
      })).status, 201);
      const runnerResult = resultBody({
        game: "runner",
        difficulty: "hard",
        score: 6400,
        durationMs: 42000,
        metrics: { distance: 380, obstaclesPassed: 8, maxSpeed: 472 },
      });
      assert.equal((await request("/games/results", {
        method: "POST", headers: headersFor(0), body: JSON.stringify(runnerResult),
      })).status, 201);
      const emojiBounceResult = resultBody({
        game: "emoji-bounce",
        difficulty: "normal",
        score: 7200,
        durationMs: 48000,
        metrics: { height: 72, platformsLanded: 13, boostLandings: 2 },
      });
      assert.equal((await request("/games/results", {
        method: "POST", headers: headersFor(0), body: JSON.stringify(emojiBounceResult),
      })).status, 201);

      const duplicate = await request("/games/results", {
        method: "POST", headers: headersFor(0), body: JSON.stringify(bodies[0]),
      });
      assert.equal(duplicate.status, 201);
      const duplicateCount = await pool.query(
        "SELECT COUNT(*) AS total FROM game_results WHERE organization_id=? AND user_id=? AND client_run_id=?",
        [organizations[0], users[0], bodies[0].runId]
      );
      assert.equal(Number(duplicateCount.rows[0].total), 1);

      for (const body of [
        resultBody({ game: "bad" }),
        resultBody({ difficulty: "bad" }),
        resultBody({ score: -1 }),
        resultBody({ durationMs: 86400001 }),
        resultBody({ metrics: [] }),
      ]) {
        assert.equal((await request("/games/results", {
          method: "POST", headers: headersFor(0), body: JSON.stringify(body),
        })).status, 422);
      }

      const leaderboard = await request(
        "/games/leaderboard?game=reaction&difficulty=normal&period=overall&page=1&pageSize=10",
        { headers: headersFor(0) }
      );
      assert.equal(leaderboard.status, 200);
      const payload = await leaderboard.json();
      assert.equal(payload.meta.total, 3);
      assert.deepEqual(payload.data.map((item) => item.player), ["Player 2", "Player 3", "Player 1"]);
      assert.deepEqual(payload.data.map((item) => item.rank), [1, 2, 3]);
      assert.ok(payload.data.every((item) => !Object.hasOwn(item, "email")));

      const easyLeaderboard = await request(
        "/games/leaderboard?game=reaction&difficulty=easy",
        { headers: headersFor(0) }
      );
      const easyPayload = await easyLeaderboard.json();
      assert.equal(easyPayload.meta.total, 1);
      assert.equal(easyPayload.data[0].score, 9999);
      for (const period of ["today", "week", "month"]) {
        const periodResponse = await request(
          `/games/leaderboard?game=reaction&difficulty=easy&period=${period}`,
          { headers: headersFor(0) }
        );
        const periodPayload = await periodResponse.json();
        assert.equal(periodPayload.meta.total, 1);
      }
      const runnerLeaderboard = await request(
        "/games/leaderboard?game=runner&difficulty=hard",
        { headers: headersFor(0) }
      );
      const runnerPayload = await runnerLeaderboard.json();
      assert.equal(runnerPayload.meta.total, 1);
      assert.equal(runnerPayload.data[0].score, 6400);
      const emojiBounceLeaderboard = await request(
        "/games/leaderboard?game=emoji-bounce&difficulty=normal",
        { headers: headersFor(0) }
      );
      const emojiBouncePayload = await emojiBounceLeaderboard.json();
      assert.equal(emojiBouncePayload.meta.total, 1);
      assert.equal(emojiBouncePayload.data[0].score, 7200);

      const paged = await request(
        "/games/leaderboard?game=reaction&difficulty=normal&page=2&pageSize=1",
        { headers: headersFor(0) }
      );
      assert.equal((await paged.json()).data[0].rank, 2);
      const empty = await request("/games/leaderboard?game=snake&difficulty=hard", {
        headers: headersFor(0),
      });
      assert.deepEqual((await empty.json()).data, []);

      const otherLeaderboard = await request(
        "/games/leaderboard?game=reaction&difficulty=normal",
        { headers: headersFor(3) }
      );
      const otherPayload = await otherLeaderboard.json();
      assert.equal(otherPayload.meta.total, 1);
      assert.equal(otherPayload.data[0].player, "Player 4");
      assert.equal((await request("/games/leaderboard?game=reaction", {
        headers: { ...headersFor(0), "X-Organization-Id": organizations[1] },
      })).status, 403);
      assert.equal((await request("/games/results", {
        method: "POST",
        headers: { ...headersFor(0), "X-Organization-Id": organizations[1] },
        body: JSON.stringify(resultBody()),
      })).status, 403);

      const stored = await pool.query(`SELECT organization_id,user_id,game_key,difficulty,
          score,duration_ms,metrics_json FROM game_results WHERE client_run_id=?`,
      [bodies[0].runId]);
      assert.equal(stored.rows[0].organization_id, organizations[0]);
      assert.equal(stored.rows[0].user_id, users[0]);
      assert.equal(stored.rows[0].game_key, "reaction");
      assert.equal(stored.rows[0].difficulty, "normal");
    } finally {
      await pool.query("DELETE FROM game_results WHERE organization_id IN (?,?)", organizations);
      await pool.query("DELETE FROM security_audit_logs WHERE organization_id IN (?,?)", organizations);
      await pool.query(`DELETE FROM user_sessions WHERE user_id IN (${users.map(() => "?").join(",")})`, users);
      await pool.query(`DELETE FROM organization_memberships WHERE user_id IN (${users.map(() => "?").join(",")})`, users);
      await pool.query(`DELETE FROM user_credentials WHERE user_id IN (${users.map(() => "?").join(",")})`, users);
      await pool.query(`DELETE FROM users WHERE id IN (${users.map(() => "?").join(",")})`, users);
      await pool.query("DELETE FROM organizations WHERE id IN (?,?)", organizations);
      await new Promise((resolve) => { server.close(resolve); server.closeAllConnections?.(); });
    }
  });

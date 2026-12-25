// Run after npm run build. Real Chrome, production React/worker bundles, fixture
// authentication on an isolated loopback server. No production API is contacted.
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { spawn } from "node:child_process";
import { access, mkdir, mkdtemp, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../", import.meta.url));
const dist = path.join(root, "dist");
const artifacts = path.join(root, "test-artifacts", "board-games");
const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
let chrome, socket;
const failures = [], networkWrites = [];
const server = createServer(async (req, res) => {
  const pathname = new URL(req.url, "http://127.0.0.1").pathname;
  if (pathname.startsWith("/api/")) {
    res.setHeader("Content-Type", "application/json");
    if (req.method !== "GET") networkWrites.push(pathname);
    if (pathname === "/api/v1/auth/me") res.end(JSON.stringify({ data: {
      user: { id: "test-user", displayName: "Game Tester" },
      organizations: [{ id: "test-org", name: "Games Test", permissions: [] }],
    } }));
    else if (pathname.startsWith("/api/v1/games/leaderboard")) res.end(JSON.stringify({ data: [], meta: { page: 1, pageSize: 10, total: 0 } }));
    else { res.statusCode = 404; res.end(JSON.stringify({ error: { message: "No test API for this path." } })); }
    return;
  }
  try {
    const resolved = path.resolve(dist, `.${decodeURIComponent(pathname)}`);
    if (!resolved.startsWith(dist + path.sep) && resolved !== dist) { res.writeHead(403).end(); return; }
    const filename = path.extname(resolved) ? resolved : path.join(dist, "index.html");
    const bytes = await readFile(filename);
    res.setHeader("Content-Type", { ".js": "text/javascript", ".css": "text/css", ".html": "text/html", ".svg": "image/svg+xml" }[path.extname(filename)] || "application/octet-stream");
    res.end(bytes);
  } catch { res.writeHead(404).end(); }
});

try {
  await access(path.join(dist, "index.html"));
  await mkdir(artifacts, { recursive: true });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const base = `http://127.0.0.1:${server.address().port}`;
  const profile = await mkdtemp(path.join(tmpdir(), "gymflow-games-browser-"));
  const executable = process.env.CHROME_PATH || "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe";
  await access(executable);
  chrome = spawn(executable, ["--headless=new", "--disable-gpu", "--no-first-run", "--no-default-browser-check",
    "--remote-debugging-port=0", `--user-data-dir=${profile}`, "about:blank"], { windowsHide: true, stdio: "ignore" });
  let launchError;
  chrome.on("error", (error) => { launchError = error; });
  let port;
  for (let i = 0; i < 100; i++) {
    if (launchError) throw launchError;
    try { port = Number((await readFile(path.join(profile, "DevToolsActivePort"), "utf8")).split("\n")[0]); break; } catch { await delay(100); }
  }
  if (!port) throw new Error("Chrome did not expose its isolated debugging port.");
  const target = await (await fetch(`http://127.0.0.1:${port}/json/new?about:blank`, { method: "PUT" })).json();
  socket = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((resolve, reject) => { socket.onopen = resolve; socket.onerror = reject; });
  let requestId = 0;
  const pending = new Map();
  socket.onmessage = (event) => {
    const message = JSON.parse(event.data);
    if (message.id) {
      const request = pending.get(message.id); pending.delete(message.id);
      if (message.error) request?.reject(new Error(message.error.message)); else request?.resolve(message.result);
    } else if (message.method === "Runtime.exceptionThrown") failures.push(message.params.exceptionDetails.exception?.description || message.params.exceptionDetails.text);
  };
  function cdp(method, params = {}) {
    return new Promise((resolve, reject) => { const id = ++requestId; pending.set(id, { resolve, reject }); socket.send(JSON.stringify({ id, method, params })); });
  }
  async function evaluate(expression) {
    const result = await cdp("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true });
    if (result.exceptionDetails) throw new Error(result.exceptionDetails.exception?.description || "Browser evaluation failed.");
    return result.result?.value;
  }
  async function until(expression, label, timeout = 12000) {
    const start = Date.now();
    while (Date.now() - start < timeout) { if (await evaluate(`Boolean(${expression})`)) return; await delay(80); }
    throw new Error(`Timed out: ${label}`);
  }
  async function button(label, dialog = false) {
    const scope = dialog ? "document.querySelector('[role=dialog]')" : "document";
    const clicked = await evaluate(`(() => { const el = [...${scope}.querySelectorAll('button')].find(b => b.textContent.trim() === ${JSON.stringify(label)}); if (!el || el.disabled) return false; el.click(); return true; })()`);
    assert.equal(clicked, true, `button available: ${label}`);
    await delay(40);
  }
  async function select(label, value) {
    assert.equal(await evaluate(`(() => { const field = [...document.querySelectorAll('label')].find(l => [...l.childNodes].filter(n => n.nodeType === 3).map(n => n.textContent).join('').trim() === ${JSON.stringify(label)}); const el = field?.querySelector('select'); if (!el) return false; el.value = ${JSON.stringify(value)}; el.dispatchEvent(new Event('change', {bubbles:true})); return true; })()`), true, `select available: ${label}`);
    await delay(40);
  }
  async function square(name) { await evaluate(`document.querySelector('[data-square="${name}"]').click()`); await delay(30); }
  const plies = "Number(document.querySelector('.board-history h2 small')?.textContent.split(' ')[0])";
  async function screenshot(name) {
    const { data } = await cdp("Page.captureScreenshot", { format: "png", captureBeyondViewport: false });
    await writeFile(path.join(artifacts, name + ".png"), Buffer.from(data, "base64"));
  }
  await cdp("Page.enable"); await cdp("Runtime.enable");
  await cdp("Emulation.setDeviceMetricsOverride", { width: 1280, height: 980, deviceScaleFactor: 1, mobile: false });
  // Only 1-byte dice samples are controlled. UUID generation and all game rules
  // remain the production implementations; fairness is tested independently.
  await cdp("Page.addScriptToEvaluateOnNewDocument", { source: `window.__diceQueue=[]; const originalRandom=crypto.getRandomValues.bind(crypto); crypto.getRandomValues=(bytes)=>{ if(bytes instanceof Uint8Array && bytes.length===1 && window.__diceQueue.length){bytes[0]=window.__diceQueue.shift()-1;return bytes;}return originalRandom(bytes);};` });
  await cdp("Page.navigate", { url: base + "/games" });
  await until("document.querySelectorAll('.game-card').length === 8", "eight game cards");
  await evaluate("document.querySelector('a[aria-label=\"Play Chess\"]').click()");
  await until("document.querySelector('.board-setup')", "Chess route");
  await select("Play mode", "local"); await button("Start Game");
  await until("document.querySelectorAll('.chess-square').length === 64", "chessboard");
  await square("e2"); await square("e4"); await square("e7"); await square("e5"); await square("g1"); await square("f3");
  assert.equal(await evaluate(plies), 3);
  await delay(900); assert.equal(await evaluate(plies), 3, "local mode has no automatic opponent");
  await button("Undo Move"); assert.equal(await evaluate(plies), 2);
  await button("Flip Board"); assert.equal(await evaluate("document.querySelector('.chess-square').dataset.square"), "h1");
  await screenshot("chess-desktop");
  console.log("PASS browser: hub navigation, local chess, turn order, SAN, undo, board flip");

  await button("New Game"); await button("New Game", true);
  await select("Play mode", "computer");
  await evaluate("document.querySelector('input[value=easy]').click()");
  await button("Start Game"); await square("e2"); await square("e4");
  await until(`${plies} === 2`, "real worker computer reply");
  await button("Hint"); await until("document.querySelector('.board-hint')", "real worker hint");
  assert.equal(await evaluate(plies), 2, "hint does not move for the player");
  await button("Undo Move"); assert.equal(await evaluate(plies), 0);
  await square("d2"); await square("d4");
  await button("Restart Game"); await button("Restart Game", true);
  await delay(800); assert.equal(await evaluate(plies), 0, "restart rejects a pending computer reply");
  console.log("PASS browser: actual chess worker, hint, paired undo, restart during computation");

  await button("New Game"); await button("New Game", true);
  await select("Your side", "b"); await button("Start Game");
  await until(`${plies} === 1`, "computer opens as White");
  await square("e7"); await square("e5"); await until(`${plies} === 3`, "computer second turn");
  await button("Resign"); await button("Resign", true);
  await until("document.querySelector('[aria-label=\"Chess result\"]')", "resignation result");
  console.log("PASS browser: play Black, computer opens, second exchange, resign result");

  await cdp("Page.navigate", { url: base + "/games/ludo" });
  await until("document.querySelector('.ludo-presets')", "Ludo route");
  await button("Local Multiplayer"); await button("Start Game");
  await evaluate("window.__diceQueue=[6,1,6,2]");
  await button("Roll Dice");
  assert.equal(await evaluate("document.querySelectorAll('.ludo-token-choice:not(:disabled)').length"), 4);
  await evaluate("document.querySelector('.ludo-token-choice').click()"); await delay(40);
  await button("Roll Dice"); await evaluate("document.querySelector('.ludo-token-choice').click()"); await delay(40);
  await button("Roll Dice"); await evaluate("document.querySelector('.ludo-token-choice').click()"); await delay(40);
  await button("Roll Dice"); await evaluate("document.querySelector('.ludo-token-choice').click()"); await delay(40);
  const events = await evaluate("document.querySelectorAll('.ludo-history li').length");
  assert.equal(events, 8);
  await delay(1000); assert.equal(await evaluate("document.querySelectorAll('.ludo-history li').length"), events);
  assert.equal(await evaluate("document.querySelector('.board-turn strong').textContent"), "Player 1 · red");
  await screenshot("ludo-desktop");
  console.log("PASS browser: local Ludo dice, four legal choices, token moves, extra turns, no computer actions");

  await button("New Game"); await button("New Game", true);
  await button("Play Against Computer"); await select("Number of players", "4");
  await select("Player 2 difficulty", "easy"); await select("Player 4 difficulty", "hard");
  await button("Start Game"); await evaluate("window.__diceQueue=[1,1,1,1]"); await button("Roll Dice");
  await until("document.querySelectorAll('.ludo-history li').length === 4", "three computer players roll automatically");
  assert.equal(await evaluate("document.querySelector('.board-turn strong').textContent"), "Player 1 · red");
  await button("Restart Game"); await button("Restart Game", true);
  assert.equal(await evaluate("document.querySelectorAll('.ludo-history li').length"), 0);
  console.log("PASS browser: one human plus three automatic opponents and clean restart");

  await cdp("Emulation.setDeviceMetricsOverride", { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
  await delay(100);
  assert.equal(await evaluate("document.documentElement.scrollWidth <= innerWidth"), true, "Ludo fits mobile width");
  await screenshot("ludo-mobile");
  await cdp("Page.navigate", { url: base + "/games/chess" });
  await until("document.querySelector('.board-setup')", "mobile Chess setup"); await select("Play mode", "local"); await button("Start Game");
  await square("e2"); await square("e4");
  assert.equal(await evaluate("document.documentElement.scrollWidth <= innerWidth"), true, "Chess fits mobile width");
  await screenshot("chess-mobile");
  assert.equal(failures.length, 0, failures.join("\n"));
  assert.deepEqual(networkWrites, [], "board games never write to an API");
  console.log("PASS browser: mobile boards, zero runtime exceptions, zero API writes");
  console.log("Browser verification passed. Authentication was a test fixture; moves and workers were real.");
} catch (error) {
  console.error(error.message); process.exitCode = 1;
} finally {
  socket?.close();
  chrome?.kill();
  server.closeAllConnections();
  await new Promise((resolve) => server.close(resolve));
}

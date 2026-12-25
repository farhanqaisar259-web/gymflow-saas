// Run after npm run build. Uses production assets and fixture authentication on loopback only.
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { spawn } from "node:child_process";
import { access, mkdir, mkdtemp, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../", import.meta.url));
const dist = path.join(root, "dist");
const artifacts = path.join(root, "test-artifacts", "navigation");
const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const permissions = [
  "people.read", "members.read", "attendance.read", "membership_plans.read", "admissions.view",
  "employees.read", "hr.departments.read", "trainers.read", "products.read", "inventory.read",
  "files.read", "reports.view", "accounting.ledger.view", "customers.ledger.view", "vouchers.view",
  "accounting.reports.view", "users.read", "roles.read", "settings.appearance.manage",
];
const expectedLinks = [
  "/dashboard", "/ai", "/messages", "/games", "/people", "/members", "/attendance",
  "/membership-plans", "/admissions", "/hr", "/hr/departments", "/trainers", "/products",
  "/commerce", "/files", "/reports", "/accounting", "/accounting/customer-ledgers",
  "/accounting/vouchers", "/accounting/reports", "/users", "/roles", "/settings/appearance", "/profile",
].sort();
let chrome, socket;
const failures = [];
const originalAppearance = {
  primary: "#2563eb", accent: "#15803d", background: "#f4f7fb", surface: "#ffffff",
  text: "#172033", muted: "#667085", border: "#dfe5ee", danger: "#c81e1e",
  surfaceStyle: "solid", radius: 12, density: "comfortable", motion: "standard",
  fontScale: 1, shadow: "soft", sidebarStyle: "original", pageWidth: "wide", glow: "none",
};

const server = createServer(async (req, res) => {
  const pathname = new URL(req.url, "http://127.0.0.1").pathname;
  if (pathname.startsWith("/api/")) {
    res.setHeader("Content-Type", "application/json");
    if (pathname === "/api/v1/auth/me") res.end(JSON.stringify({ data: {
      user: { id: "navigation-user", displayName: "Navigation Manager", email: "manager@example.test" },
      organizations: [{ id: "navigation-org", name: "Navigation Test", permissions, roles: ["manager"] }],
    } }));
    else if (pathname === "/api/v1/settings/appearance") res.end(JSON.stringify({ data: { customized: false, settings: originalAppearance } }));
    else { res.statusCode = 404; res.end(JSON.stringify({ error: { message: "Unknown fixture endpoint" } })); }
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
  const profile = await mkdtemp(path.join(tmpdir(), "gymflow-navigation-browser-"));
  const executable = process.env.CHROME_PATH || "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe";
  await access(executable);
  chrome = spawn(executable, ["--headless=new", "--disable-gpu", "--no-first-run", "--no-default-browser-check", "--remote-debugging-port=0", `--user-data-dir=${profile}`, "about:blank"], { windowsHide: true, stdio: "ignore" });
  let port;
  for (let index = 0; index < 100; index++) {
    try { port = Number((await readFile(path.join(profile, "DevToolsActivePort"), "utf8")).split("\n")[0]); break; }
    catch { await delay(100); }
  }
  if (!port) throw new Error("Chrome debugging port unavailable.");
  const target = await (await fetch(`http://127.0.0.1:${port}/json/new?about:blank`, { method: "PUT" })).json();
  socket = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((resolve, reject) => { socket.onopen = resolve; socket.onerror = reject; });
  let requestId = 0;
  const pending = new Map();
  socket.onmessage = (event) => {
    const message = JSON.parse(event.data);
    if (message.id) {
      const request = pending.get(message.id); pending.delete(message.id);
      if (message.error) request?.reject(new Error(message.error.message));
      else request?.resolve(message.result);
    } else if (message.method === "Runtime.exceptionThrown") failures.push(message.params.exceptionDetails.exception?.description || message.params.exceptionDetails.text);
  };
  const cdp = (method, params = {}) => new Promise((resolve, reject) => {
    const id = ++requestId; pending.set(id, { resolve, reject }); socket.send(JSON.stringify({ id, method, params }));
  });
  const evaluate = async (expression) => {
    const result = await cdp("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true });
    if (result.exceptionDetails) throw new Error(result.exceptionDetails.exception?.description || "Browser evaluation failed.");
    return result.result?.value;
  };
  const until = async (expression, label) => {
    for (let index = 0; index < 150; index++) { if (await evaluate(`Boolean(${expression})`)) return; await delay(80); }
    throw new Error(`Timed out: ${label}`);
  };
  const toggle = async (label) => {
    assert.equal(await evaluate(`(() => { const button=[...document.querySelectorAll('.nav-group__toggle')].find(item=>item.textContent.trim()===${JSON.stringify(label)}); if(!button)return false; button.click(); return true; })()`), true);
    await delay(50);
  };
  const screenshot = async (name) => {
    const { data } = await cdp("Page.captureScreenshot", { format: "png", captureBeyondViewport: false });
    await writeFile(path.join(artifacts, `${name}.png`), Buffer.from(data, "base64"));
  };

  await cdp("Page.enable"); await cdp("Runtime.enable");
  await cdp("Emulation.setDeviceMetricsOverride", { width: 1440, height: 1000, deviceScaleFactor: 1, mobile: false });
  await cdp("Page.navigate", { url: `${base}/settings/appearance` });
  await until("document.querySelector('.appearance-settings')", "appearance page");
  const links = await evaluate("[...new Set([...document.querySelectorAll('#app-navigation a[href]')].map(link=>new URL(link.href).pathname))].sort()");
  assert.deepEqual(links, expectedLinks, "all existing sidebar routes remain reachable in the DOM");
  assert.equal(await evaluate("[...document.querySelectorAll('.nav-group__toggle')].find(item=>item.textContent.trim()==='Administration').getAttribute('aria-expanded')"), "true");
  await toggle("Member management");
  assert.equal(await evaluate("[...document.querySelectorAll('.nav-group__toggle')].find(item=>item.textContent.trim()==='Member management').getAttribute('aria-expanded')"), "true");
  assert.equal(await evaluate("document.querySelector('a[href=\"/members\"]')?.textContent.trim()"), "Members");
  await toggle("Human resources");
  assert.equal(await evaluate("document.querySelector('a[href=\"/hr/departments\"]')?.textContent.trim()"), "Departments");
  await screenshot("navigation-desktop");

  await cdp("Emulation.setDeviceMetricsOverride", { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
  await delay(120);
  assert.equal(await evaluate("document.documentElement.scrollWidth<=innerWidth"), true);
  assert.equal(await evaluate("(()=>{const button=document.querySelector('[aria-label=\"Open navigation\"]');button.click();return button.getAttribute('aria-expanded');})()"), "false");
  await until("document.querySelector('.sidebar').classList.contains('sidebar--open')", "mobile navigation");
  assert.equal(await evaluate("document.querySelector('[aria-label=\"Application navigation\"]')!==null"), true);
  await screenshot("navigation-mobile");
  assert.equal(failures.length, 0, failures.join("\n"));
  console.log("PASS: all 24 existing sidebar destinations preserved, collapsible groups accessible, active group expanded, desktop/mobile layouts stable.");
  console.log("Authentication/API are fixtures; the production React bundle and real Chrome behavior are exercised.");
} catch (error) {
  console.error(error.message); process.exitCode = 1;
} finally {
  socket?.close(); chrome?.kill(); server.closeAllConnections();
  await new Promise((resolve) => server.close(resolve));
}

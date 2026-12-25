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
const artifacts = path.join(root, "test-artifacts", "messages");
const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
let chrome, socket;
const failures = [], networkWrites = [];
let inboxReads = 0, detailReads = 0;
const fixtureMessages = [{ id: "first", senderUserId: "manager", senderName: "Manager", body: "Welcome to team chat", createdAt: new Date().toISOString() }];
const server = createServer(async (req, res) => {
  const pathname = new URL(req.url, "http://127.0.0.1").pathname;
  if (pathname.startsWith("/api/")) {
    res.setHeader("Content-Type", "application/json");
    if (req.method !== "GET") networkWrites.push(pathname);
    if (pathname === "/api/v1/auth/me") res.end(JSON.stringify({ data: {
      user: { id: "test-user", displayName: "Admission Staff" },
      organizations: [{ id: "test-org", name: "Messaging Test", permissions: [] }],
    } }));
    else if (pathname === "/api/v1/messages/people") res.end(JSON.stringify({ data: [{id:"manager",displayName:"Manager",email:"manager@example.test",roles:"Manager"}] }));
    else if (pathname === "/api/v1/messages/threads") {
      inboxReads++;
      res.end(JSON.stringify({ data: [{id:"thread",subject:"Admissions team",participantNames:"Manager",lastMessage:fixtureMessages.at(-1).body,lastMessageAt:fixtureMessages.at(-1).createdAt,unreadCount:1}] }));
    } else if (pathname === "/api/v1/messages/threads/thread") {
      detailReads++;
      res.end(JSON.stringify({ data: {thread:{id:"thread",subject:"Admissions team"},participants:[{id:"manager",displayName:"Manager"}],messages:fixtureMessages} }));
    } else if (pathname.endsWith("/read")) res.end(JSON.stringify({data:{read:true}}));
    else if (pathname.endsWith("/messages") && req.method === "POST") {
      let body=""; for await (const chunk of req) body+=chunk;
      fixtureMessages.push({id:"sent",senderUserId:"test-user",senderName:"Admission Staff",body:JSON.parse(body).message,createdAt:new Date().toISOString()});
      res.end(JSON.stringify({data:{id:"sent"}}));
    } else { res.statusCode=404; res.end(JSON.stringify({error:{message:"Unknown fixture endpoint"}})); }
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
  const profile = await mkdtemp(path.join(tmpdir(), "gymflow-messages-browser-"));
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
  async function screenshot(name) {
    const { data } = await cdp("Page.captureScreenshot", { format: "png", captureBeyondViewport: false });
    await writeFile(path.join(artifacts, name + ".png"), Buffer.from(data, "base64"));
  }
  await cdp("Page.enable"); await cdp("Runtime.enable");
  await cdp("Emulation.setDeviceMetricsOverride", { width: 1280, height: 980, deviceScaleFactor: 1, mobile: false });
  await cdp("Page.navigate", { url: base + "/messages" });
  await until("document.querySelector('.message-thread')", "inbox");
  await evaluate("window.__navigationMarker = 'same-page'; document.querySelector('.message-thread').click()");
  await until("document.querySelector('.message-bubble')", "conversation");
  await evaluate(`(() => { const input=document.querySelector('#staff-message'); Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype,'value').set.call(input,'Preserved draft'); input.dispatchEvent(new Event('input',{bubbles:true})); })()`);
  fixtureMessages.push({id:"incoming",senderUserId:"manager",senderName:"Manager",body:"New message received automatically",createdAt:new Date().toISOString()});
  await until("document.querySelector('.message-list')?.textContent.includes('New message received automatically')", "incoming message without reload");
  assert.equal(await evaluate("window.__navigationMarker"), "same-page");
  assert.equal(await evaluate("document.querySelector('#staff-message').value"), "Preserved draft");
  await button("Send");
  await until("document.querySelector('.message-bubble--mine')?.textContent.includes('Preserved draft')", "sent reply");
  assert.ok(inboxReads >= 2 && detailReads >= 2);
  await screenshot("messages-desktop");
  await cdp("Emulation.setDeviceMetricsOverride", { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
  await delay(100);
  assert.equal(await evaluate("document.documentElement.scrollWidth <= innerWidth"), true, "mobile width");
  assert.equal(await evaluate("getComputedStyle(document.querySelector('.message-threads')).display"), "none");
  await screenshot("messages-mobile");
  await button("← All chats");
  await button("New chat");
  await until("document.querySelector('.message-recipient-list')?.textContent.includes('manager@example.test')", "contact directory");
  assert.equal(failures.length,0,failures.join("\n"));
  console.log("PASS: automatic incoming messages without navigation, draft preservation, sending, contact directory, mobile layout, zero runtime exceptions.");
  console.log("Authentication and API data are fixtures; production React bundle and browser behavior are real.");
} catch (error) {
  console.error(error.message); process.exitCode = 1;
} finally {
  socket?.close(); chrome?.kill(); server.closeAllConnections();
  await new Promise(resolve => server.close(resolve));
}


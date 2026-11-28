// A very small driver for headless Chrome over its DevTools protocol, using only Node's own WebSocket.
import { spawn } from "node:child_process";
import { existsSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const CANDIDATES = [
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  "/Applications/Chromium.app/Contents/MacOS/Chromium",
  "/usr/bin/google-chrome", "/usr/bin/chromium", "/usr/bin/chromium-browser",
];

export function findChrome(env = process.env) {
  const found = env.CHROME_PATH ? [env.CHROME_PATH].filter(existsSync) : CANDIDATES.filter(existsSync);
  return found[0] ?? null;
}

export async function launchChrome({ path = findChrome(), timeoutMs = 60000 } = {}) {
  if (!path) throw new Error("Chrome was not found. Set CHROME_PATH to a Chrome or Chromium program.");
  const profile = mkdtempSync(join(tmpdir(), "mesurado-chrome-"));
  // Every host name except this computer resolves to nothing, so the run cannot reach the internet.
  const child = spawn(path, [
    "--headless=new", "--remote-debugging-port=0", `--user-data-dir=${profile}`, "--no-first-run", "--no-default-browser-check",
    "--disable-background-networking", "--disable-component-update", "--disable-sync", "--disable-extensions",
    "--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE localhost", "about:blank",
  ], { stdio: ["ignore", "ignore", "pipe"] });
  const exited = new Promise((resolve) => child.once("exit", resolve));

  const stop = async () => {
    child.kill();
    await exited;
    rmSync(profile, { recursive: true, force: true, maxRetries: 5 });
  };

  try {
    const endpoint = await new Promise((resolve, reject) => {
      let log = "";
      const timer = setTimeout(() => reject(new Error("Chrome did not start in time")), timeoutMs);
      child.once("error", reject);
      child.once("exit", (code) => reject(new Error(`Chrome exited (${code}) before it was ready: ${log.slice(-500)}`)));
      child.stderr.on("data", (data) => {
        log = (log + data).slice(-4000);
        const m = log.match(/DevTools listening on (ws:\/\/\S+)/);
        if (m) {
          clearTimeout(timer);
          resolve(m[1]);
        }
      });
    });
    const socket = new WebSocket(endpoint);
    await new Promise((resolve, reject) => {
      socket.addEventListener("open", resolve, { once: true });
      socket.addEventListener("error", () => reject(new Error("Could not connect to Chrome")), { once: true });
    });
    return await session(socket, stop, timeoutMs);
  } catch (error) {
    await stop();
    throw error;
  }
}

async function session(socket, stop, timeoutMs) {
  const waiting = new Map();
  const requests = []; // every URL the page asked for
  let nextId = 0;
  socket.addEventListener("message", ({ data }) => {
    const message = JSON.parse(data);
    if (message.method === "Network.requestWillBeSent") requests.push(message.params.request.url);
    const request = waiting.get(message.id);
    if (!request) return;
    waiting.delete(message.id);
    clearTimeout(request.timer);
    if (message.error) request.reject(new Error(`${request.method}: ${message.error.message}`));
    else request.resolve(message.result);
  });
  const send = (method, params = {}, sessionId) =>
    new Promise((resolve, reject) => {
      const id = ++nextId;
      const timer = setTimeout(() => reject(new Error(`${method} timed out`)), timeoutMs * 3);
      waiting.set(id, { resolve, reject, method, timer });
      socket.send(JSON.stringify({ id, method, params, sessionId }));
    });

  const { product } = await send("Browser.getVersion");
  const { targetId } = await send("Target.createTarget", { url: "about:blank" });
  const { sessionId } = await send("Target.attachToTarget", { targetId, flatten: true });
  await send("Network.enable", {}, sessionId);
  await send("Page.enable", {}, sessionId);

  // Run a function in the page; its arguments and result travel as JSON.
  const run = async (fn, ...args) => {
    const { result, exceptionDetails } = await send("Runtime.evaluate",
      { expression: `(${fn})(...${JSON.stringify(args)})`, awaitPromise: true, returnByValue: true }, sessionId);
    if (exceptionDetails) throw new Error(`In the page: ${exceptionDetails.exception?.description ?? exceptionDetails.text}`);
    return result.value;
  };

  // Start a navigation, then wait until a new document has finished loading.
  const load = async (method, params, what) => {
    await run(() => { window.__before = true; });
    await send(method, params, sessionId);
    const started = Date.now();
    for (;;) {
      const loaded = await run(() => !window.__before && document.readyState === "complete").catch(() => false);
      if (loaded) return;
      if (Date.now() - started > timeoutMs) throw new Error(`The page did not load: ${what}`);
      await new Promise((resolve) => setTimeout(resolve, 50));
    }
  };

  return {
    version: product,
    requests,
    run,
    open: (url) => load("Page.navigate", { url }, url),
    reload: () => load("Page.reload", {}, "reload"),
    close: async () => {
      socket.close();
      await stop();
    },
  };
}

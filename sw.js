// Service worker (plan 3.1). The shell is cached at install; the page downloads the pack into its own cache so it
// can show progress. Both are served from the cache first, so the app works with no network.
import { savePack } from "./offline.js";

const VERSION = "2aec99ec25ca"; // filled in by app/build.mjs
const FILES = ["./","article.js","ask-screen.js","ask.js","bench-questions.json","bench-run.js","bench.html","bench.js","config/ask.json","config/sensitive.json","dom.js","engine.js","guards.js","icons/icon-192.png","icons/icon-512.png","index.html","main.js","manifest.webmanifest","offline.js","pack.js","pack.json","search-client.js","search-screen.js","search-worker.js","search.js","sentences.js","speech.js","styles.css"];
const SHELL = `mesurado-shell-${VERSION}`;

// Every request this worker did not answer from the cache, so the device benchmark can show that the app asked
// the network for nothing (spec: evaluation R2.7, R7.1). The browser may restart an idle worker and so empty the
// log; STARTED changes when it does.
const STARTED = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
const LOG_LIMIT = 200;
let sent = [];
let dropped = 0;

function note({ url, method }) {
  if (sent.length < LOG_LIMIT) sent.push({ url, method });
  else dropped += 1;
}

self.addEventListener("message", (event) => {
  if (event.data?.type !== "network-log") return;
  if (event.data.reset) {
    sent = [];
    dropped = 0;
  }
  event.ports[0]?.postMessage({ started: STARTED, version: VERSION, requests: sent, dropped });
});

self.addEventListener("install", (event) => {
  // "reload" skips the HTTP cache, so a new version never stores old files. A new worker waits until the old
  // one has no open pages, so one page never mixes two versions.
  event.waitUntil(
    (async () => {
      const shell = await caches.open(SHELL);
      await shell.addAll(FILES.map((f) => new Request(f, { cache: "reload" })));
      // On an update, save the new pack before this version can take over, so it also opens with no network.
      // On the first install the page downloads the pack instead, to show progress.
      if (self.registration.active) await savePack(await (await shell.match("pack.json")).json(), { prune: false });
    })(),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      for (const name of await caches.keys()) {
        if (name.startsWith("mesurado-shell-") && name !== SHELL) await caches.delete(name);
      }
      await self.clients.claim();
    })(),
  );
});

self.addEventListener("fetch", (event) => {
  const url = new URL(event.request.url);
  if (event.request.method !== "GET" || url.origin !== self.location.origin) return note(event.request);
  event.respondWith(
    (async () => {
      const shell = await caches.open(SHELL);
      const hit =
        (await shell.match(event.request, { ignoreSearch: true })) ??
        (url.pathname.includes("/pack/") ? await caches.match(event.request) : undefined) ??
        (event.request.mode === "navigate" ? await shell.match("./") : undefined);
      if (hit) return hit;
      note(event.request);
      return fetch(event.request);
    })(),
  );
});

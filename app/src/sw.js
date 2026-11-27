// Service worker (plan 3.1). The shell is cached at install; the page downloads the pack into its own cache so it
// can show progress. Both are served from the cache first, so the app works with no network.
import { savePack } from "./offline.js";

const VERSION = "__SHELL_VERSION__"; // filled in by app/build.mjs
const FILES = ["__SHELL_FILES__"];
const SHELL = `mesurado-shell-${VERSION}`;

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
  if (event.request.method !== "GET" || url.origin !== self.location.origin) return;
  event.respondWith(
    (async () => {
      const shell = await caches.open(SHELL);
      const hit =
        (await shell.match(event.request, { ignoreSearch: true })) ??
        (url.pathname.includes("/pack/") ? await caches.match(event.request) : undefined) ??
        (event.request.mode === "navigate" ? await shell.match("./") : undefined);
      return hit ?? fetch(event.request);
    })(),
  );
});

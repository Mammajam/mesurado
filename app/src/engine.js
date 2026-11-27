// One search worker shared by the Search and Ask screens.
import { createSearchClient } from "./search-client.js";

let client = null;
let listener = () => {};

export function searchEngine(info, onProgress = () => {}) {
  listener = onProgress;
  client ??= createSearchClient(new Worker("search-worker.js", { type: "module" }), info,
    { onProgress: (...args) => listener(...args) });
  return client;
}

// Forget a worker that failed, so that the next call starts a new one. A stale caller does nothing.
export function dropSearchEngine(failed) {
  if (failed !== client) return false;
  client?.close();
  client = null;
  return true;
}

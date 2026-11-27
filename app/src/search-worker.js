// Search worker (plan 3.3; spec: search R5, R6.1, R6.3): holds the index and answers queries off the main thread.
// Messages in:  { id, type: "init", info } | { id, type: "search", query, options } | { id, type: "suggest", prefix }
//               | { id, type: "getPassage", passageId }
//               | { id, type: "queryTerms", query } | { id, type: "status" }
// Messages out: { id, ok: true, result } | { id, ok: false, error } | { type: "progress", step, steps }
import { openPack } from "./pack.js";
import { createSearch } from "./search.js";

let engine = null;
let loadedMs = 0;
let newestSearch = 0;
const status = () => ({ mode: "keyword", ready: Boolean(engine), loadedMs });

async function init(info) {
  const started = performance.now();
  const progress = (step) => self.postMessage({ type: "progress", step, steps: 3 });
  progress(0);
  const pack = await openPack(info);
  progress(1);
  const res = await fetch(info.base + "keyword.idx");
  if (!res.ok) throw new Error(`Could not read keyword.idx (${res.status})`);
  const index = await res.json();
  progress(2);
  engine = createSearch(index, pack);
  progress(3);
  loadedMs = Math.round(performance.now() - started);
  return status();
}

self.addEventListener("message", async ({ data }) => {
  const reply = (result) => self.postMessage({ id: data.id, ok: true, result });
  try {
    if (data.type === "init") return reply(await init(data.info));
    if (data.type === "status") return reply(status());
    if (!engine) throw new Error("Search is not ready");
    if (data.type === "suggest") return reply(engine.suggest(data.prefix));
    if (data.type === "getPassage") return reply(engine.getPassage(data.passageId));
    if (data.type === "queryTerms") return reply(engine.queryTerms(data.query));
    if (data.type !== "search") throw new Error(`Unknown request: ${data.type}`);
    // Let queued messages arrive first, so a query that is already out of date is not run.
    newestSearch = data.id;
    await new Promise((resolve) => setTimeout(resolve, 0));
    reply(data.id === newestSearch ? engine.search(data.query, data.options) : null);
  } catch (error) {
    self.postMessage({ id: data.id, ok: false, error: String(error?.message ?? error) });
  }
});

// Functions that run inside the app's own page. The desktop harness sends each one to the browser as text, so it must
// not use anything outside its body; the device benchmark page imports this same file. They import the shipped modules,
// so the numbers describe the app itself (spec: evaluation R3.2).

export async function waitForOfflineReady(timeoutMs) {
  const started = Date.now();
  for (;;) {
    const note = document.getElementById("status")?.textContent ?? "";
    if (note.includes("Ready to use without internet") && navigator.serviceWorker.controller) return true;
    if (note.includes("cannot save") || note.includes("Not yet saved") || Date.now() - started > timeoutMs) {
      throw new Error(`The app was not saved for offline use: ${note}`);
    }
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
}

// Run each question through the real search worker and Ask. With a grid, also decide each question once per setting.
export async function runQuestions(questions, grid, onProgress = () => {}) {
  const at = (path) => new URL(path, document.baseURI).href; // the app may sit below the root of its site
  const { searchEngine } = await import(at("engine.js"));
  const { openPack } = await import(at("pack.js"));
  const { ask, decide, searchQuery } = await import(at("ask.js"));
  const json = async (path) => (await fetch(at(path))).json();
  const info = await json("pack.json");
  const [config, sensitive, pack] = await Promise.all([json("config/ask.json"), json("config/sensitive.json"), openPack(info)]);
  const engine = searchEngine(info);
  await engine.ready;
  const { loadedMs } = await engine.status();
  const brief = (r) => ({
    kind: r.kind, reason: r.reason, note: Boolean(r.sensitiveNote),
    extracts: (r.extracts ?? []).map((x) => ({ passageId: x.passageId, text: x.text })),
  });
  const records = [];
  const settings = (grid ?? []).map(() => []);
  for (const q of questions) {
    const searchHits = (await engine.search(q.question, { limit: 5 })).map((h) => h.passageId);
    let hits = [], firstMs = 0;
    const started = performance.now();
    const timed = { ...engine, search: async (...args) => {
      hits = await engine.search(...args);
      firstMs = performance.now() - started;
      return hits;
    } };
    const result = await ask(q.question, { engine: timed, articles: pack.articles, config, sensitive });
    const totalMs = performance.now() - started;
    records.push({ id: q.id, searchHits, askHits: hits.slice(0, 5).map((h) => h.passageId), firstMs, totalMs, result: brief(result) });
    onProgress(records.length, questions.length);
    if (!grid) continue;
    const query = searchQuery(q.question);
    const [terms, ...found] = await Promise.all([engine.queryTerms(query), ...hits.map((h) => engine.getPassage(h.passageId))]);
    const passages = new Map(found.filter(Boolean).map((p) => [p.id, p]));
    grid.forEach((change, i) => {
      const tried = { ...config, ...change, threshold: { ...config.threshold, [config.mode]: change.threshold } };
      const decided = decide({ question: q.question.trim(), hits, passages, terms, articles: pack.articles, config: tried, sensitive });
      settings[i].push({ ...records.at(-1), result: brief(decided) });
    });
  }
  return { records, settings, loadedMs, config, userAgent: navigator.userAgent };
}

// The demo flow through the real screens: an article list, search, an article, an answer and a refusal.
// `win` is the window that shows the app: this one on the desktop, a frame on the benchmark page.
export async function demoFlow(timeoutMs, win = window) {
  const until = async (test, what) => {
    const started = Date.now();
    for (;;) {
      const found = test();
      if (found) return found;
      if (Date.now() - started > timeoutMs) throw new Error(`timed out waiting for ${what}`);
      await new Promise((resolve) => setTimeout(resolve, 50));
    }
  };
  const $ = (selector) => win.document.querySelector(selector);
  const heading = (text) => [...win.document.querySelectorAll("main h2")].find((h) => h.textContent.includes(text));
  const askOne = async (question, expected) => {
    win.location.hash = "#/ask";
    const box = await until(() => $("#question"), "the Ask screen");
    box.value = question;
    box.dispatchEvent(new win.Event("input"));
    box.form.requestSubmit();
    await until(() => heading(expected) && $("main strong")?.textContent === question, `"${expected}"`);
  };
  let article = "";
  const steps = [
    ["article list", () => until(() => win.document.querySelectorAll("main ul.list li a").length > 0, "the article list")],
    ["search", async () => {
      win.location.hash = "#/search";
      const box = await until(() => $("#query"), "the Search screen");
      box.value = "Monrovia capital";
      box.dispatchEvent(new win.Event("input"));
      box.form.requestSubmit();
      article = (await until(() => $("main ul.hits li a"), "search results")).getAttribute("href");
    }],
    ["open article", async () => {
      win.location.hash = article;
      await until(() => $("main mark") && $("main footer.attribution"), "the passage and its attribution");
    }],
    ["ask: answer", async () => {
      await askOne("Who was William Tubman?", "From the pack");
      if (!$("main blockquote")) throw new Error("the answer has no quote");
    }],
    ["ask: refusal", () => askOne("How do I fix a car engine?", "does not cover")],
  ];
  const done = [];
  for (const [name, step] of steps) {
    try {
      await step();
      done.push({ name, ok: true });
    } catch (error) {
      done.push({ name, ok: false, error: String(error.message ?? error) });
    }
  }
  return done;
}

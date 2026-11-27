// Search screen (plan 3.3; spec: search R1, R5.3, R7). The query is kept in memory only: not in the address bar,
// not in storage, so nothing the student types outlives this visit (R7.3).
import { articleHref, segmentsOf } from "./article.js";
import { el } from "./dom.js";
import { dropSearchEngine, searchEngine } from "./engine.js";

let query = "";

export function setSearchQuery(text) {
  query = text;
}

export function searchScreen(info) {
  let client = null;
  const loading = el("div", { className: "card" },
    el("p", {}, "Preparing offline search..."),
    el("progress", { max: 3, value: 0, ariaLabel: "Preparing offline search" }));
  const note = el("p", { className: "muted", role: "status" });
  const suggestions = el("ul", { className: "suggestions", ariaLabel: "Suggestions" });
  const results = el("div");
  const input = el("input", { type: "search", id: "query", value: query, autocomplete: "off", maxLength: 300, enterKeyHint: "search" });
  const form = el("form", { role: "search" },
    el("label", { htmlFor: "query" }, "Search the pack"), input,
    el("button", { type: "submit" }, "Search"));
  const root = el("div", {}, el("h1", {}, "Search"), form, suggestions,
    el("p", { className: "muted" }, "Keyword search: it matches words, not meaning."), loading, note, results);

  let timer = 0;
  const visible = () => root.isConnected;

  const failed = (error) => {
    console.error(error);
    dropSearchEngine(client);
    client = null;
    if (!visible()) return;
    loading.remove();
    note.textContent = "";
    suggestions.replaceChildren();
    results.replaceChildren(el("div", { className: "card" },
      el("h2", {}, "Search could not start"),
      el("p", {}, "Try again. If it still fails, connect to the internet and reload Mesurado."),
      el("p", { className: "muted" }, error.message),
      el("button", { type: "button", onclick: () => { start(); run(); } }, "Retry")));
  };

  const choose = (text) => {
    input.value = `${text} `;
    query = input.value;
    suggestions.replaceChildren();
    input.focus();
    run({ withSuggestions: false });
  };

  async function run({ withSuggestions = true } = {}) {
    const asked = query;
    const engine = client;
    if (!engine) return;
    if (!asked.trim()) {
      engine.search("").catch(() => {}); // replaces any query still on its way
      note.textContent = "";
      suggestions.replaceChildren();
      return results.replaceChildren();
    }
    try {
      const hits = await engine.search(asked);
      if (hits === null || asked !== query || !visible()) return;
      const ideas = withSuggestions ? await engine.suggest(asked) : [];
      if (asked !== query || !visible()) return;
      suggestions.replaceChildren(...ideas.slice(0, 5).map((s) =>
        el("li", {}, el("button", { type: "button", className: "chip", onclick: () => choose(s) }, s))));
      if (hits.length) showHits(hits);
      else await showNothing(engine, asked);
    } catch (error) {
      if (engine === client) failed(error);
    }
  }

  function showHits(hits) {
    const groups = new Map(); // in order of each article's best passage
    for (const hit of hits) {
      if (!groups.has(hit.articleId)) groups.set(hit.articleId, []);
      groups.get(hit.articleId).push(hit);
    }
    note.textContent = `${hits.length} ${hits.length === 1 ? "passage" : "passages"} in ${groups.size} ${groups.size === 1 ? "article" : "articles"}`;
    results.replaceChildren(...[...groups.values()].map((group) => el("section", {},
      el("h2", {}, el("a", { href: articleHref(group[0].articleId) }, group[0].title)),
      el("p", { className: "muted" }, group[0].license),
      el("ul", { className: "hits" }, ...group.map((hit) => el("li", {},
        el("a", { href: articleHref(hit.articleId, hit.passageId) },
          el("span", { className: "path" }, hit.headingPath.join(" › ") || "Introduction"),
          el("span", { className: "excerpt" },
            hit.cutStart && "… ",
            ...segmentsOf(hit.excerpt, hit.highlights).map(([text, marked]) => (marked ? el("mark", {}, text) : text)),
            hit.cutEnd && " …"))))))));
  }

  async function showNothing(engine, asked) {
    const stems = asked.trim().split(/\s+/).map((w) => w.slice(0, 3));
    const related = [...new Set((await Promise.all(stems.slice(0, 4).map((s) => engine.suggest(s)))).flat())].slice(0, 5);
    if (asked !== query || !visible()) return;
    note.textContent = "No match in this pack.";
    results.replaceChildren(el("div", { className: "card" },
      el("p", {}, "Try fewer or simpler words, or check the spelling."),
      related.length > 0 && el("p", {}, "You could search for:"),
      el("ul", { className: "suggestions" }, ...related.map((s) =>
        el("li", {}, el("button", { type: "button", className: "chip", onclick: () => choose(s) }, s)))),
      el("p", {}, el("a", { href: "#/" }, "Or see all articles"))));
  }

  function start() {
    results.replaceChildren();
    form.after(loading);
    client = searchEngine(info, (step) => { loading.querySelector("progress").value = step; });
    const engine = client;
    engine.ready.then(() => loading.remove(), (error) => { if (engine === client) failed(error); });
  }

  input.addEventListener("input", () => {
    query = input.value;
    clearTimeout(timer);
    timer = setTimeout(run, 150);
  });
  form.addEventListener("submit", (e) => {
    e.preventDefault();
    clearTimeout(timer);
    query = input.value;
    suggestions.replaceChildren();
    input.blur(); // closes the phone keyboard so the results can be seen
    if (!client) start();
    run({ withSuggestions: false });
  });

  start();
  // The caller attaches `root` after this returns; run the saved query once it is on screen.
  queueMicrotask(() => { if (query.trim()) run({ withSuggestions: false }); });
  return root;
}

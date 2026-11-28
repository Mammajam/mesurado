// App shell: first-run download, routes and screens (plan 3.1, 3.2). Pack text is only ever set as text, never HTML.
import { articleHref, foldTitle, parseRoute, segments, toBlocks } from "./article.js";
import { askScreen } from "./ask-screen.js";
import { el } from "./dom.js";
import { savePack } from "./offline.js";
import { openPack, passageRange } from "./pack.js";
import { searchScreen } from "./search-screen.js";
import { stopReading } from "./speech.js";

const main = document.getElementById("main");
const status = document.getElementById("status");
let pack = null;
let installPrompt = null;
let filter = "";
let renderId = 0;
let offlineNote = "";

function setStatus() {
  status.textContent = [offlineNote, navigator.onLine ? "" : "No network. Mesurado keeps working."].filter(Boolean).join(" ");
}

function show(title, ...nodes) {
  document.title = title ? `${title} - Mesurado` : "Mesurado";
  main.replaceChildren(...nodes.filter(Boolean)); // replaceChildren would print "null" as text
}

function failure(message, error) {
  show("Problem", el("h1", {}, "Something went wrong"), el("p", {}, message),
    el("p", { className: "muted" }, String(error?.message ?? error)),
    el("button", { type: "button", onclick: () => location.reload() }, "Try again"));
}

function homeScreen() {
  const results = el("div");
  const draw = () => {
    const wanted = foldTitle(filter.trim());
    const matches = [...pack.articles.values()].filter((a) => foldTitle(a.title).includes(wanted));
    const subjects = [...new Set(matches.map((a) => a.subject))].sort();
    results.replaceChildren(
      el("p", { className: "muted", role: "status" }, matches.length ? `${matches.length} articles` : "No article title matches. Try a shorter word."),
      ...subjects.flatMap((subject) => [
        el("h2", {}, subject[0].toUpperCase() + subject.slice(1)),
        el("ul", { className: "list" }, ...matches.filter((a) => a.subject === subject)
          .sort((a, b) => a.title.localeCompare(b.title))
          .map((a) => el("li", {}, el("a", { href: articleHref(a.id) }, a.title)))),
      ]),
    );
  };
  const input = el("input", { type: "search", id: "filter", value: filter, autocomplete: "off",
    oninput: (e) => { filter = e.target.value; draw(); } });
  draw();
  show("", el("h1", {}, "Articles"), el("label", { htmlFor: "filter" }, "Find an article by title"), input, results);
}

async function articleScreen(route, id) {
  const item = pack.articles.get(route.articleId);
  if (!item) return missingScreen();
  const text = await pack.articleText(item.id);
  if (id !== renderId) return; // the student has already moved on
  const passage = route.passageId ? pack.getPassage(route.passageId) : null;
  const range = passage ? passageRange(text, passage) : null;
  let first = null;
  const body = toBlocks(text, pack.passagesOf(item.id)).map((block) => {
    const tag = block.level ? `h${Math.min(block.level + 1, 4)}` : "p";
    return el(tag, {}, ...segments(block, range).map(([piece, marked]) => {
      if (!marked) return piece;
      const mark = el("mark", {}, piece);
      first ??= mark;
      return mark;
    }));
  });
  show(item.title,
    el("h1", {}, item.title),
    route.passageId && !range && el("p", { className: "card" }, "That passage is not in this pack. The whole article is shown."),
    ...body,
    el("footer", { className: "attribution" },
      el("p", {}, `${item.attribution}. License: ${item.license}. Text was ${item.modifications.join(" and ")}.`),
      el("p", {}, "Source (needs internet): ", el("a", { href: item.source_url, rel: "noreferrer", target: "_blank" }, item.source_url)),
      el("p", {}, `Revision ${item.revision}, retrieved ${item.retrieved_at}.`)));
  if (first) {
    first.tabIndex = -1;
    first.scrollIntoView({ block: "center" });
    first.focus({ preventScroll: true });
  }
}

function deviceRows(estimate) {
  const mb = (n) => (n === undefined ? "unknown" : `${Math.round(n / 1e6)} MB`);
  return [
    ["WebAssembly", typeof WebAssembly === "object" ? "yes" : "no"],
    ["WebGPU", navigator.gpu ? "reported by browser" : "no"],
    ["Offline support", "serviceWorker" in navigator ? "yes" : "no"],
    ["Memory (browser estimate)", navigator.deviceMemory ? `${navigator.deviceMemory} GB` : "unknown"],
    ["Processor cores", String(navigator.hardwareConcurrency ?? "unknown")],
    ["Storage used", mb(estimate.usage)],
    ["Storage allowed", mb(estimate.quota)],
    ["Browser", navigator.userAgent],
  ];
}

async function aboutScreen(id) {
  const [attribution, estimate] = await Promise.all([pack.attribution(), navigator.storage?.estimate?.() ?? {}]);
  if (id !== renderId) return;
  const install = installPrompt && el("button", { type: "button", onclick: async () => {
    const prompt = installPrompt;
    installPrompt = null;
    await prompt.prompt();
    render();
  } }, "Install Mesurado on this device");
  show("About",
    el("h1", {}, "About Mesurado"),
    el("p", {}, "A learning companion that works without internet. Every article shows its source and license."),
    install,
    el("h2", {}, "Content pack"),
    el("p", {}, `${pack.articles.size} articles, built ${pack.info.built}, version ${pack.info.version}. Pack license: ${pack.info.license}. The app code license is MIT.`),
    el("details", {}, el("summary", {}, "Attribution for every item"), el("pre", {}, attribution)),
    el("h2", {}, "This device"),
    el("table", {}, el("tbody", {}, ...deviceRows(estimate).map(([k, v]) => el("tr", {}, el("th", { scope: "row" }, k), el("td", {}, v))))));
}

function missingScreen() {
  show("Not found", el("h1", {}, "Page not found"), el("p", {}, "This page is not in the pack."), el("p", {}, el("a", { href: "#/" }, "See all articles")));
}

async function render({ moveFocus = false } = {}) {
  if (!pack) return;
  const id = ++renderId;
  stopReading();
  const route = parseRoute(location.hash);
  for (const a of document.querySelectorAll("nav a")) {
    if (a.dataset.route === route.name) a.setAttribute("aria-current", "page");
    else a.removeAttribute("aria-current");
  }
  if (moveFocus) {
    window.scrollTo({ top: 0, behavior: "instant" });
    main.focus({ preventScroll: true });
  }
  try {
    if (route.name === "home") homeScreen();
    else if (route.name === "ask") show("Ask", askScreen(pack));
    else if (route.name === "search") show("Search", searchScreen(pack.info));
    else if (route.name === "about") await aboutScreen(id);
    else if (route.name === "article") await articleScreen(route, id);
    else missingScreen();
  } catch (error) {
    if (id === renderId) failure("This page could not be opened.", error);
  }
}

async function keepOffline(info) {
  if (!("serviceWorker" in navigator) || !("caches" in window)) {
    offlineNote = "This browser cannot save Mesurado for offline use.";
    return setStatus();
  }
  try {
    await navigator.serviceWorker.register("sw.js", { type: "module" });
    offlineNote = "Saving for offline use...";
    setStatus();
    await savePack(info, { onProgress: (done, total) => {
      offlineNote = `Saving for offline use: ${Math.floor((done / total) * 100)}%`;
      setStatus();
    } });
    await navigator.serviceWorker.ready;
    await navigator.storage?.persist?.();
    offlineNote = "Ready to use without internet.";
  } catch (error) {
    console.error(error);
    offlineNote = "Not yet saved for offline use. Open Mesurado again with a connection and free some space if needed.";
  }
  setStatus();
}

async function start() {
  show("", el("p", {}, "Opening the content pack..."));
  const res = await fetch("pack.json");
  if (!res.ok) throw new Error(`Could not read pack.json (${res.status})`);
  const info = await res.json();
  const saving = keepOffline(info);
  pack = await openPack(info);
  await render();
  await saving;
}

document.getElementById("skip").addEventListener("click", (e) => { e.preventDefault(); main.focus(); });
window.addEventListener("hashchange", () => render({ moveFocus: true }));
window.addEventListener("pagehide", stopReading); // speech would otherwise go on after a reload
window.addEventListener("online", setStatus);
window.addEventListener("offline", setStatus);
window.addEventListener("beforeinstallprompt", (e) => {
  e.preventDefault();
  installPrompt = e;
  if (parseRoute(location.hash).name === "about") render();
});
start().catch((error) => failure("Mesurado could not start. Connect once to finish the first download.", error));

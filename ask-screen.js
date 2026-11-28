// Ask screen (plan 3.4; spec: ask-mode R2, R3.5, R6). Draws only what decide() in ask.js returned. Questions are
// kept in memory for this visit only; nothing is stored or put in the address bar.
import { articleHref, segmentsOf } from "./article.js";
import { ask, checkQuestion } from "./ask.js";
import { el } from "./dom.js";
import { dropSearchEngine, searchEngine } from "./engine.js";
import { setSearchQuery } from "./search-screen.js";
import { readAloudControl, stopReading } from "./speech.js";

const RECENT = 5;
let draft = "";
let asked = ""; // the question whose answer is on screen
let recent = [];
let settings = null;

async function loadSettings(pack) {
  const json = async (url) => {
    const res = await fetch(url);
    if (!res.ok) throw new Error(`Could not read ${url} (${res.status})`);
    return res.json();
  };
  const [config, sensitive, samples] = await Promise.all(
    [json("config/ask.json"), json("config/sensitive.json"), json(pack.info.base + "sample-questions.json")]);
  // Two examples per subject, in the pack's order.
  const count = {};
  const examples = samples.filter((s) => pack.getPassage(s.passage) && (count[s.subject] = (count[s.subject] ?? 0) + 1) <= 2);
  return { config, sensitive, examples: examples.map((s) => s.question) };
}

function answerCard(card) {
  return el("div", {},
    el("h2", { tabIndex: -1 }, "From the pack"),
    el("p", {}, "You asked: ", el("strong", {}, card.question)),
    el("p", { className: "muted" },
      `Quoted from ${card.passagesUsed} ${card.passagesUsed === 1 ? "passage" : "passages"}. Keyword search: check that each quote answers your question.`),
    card.sensitiveNote && el("p", { className: "card caution" }, card.sensitiveNote),
    readAloudControl(card),
    ...card.extracts.map((x) => el("article", { className: "card" },
      el("blockquote", {}, x.text),
      el("p", { className: "muted" }, `${[x.title, ...x.headingPath].join(" › ")} · ${x.license}`),
      el("p", {}, el("a", { href: articleHref(x.articleId, x.passageId) }, `Open in the article: ${x.title}`)),
      el("details", {}, el("summary", {}, "Show full passage"),
        el("p", { className: "passage" }, ...segmentsOf(card.passages[x.passageId], [[x.start, x.end]])
          .map(([text, marked]) => (marked ? el("mark", {}, text) : text)))))));
}

function refusalCard(result) {
  return el("div", { className: "card" },
    el("h2", { tabIndex: -1 }, "The pack does not cover this question."),
    el("p", {}, "You asked: ", el("strong", {}, result.question)),
    readAloudControl(result),
    result.related.length > 0 && el("p", {}, "These articles may be related. They are not an answer:"),
    el("ul", { className: "list" }, ...result.related.map((a) => el("li", {}, el("a", { href: articleHref(a.articleId) }, a.title)))),
    el("button", { type: "button", onclick: () => { setSearchQuery(result.question); location.hash = "#/search"; } },
      "Search these words"));
}

export function askScreen(pack) {
  const input = el("textarea", { id: "question", rows: 3, value: draft, enterKeyHint: "send" });
  input.setAttribute("aria-describedby", "question-problem");
  const problem = el("p", { id: "question-problem", className: "problem", role: "alert" });
  const status = el("p", { className: "muted", role: "status" });
  const result = el("div");
  const more = el("div");
  const form = el("form", {}, el("label", { htmlFor: "question" }, "Ask a question"), input,
    el("button", { type: "submit" }, "Ask"));
  const root = el("div", {}, el("h1", {}, "Ask"),
    el("p", {}, "Answers are quoted from the pack, with their source. If the pack does not cover it, Mesurado says so."),
    form, problem, status, result, more);
  let turn = 0;

  const questionButtons = (list) => el("ul", { className: "suggestions" }, ...list.map((q) =>
    el("li", {}, el("button", { type: "button", className: "chip", onclick: () => { input.value = q; draft = q; submit(); } }, q))));

  function drawMore() {
    if (!settings) return;
    more.replaceChildren(...[
      recent.length > 0 && el("section", {}, el("h2", {}, "Your questions this visit"), questionButtons(recent),
        el("p", {}, el("button", { type: "button", onclick: () => { recent = []; drawMore(); } }, "Clear my questions"))),
      !asked && el("section", {}, el("h2", {}, "Examples"), questionButtons(settings.examples)),
    ].filter(Boolean));
  }

  async function run(question, { focus }) {
    const mine = ++turn;
    stopReading();
    status.textContent = "Looking in the pack...";
    result.replaceChildren();
    let engine = null;
    try {
      settings ??= await loadSettings(pack);
      engine = searchEngine(pack.info);
      const answer = await ask(question, { engine, articles: pack.articles, ...settings });
      if (mine !== turn || !root.isConnected || answer === null) return;
      asked = question;
      recent = [question, ...recent.filter((q) => q !== question)].slice(0, RECENT);
      status.textContent = "";
      result.replaceChildren(answer.kind === "answer" ? answerCard(answer) : refusalCard(answer));
      drawMore();
      if (focus) result.querySelector("h2").focus();
    } catch (error) {
      console.error(error);
      if (engine) dropSearchEngine(engine);
      if (mine !== turn || !root.isConnected) return;
      status.textContent = "";
      result.replaceChildren(el("div", { className: "card" },
        el("h2", {}, "Search could not start"),
        el("p", {}, "Try again. If it still fails, connect to the internet and reload Mesurado."),
        el("p", { className: "muted" }, error.message),
        el("button", { type: "button", onclick: () => run(question, { focus: true }) }, "Retry")));
    }
  }

  function submit() {
    // The length limit is in the config file; before it loads, run() waits for it and the check happens here next time.
    const message = checkQuestion(input.value, settings?.config ?? { maxQuestionChars: 300 });
    problem.textContent = message ?? "";
    input.setAttribute("aria-invalid", String(Boolean(message)));
    if (message) return input.focus();
    input.blur();
    run(input.value.trim(), { focus: true });
  }

  input.addEventListener("input", () => { draft = input.value; });
  input.addEventListener("keydown", (e) => {
    if (e.key === "Enter" && !e.shiftKey && !e.isComposing) { e.preventDefault(); submit(); }
  });
  form.addEventListener("submit", (e) => { e.preventDefault(); submit(); });

  // The caller attaches `root` after this returns.
  queueMicrotask(async () => {
    try {
      settings ??= await loadSettings(pack);
    } catch (error) {
      console.error(error);
      status.textContent = "Examples could not be loaded.";
      return;
    }
    drawMore();
    if (asked) run(asked, { focus: false }); // coming back from an article shows the same answer
  });
  return root;
}

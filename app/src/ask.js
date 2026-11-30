// Ask mode, retrieval only (plan 3.4; spec: ask-mode R1 to R5, R7). No model: every shown word of an answer is
// copied from a passage, and nothing is shown unless the citation gate below finds it in the pack. Pure: no DOM.
import { sentences } from "./sentences.js";
import { fold } from "./search.js";

// Words that frame a question. They are dropped from the start of the search query only.
const FRAME = new Set(
  ("what who whom whose when where why how which is are am was were did do does can could would should will " +
    "the a an of to me tell about explain describe please many much").split(" "),
);
// Words that carry no topic wherever they stand ("Where does the name come from?").
const FILLER = new Set("do does did come comes like please".split(" "));
const wordsOf = (text) => fold(text).split(/[^0-9a-z]+/).filter(Boolean);

export function checkQuestion(question, config) {
  const text = String(question ?? "").trim();
  if (!text || !wordsOf(text).length) return "Type a question first.";
  if (text.length > config.maxQuestionChars) return `Your question is too long. Use at most ${config.maxQuestionChars} characters.`;
  return null;
}

// The search query. It ends with a space so the last word is not treated as half typed.
export function searchQuery(question) {
  const all = wordsOf(question);
  let from = 0;
  while (from < all.length - 1 && FRAME.has(all[from])) from++;
  return `${all.slice(from).filter((w, i) => i === 0 || !FILLER.has(w)).join(" ")} `;
}

// The share (0 to 1) of the question's words, weighted by rarity, that appear in a set of words.
function share(terms, present) {
  const total = terms.reduce((sum, t) => sum + t.weight, 0);
  if (!total) return 0;
  return terms.reduce((sum, t) => sum + (t.forms.some((f) => present.has(f)) ? t.weight : 0), 0) / total;
}

// The best sentence of a passage, with its neighbour when that scores nearly as well. The article title and the
// headings count towards a sentence's match, because "It is the capital" is about the article's subject.
export function selectExtract(passage, title, terms, config) {
  const titleWords = wordsOf(title);
  const context = wordsOf([title, ...(passage.headingPath ?? [])].join(" "));
  const found = sentences(passage.text).map((s) => {
    const own = new Set(wordsOf(passage.text.slice(s.start, s.end)));
    const ownShare = share(terms, own);
    // A sentence must hold a question word itself, unless the question only names the article.
    const match = ownShare > 0 || share(terms, new Set(titleWords)) === 1 ? share(terms, new Set([...own, ...context])) : 0;
    const isSentence = /[.!?]["')\]”’]*$/.test(passage.text.slice(s.start, s.end)); // headings are not answers
    return { ...s, match: isSentence ? match : 0, rank: match + 0.5 * ownShare };
  });
  let best = -1;
  found.forEach((s, i) => {
    if (s.match >= config.sentenceScoreMin && (best < 0 || s.rank > found[best].rank)) best = i;
  });
  if (best < 0) return null;
  let { start, end } = found[best];
  const next = found[best + 1];
  if (next && next.block === found[best].block && next.match > 0 && next.rank >= config.neighbourRatio * found[best].rank) end = next.end;
  return { passageId: passage.id, start, end, text: passage.text.slice(start, end), rank: found[best].rank };
}

// True if the passage, its article title or its headings mention every year the question names (R3.6).
function mentionsYears(passage, title, terms) {
  const years = terms.filter((t) => /^(1\d|20)\d\d$/.test(t.word));
  if (!years.length) return true;
  const present = new Set(wordsOf([title, ...(passage.headingPath ?? []), passage.text].join(" ")));
  return years.every((t) => present.has(t.word));
}

// Tier 1 answerer. Any later answerer returns the same draft shape and goes through the same gate (R7).
export function extractiveAnswerer({ hits, passages, terms, config }) {
  const extracts = [];
  // For choosing sentences, flatten the rarity weights, so one unusual word in the question cannot outweigh the rest.
  const weighted = terms.map((t) => ({ ...t, weight: t.weight ** (config.termPower ?? 1) }));
  for (const hit of hits) {
    if (extracts.length >= Math.min(config.maxExtracts, config.maxPassages)) break;
    if (hit.relevance < config.threshold[config.mode]) continue;
    const passage = passages.get(hit.passageId);
    const extract = passage && mentionsYears(passage, hit.title, terms) && selectExtract(passage, hit.title, weighted, config);
    // A further quote must match nearly as well as the first, or it only adds noise.
    if (!extract || (extracts.length && extract.rank < config.extraRatio * extracts[0].rank)) continue;
    if (!extracts.some((e) => e.text === extract.text)) extracts.push(extract);
  }
  return extracts;
}

// The citation gate (R3.1 to R3.3). An extract passes only if its passage is in the pack, belongs to a licensed
// article and contains the extract exactly. Source details come from the pack, never from the answerer.
export function resolveExtracts(drafts, getPassage, articles) {
  const out = [];
  for (const draft of drafts) {
    const passage = getPassage(draft?.passageId);
    const article = passage && articles.get(passage.articleId);
    if (!article?.license || typeof draft.text !== "string" || !draft.text.trim()) continue;
    const start = passage.text.slice(draft.start, draft.end) === draft.text ? draft.start : passage.text.indexOf(draft.text);
    if (start < 0) continue;
    out.push({
      text: draft.text, passageId: passage.id, articleId: article.id, title: article.title,
      headingPath: passage.headingPath, license: article.license, start, end: start + draft.text.length,
    });
  }
  return out;
}

// Money, health and legal topics (R4): two listed words in one text, or one word in an article of a matching subject.
// A word also matches with a plural ending, and its singular and plural count as one listed word.
// How many of a topic's listed words appear in a text.
function termCount(text, terms) {
  const line = ` ${wordsOf(text).join(" ")} `;
  return terms.filter((t) => {
    const term = wordsOf(t).join(" ");
    return ["", "s", "es"].some((end) => line.includes(` ${term}${end} `));
  }).length;
}

export function sensitiveTopics(texts, lists) {
  const found = [];
  for (const [topic, { terms, subjects = [] }] of Object.entries(lists.topics)) {
    const matched = texts.some(({ text, subject }) => {
      const count = termCount(text, terms);
      return count >= 2 || (count === 1 && subjects.includes(subject));
    });
    if (matched) found.push(topic);
  }
  return found;
}

// Whether the answer card carries the note (R4.2). The question or a shown quote counts on its own. A passage behind
// a quote counts only if the question also names the topic: a long passage of history often mentions a law or a court.
export function answerTopics({ question, extracts, passages }, lists) {
  const shown = sensitiveTopics([{ text: question }, ...extracts], lists);
  const behind = sensitiveTopics(passages, lists);
  return Object.entries(lists.topics)
    .filter(([topic, { terms }]) => shown.includes(topic) || (behind.includes(topic) && termCount(question, terms) > 0))
    .map(([topic]) => topic);
}

function refusal(question, hits, reason, config) {
  const related = new Map();
  for (const hit of hits) {
    if (related.size < 5 && hit.relevance >= config.relatedFloor) related.set(hit.articleId, { articleId: hit.articleId, title: hit.title });
  }
  return { kind: "refusal", question, reason, related: [...related.values()] };
}

// Hits and the passages they point to, in; an answer card or a refusal, out.
export function decide({ question, hits, passages, terms, articles, config, sensitive, answerer = extractiveAnswerer }) {
  if (!hits.length) return refusal(question, hits, "no-hits", config);
  if (!(hits[0].relevance >= config.threshold[config.mode])) return refusal(question, hits, "below-threshold", config);
  const drafts = answerer({ question, hits, passages, terms, config });
  const extracts = resolveExtracts(drafts, (id) => passages.get(id) ?? null, articles).slice(0, config.maxExtracts);
  if (!extracts.length) return refusal(question, hits, drafts.length ? "unresolved" : "below-threshold", config);
  const used = [...new Set(extracts.map((e) => e.passageId))];
  const subjectOf = (id) => articles.get(passages.get(id).articleId).subject;
  const topics = answerTopics({
    question,
    extracts: extracts.map((x) => ({ text: x.text, subject: subjectOf(x.passageId) })),
    passages: used.map((id) => ({ text: passages.get(id).text, subject: subjectOf(id) })),
  }, sensitive);
  return {
    kind: "answer", question, extracts, passagesUsed: used.length, mode: config.mode,
    passages: Object.fromEntries(used.map((id) => [id, passages.get(id).text])),
    sensitiveNote: topics.length ? sensitive.note : undefined,
  };
}

// engine: { search, queryTerms, getPassage } (the search worker client, or the engine itself).
// Returns null if a newer search replaced this one.
export async function ask(question, { engine, articles, config, sensitive }) {
  const query = searchQuery(question);
  const hits = await engine.search(query, { limit: config.searchLimit });
  if (hits === null) return null;
  const [terms, ...found] = await Promise.all([engine.queryTerms(query), ...hits.map((h) => engine.getPassage(h.passageId))]);
  const passages = new Map(found.filter(Boolean).map((p) => [p.id, p]));
  return decide({ question: question.trim(), hits, passages, terms, articles, config, sensitive });
}

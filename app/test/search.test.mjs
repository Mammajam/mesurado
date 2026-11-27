// Keyword search tests (spec: search R1.5, R2, R4.3, R4.4, R5, R6.3; tasks 2.1 to 2.5).
// Property-based tests use fast-check. Tests on the real pack are skipped without a built pack.
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import fc from "fast-check";
import { createSearchClient } from "../src/search-client.js";
import { createSearch, LIMITS, tokenize, withinOneEdit } from "../src/search.js";
import { openPack } from "../src/pack.js";

const PACK = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "pipeline", "out", "dev");
const noPack = existsSync(join(PACK, "meta.json")) ? false : "no built pack";
const STOPWORDS = ["a", "an", "and", "of", "the", "who", "was", "is", "in", "to"];

// A small pack with an index built the way the pipeline builds it (title, headings, then text).
function makePack(articles) {
  const tokenizer = { stopwords: STOPWORDS, min_length: 2 };
  const config = { stopwords: new Set(STOPWORDS), minLength: 2 };
  const items = new Map(), passages = new Map(), postings = Object.create(null), docIds = [], docLen = [], last = {};
  articles.forEach(({ title, texts }, a) => {
    const id = `wp:A${a}`;
    items.set(id, { id, title, subject: a % 2 ? "geography" : "history", license: `L-${a}` });
    texts.forEach((text, n) => {
      const pid = `${id}#${String(n).padStart(3, "0")}`;
      passages.set(pid, { id: pid, article: id, heading_path: [], text, start: 0, end: [...text].length });
      const tokens = tokenize(`${title} ${text}`, config);
      const doc = docIds.push(pid) - 1;
      docLen.push(tokens.length);
      for (const term of new Set(tokens)) {
        postings[term] ??= [];
        postings[term].push(doc - (last[term] ?? 0), tokens.filter((t) => t === term).length);
        last[term] = doc;
      }
    });
  });
  const index = {
    format: "mesurado-keyword-1", tokenizer, bm25: { k1: 1.2, b: 0.75 }, n_docs: docIds.length,
    avgdl: docLen.reduce((x, y) => x + y, 0) / Math.max(1, docLen.length), doc_ids: docIds, doc_len: docLen,
    postings: { ...postings },
  };
  const pack = { articles: items, getPassage: (id) => passages.get(id) ?? null };
  return { index, pack, passages, engine: createSearch(index, pack) };
}

const word = fc.constantFrom("liberia", "liberian", "monrovia", "river", "capital", "history", "the", "who", "of",
  "Côte", "kpelle", "1822", "𝔸rt", "naïve", "constructor", "toString");
const sentence = fc.array(word, { minLength: 1, maxLength: 80 }).map((w) => w.join(" ") + ".");
const articles = fc.array(
  fc.record({ title: fc.array(word, { minLength: 1, maxLength: 3 }).map((w) => w.join(" ")), texts: fc.array(sentence, { minLength: 1, maxLength: 6 }) }),
  { minLength: 1, maxLength: 5 },
);
const query = fc.oneof(
  fc.array(word, { maxLength: 5 }).map((w) => w.join(" ")),
  fc.string({ unit: "grapheme", maxLength: 40 }),
);

test("property: every hit resolves, highlights stay inside the excerpt, and scores are in range", () => {
  fc.assert(fc.property(articles, query, (list, q) => {
    const { engine, passages, pack } = makePack(list);
    for (const hit of engine.search(q)) {
      const passage = passages.get(hit.passageId);
      assert.ok(passage);
      assert.equal(engine.getPassage(hit.passageId).text, passage.text);
      assert.equal(hit.license, pack.articles.get(hit.articleId).license);
      assert.ok(passage.text.includes(hit.excerpt));
      assert.ok(hit.excerpt.isWellFormed());
      assert.ok(hit.excerpt.length <= LIMITS.excerpt);
      let previous = 0;
      for (const [from, to] of hit.highlights) {
        assert.ok(previous <= from && from < to && to <= hit.excerpt.length);
        previous = to;
      }
      assert.ok(hit.relevance >= 0 && hit.relevance <= 1, String(hit.relevance));
    }
  }), { numRuns: 300 });
});

test("property: search is deterministic, has no duplicates and keeps to the limits", () => {
  fc.assert(fc.property(articles, query, fc.integer({ min: 0, max: 8 }), (list, q, limit) => {
    const { engine, index, pack } = makePack(list);
    const hits = engine.search(q, { limit });
    assert.deepEqual(createSearch(index, pack).search(q, { limit }), hits);
    assert.ok(hits.length <= limit);
    assert.equal(new Set(hits.map((h) => h.passageId)).size, hits.length);
    for (const id of new Set(hits.map((h) => h.articleId))) {
      assert.ok(hits.filter((h) => h.articleId === id).length <= LIMITS.perArticle);
    }
    hits.forEach((h, i) => assert.ok(i === 0 || hits[i - 1].score >= h.score));
  }), { numRuns: 200 });
});

test("property: an empty or blank query returns nothing", () => {
  fc.assert(fc.property(articles, fc.array(fc.constantFrom(" ", "\t", "\n", "?", "-")).map((c) => c.join("")), (list, q) => {
    const { engine } = makePack(list);
    assert.deepEqual(engine.search(q), []);
    assert.deepEqual(engine.suggest(q), []);
  }));
});

test("property: any single edit of a word is within one edit", () => {
  const letters = fc.string({ unit: fc.constantFrom(..."abcde"), minLength: 5, maxLength: 12 });
  fc.assert(fc.property(letters, fc.nat(), fc.constantFrom("delete", "insert", "replace", "swap"), (w, n, kind) => {
    const i = n % (w.length - 1);
    const edited = {
      delete: w.slice(0, i) + w.slice(i + 1),
      insert: w.slice(0, i) + "z" + w.slice(i),
      replace: w.slice(0, i) + "z" + w.slice(i + 1),
      swap: w.slice(0, i) + w[i + 1] + w[i] + w.slice(i + 2),
    }[kind];
    assert.ok(withinOneEdit(w, edited) && withinOneEdit(edited, w));
    assert.ok(!withinOneEdit(w, edited + "qq"));
  }));
});

const SAMPLE = [
  { title: "Monrovia", texts: ["Monrovia is the capital of Liberia, on Cape Mesurado."] },
  { title: "River", texts: ["The capital sits near a river. Monrovia is mentioned once here, Monrovia."] },
  { title: "Côte d'Ivoire", texts: ["A country in the west of Africa. Its capital is not on a cape."] },
  { title: "Order", texts: ["Mesurado has a cape.", "The Cape Mesurado lighthouse."] },
];

test("accents, prefix of the last word, one typo, title boost, phrase boost and stop words", () => {
  const { engine } = makePack(SAMPLE);
  const first = (q) => engine.search(q)[0]?.articleId;
  const named = makePack([{ title: "Tubman", texts: ["He was a president.", "Tubman, Tubman and Tubman went to school."] }]);
  assert.equal(named.engine.search("who was tubman")[0].passageId, "wp:A0#000", "naming an article puts its introduction first");
  assert.equal(first("cote"), "wp:A2");
  assert.equal(first("CÔTE"), "wp:A2");
  assert.equal(first("monro"), "wp:A0", "prefix while typing");
  assert.deepEqual(engine.search("monro "), [], "a finished word is not completed");
  assert.equal(first("monrvia "), "wp:A0", "one letter missing");
  assert.equal(first("mnrva "), undefined, "two edits are too many");
  assert.deepEqual(engine.search("rivr "), [], "short words must be spelled right");
  assert.equal(first("monrovia"), "wp:A0", "the title match outranks two body matches");
  assert.equal(engine.search("cape mesurado ")[0].passageId, "wp:A3#001", "words together outrank words apart");
  assert.ok(engine.search("of the").length > 0, "only stop words still match");
  assert.equal(engine.search("of the")[0].relevance, 0);
  assert.equal(engine.search("monrovia zzzzzzzz ")[0].relevance < 0.5, true, "an unknown word lowers relevance");
  assert.deepEqual(engine.search("capital", { subject: "geography" }).map((h) => h.articleId).sort(), ["wp:A1"]);
});

test("suggestions start with article titles and stop at eight", () => {
  const { engine } = makePack(SAMPLE);
  assert.equal(engine.suggest("monr")[0], "Monrovia");
  assert.equal(engine.suggest("ivo")[0], "Côte d'Ivoire");
  const many = makePack(Array.from({ length: 12 }, (_, i) => ({ title: `Town ${i}`, texts: ["A town."] })));
  assert.equal(many.engine.suggest("to").length, LIMITS.suggestions);
});

test("passages of an article without a license record are never returned", () => {
  const { index, pack } = makePack(SAMPLE);
  const filtered = { articles: pack.articles, getPassage: (id) => (id.startsWith("wp:A0") ? null : pack.getPassage(id)) };
  const engine = createSearch(index, filtered);
  assert.ok(engine.search("monrovia").every((h) => h.articleId !== "wp:A0"));
  assert.equal(engine.getPassage("wp:A0#000"), null);
});

test("the client drops the answer to a query that a newer one replaced", async () => {
  const listeners = {};
  const sent = [];
  const worker = { addEventListener: (type, fn) => (listeners[type] = fn), postMessage: (m) => sent.push(m), terminate() {} };
  const answer = (m, result) => listeners.message({ data: { id: m.id, ok: true, result } });
  const client = createSearchClient(worker, {});
  answer(sent[0], {});
  const old = client.search("a");
  await new Promise((r) => setImmediate(r));
  const fresh = client.search("ab");
  await new Promise((r) => setImmediate(r));
  answer(sent[1], ["old"]);
  answer(sent[2], ["new"]);
  assert.deepEqual([await old, await fresh], [null, ["new"]]);
  const pending = client.search("abc");
  await new Promise((r) => setImmediate(r));
  listeners.error({ message: "boom" });
  await assert.rejects(pending, /boom/);
});

async function realPack() {
  const read = async (url) => {
    const data = readFileSync(join(PACK, decodeURIComponent(url)), "utf-8");
    return { ok: true, text: async () => data, json: async () => JSON.parse(data) };
  };
  const pack = await openPack({ base: "" }, read);
  const index = JSON.parse(readFileSync(join(PACK, "keyword.idx"), "utf-8"));
  return { pack, index };
}

test("the tokenizer agrees with the pipeline on every passage of the built pack", { skip: noPack }, async () => {
  const { pack, index } = await realPack();
  const config = { stopwords: new Set(index.tokenizer.stopwords), minLength: index.tokenizer.min_length };
  index.doc_ids.forEach((id, i) => {
    const p = pack.getPassage(id);
    const tokens = tokenize([pack.articles.get(p.article).title, ...p.heading_path, p.text].join(" "), config);
    assert.equal(tokens.length, index.doc_len[i], id);
    assert.ok(tokens.every((t) => Object.hasOwn(index.postings, t)), id);
  });
});

test("sample questions find their passage, within the latency budget on this computer", { skip: noPack }, async (t) => {
  const { pack, index } = await realPack();
  const engine = createSearch(index, pack);
  const samples = JSON.parse(readFileSync(join(PACK, "sample-questions.json"), "utf-8"));
  const times = [];
  const found = samples.filter((s) => {
    const start = performance.now();
    const hits = engine.search(s.question);
    times.push(performance.now() - start);
    return hits.slice(0, 5).some((h) => h.passageId === s.passage);
  });
  for (const q of ["l", "li", "lib", "monrvia", "liberain history", "the of", "zzzzzzzzzz"]) {
    const start = performance.now();
    engine.search(q);
    times.push(performance.now() - start);
  }
  times.sort((a, b) => a - b);
  const median = times[times.length >> 1];
  t.diagnostic(`top 5: ${found.length}/${samples.length}; median ${median.toFixed(1)} ms, worst ${times.at(-1).toFixed(1)} ms`);
  const missed = samples.filter((s) => !found.includes(s)).map((s) => s.question);
  if (missed.length) t.diagnostic(`missed: ${missed.join(" | ")}`);
  // Sample questions were chosen to be found by the pipeline's plain BM25, so this guards against ranking regressions.
  assert.ok(found.length / samples.length >= 0.85);
  assert.ok(median < 150);
});

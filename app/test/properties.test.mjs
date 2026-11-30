// Property-based tests for citation resolution and refusal — JavaScript side.
//
// Spec traces
// -----------
// P1  citation-resolution  ask-mode R3.1, R3.2, R3.3
//     Every displayed extract resolves: its passage id exists in the pack's passage store and the
//     extract text is found, character for character including whitespace, inside that passage's
//     full text (not the trimmed search excerpt).
//
// P2  refusal-below-threshold  ask-mode R3.4
//     When the best hit's relevance is below the configured threshold the result is always a
//     Refusal, never an AnswerCard.
//
// These tests run the real app modules (ask.js, ask.json) with no browser needed, using the same
// fast-check strategies as app/test/ask.test.mjs but focused on the two core citation properties.
//
// Plan task: 4.3 (property-based tests).

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import fc from "fast-check";
import { decide, resolveExtracts } from "../src/ask.js";

const APP = join(dirname(fileURLToPath(import.meta.url)), "..");
const config = JSON.parse(readFileSync(join(APP, "config", "ask.json"), "utf-8"));
const sensitive = JSON.parse(readFileSync(join(APP, "config", "sensitive.json"), "utf-8"));

// ---------------------------------------------------------------------------
// Shared strategies (mirror app/test/ask.test.mjs setUp)
// ---------------------------------------------------------------------------

const word = fc.constantFrom(
  "Monrovia", "capital", "Liberia", "river", "the", "Dr.", "1822.", "cape", "loan", "bank"
);
const sentence = fc.array(word, { minLength: 1, maxLength: 12 }).map((w) => w.join(" ") + ".");
const text = fc
  .array(fc.array(sentence, { minLength: 1, maxLength: 4 }).map((s) => s.join(" ")), {
    minLength: 1,
    maxLength: 3,
  })
  .map((blocks) => blocks.join("\n\n"));

const world = fc.record({
  texts: fc.array(text, { minLength: 1, maxLength: 4 }),
  hits: fc.array(
    fc.record({
      n: fc.integer({ min: 0, max: 4 }),
      relevance: fc.oneof(fc.constant(1), fc.double({ min: 0, max: 1, noNaN: true })),
    }),
    { maxLength: 8 }
  ),
  licensed: fc.boolean(),
  terms: fc
    .array(
      fc.record({
        word: fc.constantFrom("monrovia", "capital", "liberia", "river"),
        weight: fc.double({ min: 0.1, max: 8, noNaN: true }),
      }),
      { minLength: 1, maxLength: 2 }
    )
    .map((list) => list.map((t) => ({ ...t, forms: [t.word] }))),
});

function setUp({ texts, hits, licensed, terms }) {
  const articles = new Map([
    ["wp:A", { id: "wp:A", title: "Monrovia", subject: "history", license: "CC-BY-SA-4.0" }],
    [
      "wp:B",
      { id: "wp:B", title: "Other", subject: "history", license: licensed ? "CC-BY-SA-4.0" : "" },
    ],
  ]);
  const passages = new Map(
    texts.map((t, i) => [
      `p${i}`,
      { id: `p${i}`, articleId: i % 2 ? "wp:B" : "wp:A", headingPath: [], text: t },
    ])
  );
  const found = hits.map((h) => ({
    passageId: `p${h.n}`,
    relevance: h.relevance,
    articleId: h.n % 2 ? "wp:B" : "wp:A",
    title: h.n % 2 ? "Other" : "Monrovia",
  }));
  return { question: "What is Monrovia?", hits: found, passages, terms, articles, config, sensitive };
}

// ---------------------------------------------------------------------------
// P1 — citation resolution
// ---------------------------------------------------------------------------

test("P1 citation-resolution (ask-mode R3.1-R3.3): every displayed quote is a verbatim substring of its passage", () => {
  let answers = 0;
  fc.assert(
    fc.property(world, (w) => {
      const input = setUp(w);
      const result = decide(input);
      if (result.kind !== "answer") return;
      answers += 1;
      assert.ok(result.extracts.length > 0 && result.extracts.length <= config.maxExtracts);
      for (const x of result.extracts) {
        const passage = input.passages.get(x.passageId);
        assert.ok(passage, `P1 FAIL: extract references unknown passage ${x.passageId}`);
        assert.ok(x.text.trim(), "P1 FAIL: extract text is blank");
        // The character-for-character check (R3.1).
        assert.ok(
          passage.text.includes(x.text),
          `P1 FAIL: extract text not found in passage\n  extract: ${JSON.stringify(x.text)}\n  passage: ${JSON.stringify(passage.text)}`
        );
        // The start/end offsets must also agree (R3.1).
        assert.equal(
          passage.text.slice(x.start, x.end),
          x.text,
          `P1 FAIL: offsets [${x.start},${x.end}] do not match extract text`
        );
        // License is read from the manifest, not from the extract itself (R2.2).
        const article = input.articles.get(passage.articleId);
        assert.ok(article?.license, `P1 FAIL: extract from unlicensed article ${passage.articleId}`);
        assert.equal(x.license, article.license, "P1 FAIL: extract carries wrong license");
      }
    }),
    { numRuns: 1000 }
  );
  assert.ok(answers > 100, `P1: must reach many answers, not only refusals — got ${answers}`);
});

test("P1 citation-resolution (ask-mode R3.2): a gate that rejects changed text, an unknown passage, or no license", () => {
  fc.assert(
    fc.property(text, fc.nat(), fc.nat(), (body, a, b) => {
      const passages = new Map([
        ["p", { id: "p", articleId: "wp:A", headingPath: [], text: body }],
      ]);
      const articles = new Map([["wp:A", { id: "wp:A", title: "T", license: "L" }]]);
      const get = (id) => passages.get(id) ?? null;
      const start = a % body.length;
      const end = start + 1 + (b % (body.length - start));
      const good = { passageId: "p", start, end, text: body.slice(start, end) };

      assert.equal(
        resolveExtracts([good], get, articles).length,
        good.text.trim() ? 1 : 0,
        "P1 FAIL: a good extract should resolve"
      );

      // One character changed — must not resolve (R3.1 "character for character").
      const i = b % good.text.length;
      const changed = { ...good, text: good.text.slice(0, i) + "\u0001" + good.text.slice(i + 1) };
      assert.deepEqual(
        resolveExtracts([changed], get, articles),
        [],
        "P1 FAIL: altered extract should be rejected"
      );

      // Unknown passage id — must not resolve (R3.1 "passage id exists").
      assert.deepEqual(
        resolveExtracts([{ ...good, passageId: "q" }], get, articles),
        [],
        "P1 FAIL: unknown passage should be rejected"
      );

      // No license — must not resolve (R2.2, license-record steering).
      assert.deepEqual(
        resolveExtracts([good], get, new Map([["wp:A", { id: "wp:A", title: "T" }]])),
        [],
        "P1 FAIL: unlicensed article should be rejected"
      );
    }),
    { numRuns: 300 }
  );
});

// ---------------------------------------------------------------------------
// P2 — refusal below threshold
// ---------------------------------------------------------------------------

test("P2 refusal-below-threshold (ask-mode R3.4): relevance below the threshold always produces a Refusal", () => {
  fc.assert(
    fc.property(
      world,
      fc.double({ min: 0, max: config.threshold.keyword - 1e-9, noNaN: true }),
      (w, low) => {
        const input = setUp(w);
        if (input.hits.length) input.hits[0].relevance = low;
        const result = decide(input);
        assert.equal(
          result.kind,
          "refusal",
          `P2 FAIL: best relevance ${low} < threshold ${config.threshold.keyword} should refuse`
        );
        // Related articles must have relevance >= relatedFloor (R3.5).
        for (const r of result.related) {
          assert.ok(
            input.hits.some(
              (h) => h.articleId === r.articleId && h.relevance >= config.relatedFloor
            ),
            `P2 FAIL: related article ${r.articleId} does not meet relatedFloor ${config.relatedFloor}`
          );
        }
        assert.ok(result.related.length <= 5, "P2 FAIL: more than 5 related articles");
      }
    ),
    { numRuns: 300 }
  );
});

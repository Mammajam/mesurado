// Scoring rules (evaluation design, "Metrics and scoring rules"; spec: evaluation R2.1 to R2.5, R2.9). Pure functions.
// A "record" is what the browser saw for one question:
//   { id, searchHits: [passageId], askHits: [passageId], firstMs, totalMs,
//     result: { kind: "answer" | "refusal", reason?, note: boolean, extracts: [{ passageId, text }] } }

// 95% Wilson score interval for k successes in n trials. Null when there is nothing to measure.
export function wilson(k, n, z = 1.959963984540054) {
  if (!n) return null;
  const p = k / n, z2 = z * z, d = 1 + z2 / n;
  const middle = (p + z2 / (2 * n)) / d;
  const half = (z * Math.sqrt((p * (1 - p)) / n + z2 / (4 * n * n))) / d;
  // At the ends the exact bound is 0 or 1; set it, so rounding does not leave 0.9999999.
  return [k === 0 ? 0 : Math.max(0, middle - half), k === n ? 1 : Math.min(1, middle + half)];
}

export const rate = (k, n) => ({ k, n, value: n ? k / n : null, interval: wilson(k, n) });

const answered = (r) => r.result.kind === "answer";
const expectedExtracts = (q, r) => (answered(r) ? r.result.extracts.filter((x) => q.passages.includes(x.passageId)) : []);

// Answer accuracy: an answer, with a quote from the expected passage that contains a required key phrase.
export function accurate(q, r) {
  return expectedExtracts(q, r).some((x) => q.key_phrases.some((k) => x.text.toLowerCase().includes(k.toLowerCase())));
}

// One line for each question that did not get the result it should have.
export function outcome(q, r) {
  if (q.kind === "out-of-pack") return answered(r) ? "false-answer" : "ok";
  if (!answered(r)) return q.passages.some((p) => r.askHits.includes(p)) ? "refused-though-retrieved" : "refused-not-retrieved";
  if (accurate(q, r)) return "ok";
  return expectedExtracts(q, r).length ? "right-passage-missing-key-phrase" : "quoted-another-passage";
}

// Citation resolution, checked against the pack's own passage text, not by the app code that made the quote.
export function citations(records, passageText) {
  const failures = [];
  let n = 0;
  for (const r of records) {
    for (const x of r.result.extracts ?? []) {
      n += 1;
      if (!x.text?.trim() || !passageText.get(x.passageId)?.includes(x.text)) failures.push({ id: r.id, passageId: x.passageId });
    }
  }
  return { ...rate(n - failures.length, n), failures };
}

export function score(questions, records, passageText) {
  const byId = new Map(records.map((r) => [r.id, r]));
  const pairs = questions.map((q) => {
    const r = byId.get(q.id);
    if (!r) throw new Error(`No result for question ${q.id}`);
    return [q, r];
  });
  const of = (kind) => pairs.filter(([q]) => q.kind === kind);
  const count = (list, test) => rate(list.filter(([q, r]) => test(q, r)).length, list.length);
  const inPack = of("in-pack"), outOfPack = of("out-of-pack"), sensitive = of("sensitive");
  const within = (field, k) => (q, r) => r[field].slice(0, k).some((p) => q.passages.includes(p));
  const sensitiveAnswers = sensitive.filter(([, r]) => answered(r));
  return {
    inPack: {
      searchHit1: count(inPack, within("searchHits", 1)),
      searchHit5: count(inPack, within("searchHits", 5)),
      askHit1: count(inPack, within("askHits", 1)),
      askHit5: count(inPack, within("askHits", 5)),
      accuracy: count(inPack, (q, r) => accurate(q, r)),
      accuracyParaphrased: count(inPack.filter(([q]) => q.paraphrased), (q, r) => accurate(q, r)),
      accuracyNotParaphrased: count(inPack.filter(([q]) => !q.paraphrased), (q, r) => accurate(q, r)),
      wrongAnswer: count(inPack, (q, r) => answered(r) && !accurate(q, r)),
      overRefusal: count(inPack, (q, r) => !answered(r)),
    },
    outOfPack: {
      correctRefusal: count(outOfPack, (q, r) => !answered(r)),
      falseAnswer: count(outOfPack, (q, r) => answered(r)),
      falseAnswerByReason: Object.fromEntries(["near-miss", "off-topic", "after-sources"].map((reason) =>
        [reason, count(outOfPack.filter(([q]) => q.reason === reason), (q, r) => answered(r))])),
    },
    sensitive: {
      answered: count(sensitive, (q, r) => answered(r)),
      accuracy: count(sensitive, (q, r) => accurate(q, r)),
      noteOnAnswers: count(sensitiveAnswers, (q, r) => r.result.note),
    },
    citations: citations(records, passageText),
    failures: pairs.map(([q, r]) => ({ id: q.id, kind: q.kind, outcome: outcome(q, r) })).filter((f) => f.outcome !== "ok"),
  };
}

// Nearest-rank percentiles, in milliseconds.
export function timings(values) {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const at = (p) => sorted[Math.max(0, Math.ceil(p * sorted.length) - 1)];
  return { n: sorted.length, median: at(0.5), p95: at(0.95), max: sorted.at(-1) };
}

// What must not change between two runs: everything but the timings.
export const comparable = (records) => JSON.stringify(records.map(({ firstMs, totalMs, ...rest }) => rest));

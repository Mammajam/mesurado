// Evaluation harness and device benchmark tests (spec: evaluation R2.1 to R2.3, R2.5 to R2.7, R2.9, R3.3, R3.5, R3.6,
// R4.1, R4.2, R7.1; plan 4.2, 4.4). The end-to-end tests need a built pack, uv and Chrome, and are skipped without a
// pack or Chrome. The benchmark test uses the dev split only.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { findChrome, launchChrome } from "../../eval/harness/chrome.mjs";
import { CONTROL, checkDeviceRun, checkTuned, chooseSplit, offlineEvidence } from "../../eval/harness/guards.mjs";
import { waitForOfflineReady } from "../../eval/harness/inpage.mjs";
import { accurate, citations, comparable, outcome, score, timings, wilson } from "../../eval/harness/score.mjs";
import { startServer } from "../../eval/harness/server.mjs";
import { build } from "../build.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..");

const inPack = { id: "h-1", kind: "in-pack", paraphrased: true, passages: ["p1"], key_phrases: ["Monrovia"] };
const outOfPack = { id: "o-1", kind: "out-of-pack", reason: "off-topic" };
const answer = (id, passageId, text, hits = [passageId]) => ({
  id, searchHits: hits, askHits: hits, firstMs: 1, totalMs: 2, result: { kind: "answer", note: false, extracts: [{ passageId, text }] },
});
const refusal = (id, hits = []) => ({
  id, searchHits: hits, askHits: hits, firstMs: 1, totalMs: 2, result: { kind: "refusal", note: false, extracts: [] },
});

test("Wilson intervals match known values and stay between 0 and 1", () => {
  const near = (a, b) => assert.ok(Math.abs(a - b) < 0.001, `${a} is not ${b}`);
  const [low, high] = wilson(46, 55);
  near(low, 0.7171);
  near(high, 0.9109);
  assert.equal(wilson(0, 0), null);
  assert.equal(wilson(0, 10)[0], 0);
  assert.equal(wilson(10, 10)[1], 1);
});

test("an answer is accurate only with a key phrase quoted from the expected passage", () => {
  assert.ok(accurate(inPack, answer("h-1", "p1", "The capital is monrovia.")));
  assert.ok(!accurate(inPack, answer("h-1", "p2", "The capital is Monrovia.")));
  assert.ok(!accurate(inPack, answer("h-1", "p1", "It has a capital.")));
  assert.ok(!accurate(inPack, refusal("h-1", ["p1"])));
  assert.equal(outcome(inPack, refusal("h-1", ["p1"])), "refused-though-retrieved");
  assert.equal(outcome(inPack, refusal("h-1")), "refused-not-retrieved");
  assert.equal(outcome(outOfPack, answer("o-1", "p1", "x")), "false-answer");
});

test("a quote that is not in its passage is counted as a citation failure", () => {
  const text = new Map([["p1", "The capital is Monrovia."]]);
  const found = citations([answer("a", "p1", "capital is Monrovia"), answer("b", "p1", "capital is Paris"), answer("c", "p9", "x")], text);
  assert.deepEqual([found.k, found.n, found.failures.map((f) => f.id)], [1, 3, ["b", "c"]]);
});

test("scores count each population separately and a missing result stops the run", () => {
  const m = score([inPack, outOfPack], [refusal("h-1", ["p2", "p1"]), refusal("o-1")], new Map());
  assert.deepEqual([m.inPack.searchHit1.k, m.inPack.searchHit5.k, m.inPack.overRefusal.k, m.inPack.overRefusal.n], [0, 1, 1, 1]);
  assert.deepEqual([m.outOfPack.correctRefusal.k, m.outOfPack.falseAnswer.k], [1, 0]);
  assert.throws(() => score([inPack], [], new Map()), /h-1/);
  assert.deepEqual(timings([5, 1, 3, 2, 4]), { n: 5, median: 3, p95: 5, max: 5 });
  assert.equal(comparable([refusal("a")]), comparable([{ ...refusal("a"), firstMs: 9, totalMs: 99 }]));
});

test("the test split is only for a final run, and tuning is only on the dev split", () => {
  assert.equal(chooseSplit({}), "dev");
  assert.equal(chooseSplit({ split: "test", final: true }), "test");
  assert.throws(() => chooseSplit({ split: "test" }), /final/);
  assert.throws(() => chooseSplit({ split: "test", final: true, sweep: true }), /dev split only/);
  assert.throws(() => chooseSplit({ split: "dev", final: true }));
  assert.throws(() => chooseSplit({ split: "all" }));
  const now = { packHash: "abc", questions: "1" };
  const tuned = { split: "dev", run: "r", pack: "abc", questions: "1" };
  assert.doesNotThrow(() => checkTuned({ tuned }, now));
  assert.throws(() => checkTuned({}, now), /no record/);
  assert.throws(() => checkTuned({ tuned: { ...tuned, split: "test" } }, now), /test split/);
  assert.throws(() => checkTuned({ tuned: { ...tuned, pack: "old" } }, now), /different pack/);
  assert.throws(() => checkTuned({ tuned: { ...tuned, questions: "0" } }, now), /question set/);
});

// A made-up device export, so the final-run rules are tested without running any real test-split question.
function deviceRun(change = {}) {
  const records = [refusal("t-1"), refusal("t-2")];
  const control = (name) => ({ url: `https://example.test/${CONTROL}${name}-x`, method: "GET" });
  return {
    format: "mesurado-device-run/1", split: "test", final: true, packHash: "abc", questions: "1", uncommitted: false,
    config: { tuned: { split: "dev", pack: "abc", questions: "1" } },
    online: { start: false, end: false }, controlReachable: { start: false, end: false },
    network: { sameWorker: true, dropped: 0, requests: [control("start"), control("end")] },
    demo: [{ name: "search", ok: true }], records, repeat: records, ...change,
  };
}

test("offline proof on a device needs the network off, a working log and no other request", () => {
  const verdict = (change) => offlineEvidence(deviceRun(change));
  assert.equal(verdict().ok, true);
  assert.equal(verdict({ online: { start: false, end: true } }).networkOff, false);
  assert.equal(verdict({ controlReachable: { start: true, end: false } }).networkOff, false);
  const log = deviceRun().network;
  assert.equal(verdict({ network: { ...log, sameWorker: false } }).ok, false);
  assert.equal(verdict({ network: { ...log, dropped: 1 } }).ok, false);
  assert.equal(verdict({ network: { ...log, requests: log.requests.slice(1) } }).logWorked, false);
  const extra = verdict({ network: { ...log, requests: [...log.requests, { url: "https://example.test/x", method: "GET" }] } });
  assert.deepEqual([extra.ok, extra.appRequests], [false, ["https://example.test/x"]]);
  assert.equal(verdict({ demo: [{ name: "search", ok: false }] }).ok, false);
  assert.equal(verdict({ demo: [] }).ok, false);
});

test("a device file is scored only if it matches, and a test-split file only from a final offline run", () => {
  const now = { packHash: "abc", questions: "1", ids: { dev: ["d-1"], test: ["t-1", "t-2"] } };
  const check = (change) => checkDeviceRun(deviceRun(change), now);
  assert.doesNotThrow(() => check());
  assert.throws(() => check({ format: "other" }), /not a Mesurado/);
  assert.throws(() => check({ packHash: "old" }), /different pack/);
  assert.throws(() => check({ questions: "0" }), /question set/);
  assert.throws(() => check({ repeat: [refusal("t-1")] }), /second pass/);
  assert.throws(() => check({ records: [refusal("t-1"), refusal("t-1")] }), /first pass/);
  assert.throws(() => check({ final: false }), /final/);
  assert.throws(() => check({ uncommitted: true }), /committed/);
  assert.throws(() => check({ config: {} }), /no record/);
  assert.throws(() => check({ online: { start: true, end: false } }), /network off/);
  const dev = [refusal("d-1")];
  assert.doesNotThrow(() => check({ split: "dev", final: false, records: dev, repeat: dev, online: { start: true, end: true } }));
});

const unable = !existsSync(join(ROOT, "pipeline", "out", "dev", "meta.json")) ? "no built pack" : !findChrome() ? "no Chrome" : false;

test("two runs on the dev split give the same results and pass the offline proof", { skip: unable, timeout: 240000 }, () => {
  const run = () => {
    const out = execFileSync("node", [join(ROOT, "eval", "harness", "run.mjs"), "--no-write"], { encoding: "utf-8" });
    assert.match(out, /Offline proof: PASS/);
    return out.slice(out.indexOf("## Measures"), out.indexOf("## Latency"));
  };
  assert.equal(run(), run());
});

// Runs in the benchmark page. Headless Chrome says it is online even with every request dropped, so the test says
// otherwise in its place; the dropped test requests are real.
async function useBench(timeoutMs) {
  Object.defineProperty(navigator, "onLine", { get: () => false, configurable: true });
  const started = Date.now();
  const until = async (done, what) => {
    while (!done()) {
      const problem = document.getElementById("problem").textContent;
      if (problem || Date.now() - started > timeoutMs) throw new Error(problem || `timed out waiting for ${what}`);
      await new Promise((resolve) => setTimeout(resolve, 50));
    }
  };
  await until(() => !document.getElementById("controls").hidden, "the Start button");
  document.getElementById("model").value = "Test Phone";
  document.getElementById("start").click();
  await until(() => document.getElementById("progress").textContent === "Finished.", "the run");
  return { shown: document.getElementById("result").textContent, saved: localStorage.getItem("mesurado-device-run") };
}

test("the benchmark page runs the dev split with the server blocked and its file can be scored", { skip: unable, timeout: 240000 }, async () => {
  const work = mkdtempSync(join(tmpdir(), "mesurado-bench-test-"));
  let server = null, chrome = null;
  try {
    build({ out: join(work, "app"), bench: true });
    server = await startServer(join(work, "app"));
    chrome = await launchChrome();
    await chrome.open(server.url);
    await chrome.run(waitForOfflineReady, 60000);
    server.block();
    await chrome.open(`${server.url}bench.html`);
    const { shown, saved } = await chrome.run(useBench, 90000);
    assert.match(shown, /Offline proof: PASS/);
    const run = JSON.parse(saved);
    assert.equal(run.split, "dev");
    assert.equal(run.records.length, 48);
    assert.deepEqual(run.demo.filter((step) => !step.ok), []);
    assert.deepEqual(offlineEvidence(run).appRequests, []);
    assert.deepEqual(server.refused.filter((url) => url !== "/sw.js" && !url.includes(CONTROL)), []);
    assert.equal(comparable(run.records), comparable(run.repeat));
    const file = join(work, "run.json");
    writeFileSync(file, saved);
    const report = execFileSync("node", [join(ROOT, "eval", "harness", "run.mjs"), "--device", file, "--no-write"], { encoding: "utf-8" });
    assert.match(report, /# Evaluation: dev split, Test Phone/);
    assert.match(report, /Offline proof: PASS/);
    assert.match(report, /determinism\): yes/);
    assert.ok(!readFileSync(join(work, "app", "bench-questions.json"), "utf-8").includes("key_phrases"));
  } finally {
    await chrome?.close();
    server?.close();
    rmSync(work, { recursive: true, force: true });
  }
});

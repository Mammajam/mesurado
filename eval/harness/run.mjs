// Evaluation harness (plan 4.2; spec: evaluation R2, R3, R4). One command:
//   npm run eval --prefix app                          dev split: report and files in eval/results/
//   npm run eval --prefix app -- --no-write            the same, printed only
//   npm run eval --prefix app -- --sweep               dev-split threshold table
//   npm run eval --prefix app -- --sweep --apply T,S   also write threshold T and sentence score S into ask.json
//   npm run eval --prefix app -- --split test --final  the final run only
//   npm run eval --prefix app -- --device FILE         score a file saved by the benchmark page on a phone
// Needs a built pack, uv, and Chrome (set CHROME_PATH if it is not found). Uses no network.
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from "node:fs";
import { arch, cpus, platform, release, tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { parseArgs } from "node:util";
import { build } from "../../app/build.mjs";
import { launchChrome } from "./chrome.mjs";
import { checkDeviceRun, checkTuned, chooseSplit, offlineEvidence } from "./guards.mjs";
import { demoFlow, runQuestions, waitForOfflineReady } from "./inpage.mjs";
import { runReport, sweepReport } from "./report.mjs";
import { comparable, score, timings } from "./score.mjs";
import { startServer } from "./server.mjs";
import { ROOT, buildState, python } from "./tools.mjs";

const RESULTS = join(ROOT, "eval", "results");
const ASK_CONFIG = join(ROOT, "app", "config", "ask.json");
const THRESHOLDS = [0.3, 0.4, 0.5, 0.55, 0.6, 0.65, 0.7, 0.75, 0.8, 0.85, 0.9, 0.95, 1];
const SENTENCE_SCORES = [0.5, 0.6, 0.65, 0.7, 0.75, 0.8, 0.95];
const WAIT_MS = 60000;

const json = (path) => JSON.parse(readFileSync(path, "utf-8"));
// Paths typed after `npm run eval --prefix app --` are meant from where the command was typed, not from app/.
const fromCaller = (path) => resolve(process.env.INIT_CWD ?? process.cwd(), path);

const sizeOf = (dir) => readdirSync(dir, { recursive: true, withFileTypes: true })
  .filter((d) => d.isFile()).reduce((n, d) => n + statSync(join(d.parentPath, d.name)).size, 0);

// `built` is the app built for a desktop run. A device run has only what the phone listed, so install size is left out.
function packFacts(pack, built, warnings) {
  const meta = json(join(pack, "meta.json"));
  const items = json(join(pack, "manifest.json")).items;
  return {
    hash: meta.content_hash,
    facts: {
      articles: meta.articles, passages: meta.passages, subjects: meta.subjects, items: items.length,
      licensed: items.filter((i) => i.license).length, bytes: sizeOf(pack),
      installBytes: built ? built.shellBytes + built.pack.bytes : null, warnings,
    },
  };
}

// Fail before measuring anything if a question has lost its source or the pack is not valid (R3.6).
function loadSet(pack, work) {
  const exported = join(work, "questions.json");
  python(["eval/preflight.py", "--pack", pack, "--export", exported], "Question preflight");
  const validation = JSON.parse(python(["-m", "pipeline.validate", pack, "--json"], "Pack validator"));
  return { set: json(exported), warnings: validation.warnings?.length ?? 0 };
}

const passageTexts = (pack) => new Map(readFileSync(join(pack, "passages.jsonl"), "utf-8").split("\n").filter(Boolean)
  .map((line) => JSON.parse(line)).map((p) => [p.id, p.text]));

const kindCounts = (questions) =>
  ["in-pack", "out-of-pack", "sensitive"].map((k) => `${questions.filter((q) => q.kind === k).length} ${k}`).join(", ");

function writeResults(name, data, markdown) {
  mkdirSync(RESULTS, { recursive: true });
  writeFileSync(join(RESULTS, `${name}.json`), `${JSON.stringify(data, null, 1)}\n`);
  writeFileSync(join(RESULTS, `${name}.md`), markdown);
  console.log(`wrote eval/results/${name}.json and .md`);
}

function measures(run, questions, records, repeat, passageText, engineStartMs) {
  run.deterministic = Boolean(repeat) && comparable(records) === comparable(repeat);
  run.metrics = score(questions, records, passageText);
  run.latency = {
    first: timings(records.map((r) => r.firstMs)), total: timings(records.map((r) => r.totalMs)), engineStartMs,
  };
  run.records = records;
}

// Accuracy has no pass mark (R4.3); a broken citation, a network request or a changed result is a defect.
const exitCode = (run) =>
  (run.offline.ok !== false && run.deterministic && !run.metrics.citations.failures.length ? 0 : 1);

// Score a file saved by the benchmark page. Nothing is run here: the answers and timings are the phone's.
function scoreDevice(file, pack, work, noWrite) {
  const device = json(file);
  const { set, warnings } = loadSet(pack, work);
  const { hash, facts } = packFacts(pack, null, warnings);
  const ids = Object.fromEntries(["dev", "test"].map((s) => [s, set.questions.filter((q) => q.split === s).map((q) => q.id)]));
  checkDeviceRun(device, { packHash: hash, questions: set.version, ids });
  const questions = set.questions.filter((q) => q.split === device.split);
  const proof = offlineEvidence(device);
  const run = {
    id: `device-${device.split}-${device.date.replace(/[-:]|\.\d+/g, "")}-${hash.slice(0, 8)}`,
    date: device.date, split: device.split,
    setup: {
      commit: device.commit, uncommitted: device.uncommitted, packHash: hash, pack: facts, appPack: device.appPack,
      shell: device.shell, questions: set.version, counts: kindCounts(questions), config: device.config,
      device: device.device, browser: device.device.userAgent,
    },
    offline: { ...proof, tested: proof.networkOff, ok: proof.networkOff ? proof.ok : null, steps: device.demo },
  };
  measures(run, questions, device.records, device.repeat, passageTexts(pack), device.engineStartMs);
  const markdown = runReport(run);
  console.log(markdown);
  const slug = String(device.device.model).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "device";
  if (!noWrite) writeResults(`${device.date.slice(0, 10)}-${hash.slice(0, 8)}-${slug}-${device.split}`, run, markdown);
  return exitCode(run);
}

async function main(argv) {
  const { values: args } = parseArgs({ args: argv, options: {
    split: { type: "string", default: "dev" }, final: { type: "boolean", default: false },
    sweep: { type: "boolean", default: false }, apply: { type: "string" },
    pack: { type: "string" }, "no-write": { type: "boolean", default: false }, device: { type: "string" },
  } });
  const pack = args.pack ? fromCaller(args.pack) : join(ROOT, "pipeline", "out", "dev");
  if (args.device) {
    if (args.sweep || args.apply || args.final || args.split !== "dev") {
      throw new Error("--device takes its split from the file. Use it only with --pack and --no-write.");
    }
    const work = mkdtempSync(join(tmpdir(), "mesurado-eval-"));
    try {
      return scoreDevice(fromCaller(args.device), pack, work, args["no-write"]);
    } finally {
      rmSync(work, { recursive: true, force: true });
    }
  }
  const split = chooseSplit(args);
  if (args.apply && !args.sweep) throw new Error("--apply goes with --sweep.");
  const work = mkdtempSync(join(tmpdir(), "mesurado-eval-"));
  let server = null, chrome = null;
  try {
    const { set, warnings } = loadSet(pack, work);
    const questions = set.questions.filter((q) => q.split === split);

    const built = build({ pack, out: join(work, "app") });
    const { hash, facts } = packFacts(pack, built, warnings);
    if (args.final) checkTuned(json(ASK_CONFIG), { packHash: hash, questions: set.version });

    server = await startServer(join(work, "app"));
    chrome = await launchChrome();
    await chrome.open(server.url);
    await chrome.run(waitForOfflineReady, WAIT_MS);
    const grid = args.sweep ? THRESHOLDS.flatMap((threshold) => SENTENCE_SCORES.map((sentenceScoreMin) => ({ threshold, sentenceScoreMin }))) : null;
    const first = await chrome.run(runQuestions, questions.map(({ id, question }) => ({ id, question })), grid);

    const now = new Date();
    const day = now.toISOString().slice(0, 10);
    const run = {
      id: `${args.sweep ? "sweep" : split}-${now.toISOString().replace(/[-:]|\.\d+/g, "")}-${hash.slice(0, 8)}`,
      date: now.toISOString(), split,
      setup: {
        ...buildState(), packHash: hash, pack: facts, appPack: built.pack.version, questions: set.version,
        counts: kindCounts(questions), config: first.config,
        device: `${cpus()[0].model}, ${platform()} ${release()} ${arch()}`, browser: chrome.version,
      },
    };
    const passageText = passageTexts(pack);
    const write = (name, data, markdown) => {
      if (!args["no-write"]) writeResults(name, data, markdown);
    };

    if (args.sweep) {
      run.rows = grid.map((setting, i) => {
        const { failures, ...metrics } = score(questions, first.settings[i], passageText);
        return { setting, metrics };
      });
      const markdown = sweepReport(run);
      console.log(markdown);
      write(`${day}-${hash.slice(0, 8)}-sweep-${first.config.mode}`, run, markdown);
      if (args.apply) apply(args.apply, grid, run, first.config.mode);
      return run.rows.every((r) => !r.metrics.citations.failures.length) ? 0 : 1;
    }

    // Offline proof: nothing may be asked of the server from here on (R2.7). The second pass also checks determinism.
    server.block();
    await chrome.reload();
    const steps = await chrome.run(demoFlow, WAIT_MS);
    let second = null;
    try {
      second = await chrome.run(runQuestions, questions.map(({ id, question }) => ({ id, question })), null);
      steps.push({ name: `all ${questions.length} questions`, ok: true });
    } catch (error) {
      steps.push({ name: `all ${questions.length} questions`, ok: false, error: error.message });
    }
    const appRequests = server.refused.filter((url) => url !== "/sw.js");
    const otherHosts = chrome.requests.filter((url) => /^(https?|wss?):/.test(url) && !url.startsWith(server.url));
    run.offline = {
      ok: steps.every((s) => s.ok) && !appRequests.length && !otherHosts.length,
      steps, appRequests, updateChecks: server.refused.length - appRequests.length, otherHosts,
    };
    measures(run, questions, first.records, second?.records, passageText, first.loadedMs);
    const markdown = runReport(run);
    console.log(markdown);
    write(`${day}-${hash.slice(0, 8)}-desktop-${split}`, run, markdown);
    return exitCode(run);
  } finally {
    await chrome?.close();
    server?.close();
    rmSync(work, { recursive: true, force: true });
  }
}

function apply(pair, grid, run, mode) {
  const [threshold, sentenceScoreMin] = pair.split(",").map(Number);
  if (!grid.some((s) => s.threshold === threshold && s.sentenceScoreMin === sentenceScoreMin)) {
    throw new Error(`--apply ${pair} is not a row of the sweep (threshold,sentence score).`);
  }
  const config = json(ASK_CONFIG);
  Object.assign(config, {
    version: "0.2.0-dev-tuned",
    note: `Keyword threshold and sentence score chosen from the dev-split sweep ${run.id}. The hybrid threshold is not tuned (no hybrid mode).`,
    threshold: { ...config.threshold, [mode]: threshold }, sentenceScoreMin,
    tuned: { split: run.split, run: run.id, pack: run.setup.packHash, questions: run.setup.questions },
  });
  writeFileSync(ASK_CONFIG, `${JSON.stringify(config, null, 2)}\n`);
  console.log(`ask.json: threshold.${mode} ${threshold}, sentenceScoreMin ${sentenceScoreMin}`);
}

main(process.argv.slice(2)).then(
  (code) => { process.exitCode = code; },
  (error) => {
    console.error(error.message);
    process.exitCode = 1;
  },
);

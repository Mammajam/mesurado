// Device benchmark page (spec: evaluation R2.6, R2.7, R3.3, R7; plan 4.4). It runs the shipped search and Ask code on
// this device and saves one JSON file. Scoring happens later on the development computer: `run.mjs --device FILE`.
import { demoFlow, runQuestions } from "./bench-run.js";
import { el } from "./dom.js";
import { dropSearchEngine, searchEngine } from "./engine.js";
import { CONTROL, checkTuned, chooseSplit, offlineEvidence } from "./guards.js";

const SAVED = "mesurado-device-run";
const WAIT_MS = 60000;
const $ = (id) => document.getElementById(id);
const json = async (path) => {
  const res = await fetch(path);
  if (!res.ok) throw new Error(`Could not read ${path} (${res.status})`);
  return res.json();
};
const say = (text) => { $("progress").textContent = text; };

function networkLog(reset = false) {
  return new Promise((resolve, reject) => {
    const channel = new MessageChannel();
    const timer = setTimeout(() => reject(new Error("The service worker did not answer. Close every Mesurado tab, open the app, then try again.")), 5000);
    channel.port1.onmessage = ({ data }) => {
      clearTimeout(timer);
      resolve(data);
    };
    navigator.serviceWorker.controller.postMessage({ type: "network-log", reset }, [channel.port2]);
  });
}

// True when a request for a file that was never cached gets any answer, which means the network is on.
const reachable = (name) => fetch(`${CONTROL}${name}-${Math.random().toString(36).slice(2, 8)}`, { cache: "no-store" })
  .then(() => true, () => false);

async function readiness(info) {
  if (!navigator.serviceWorker?.controller) return "Open the app first and wait for \"Ready to use without internet\", then return to this page.";
  const cache = await caches.open(`mesurado-pack-${info.version}`);
  if (!(await cache.match(new URL(`${info.base}_complete`, location.href).href))) {
    return "The content pack is not saved yet. Open the app and wait for \"Ready to use without internet\".";
  }
  return "";
}

async function runDemo() {
  const frame = el("iframe", { title: "Demo flow", src: "./" });
  frame.style.width = "100%";
  frame.style.height = "28rem";
  const loaded = new Promise((resolve) => frame.addEventListener("load", resolve, { once: true }));
  $("demo").replaceChildren(frame);
  await loaded;
  const steps = await demoFlow(WAIT_MS, frame.contentWindow);
  frame.remove(); // its search worker must not compete with the timed run
  return steps;
}

async function deviceFacts() {
  const hints = await navigator.userAgentData?.getHighEntropyValues?.(["model", "platform", "platformVersion"]).catch(() => null);
  const estimate = (await navigator.storage?.estimate?.()) ?? {};
  return {
    model: $("model").value.trim() || hints?.model || "unnamed device",
    platform: hints ? `${hints.platform} ${hints.platformVersion}`.trim() : "",
    memoryGB: navigator.deviceMemory ?? null,
    cores: navigator.hardwareConcurrency ?? null,
    screen: `${screen.width}x${screen.height} @${devicePixelRatio}`,
    storageUsed: estimate.usage ?? null,
    userAgent: navigator.userAgent,
  };
}

async function measure(set, info) {
  const split = $("split").value;
  const final = split === "test" && $("final").checked;
  chooseSplit({ split, final });
  const [config, started] = [await json("config/ask.json"), await networkLog(true)];
  const online = { start: navigator.onLine };
  const controlReachable = { start: await reachable("start") };
  if (split === "test") {
    checkTuned(config, { packHash: set.packHash, questions: set.version });
    if (set.uncommitted) throw new Error("A final run needs a build from committed files.");
    if (online.start || controlReachable.start) throw new Error("The network is on. Turn on airplane mode (and unplug any cable used to load the app) first.");
  }
  say("Demo flow...");
  const demo = await runDemo();
  const questions = set.questions.filter((q) => q.split === split).map(({ id, question }) => ({ id, question }));
  say("Starting search...");
  const first = await runQuestions(questions, null, (done, total) => say(`First pass: ${done} of ${total}`));
  dropSearchEngine(searchEngine(info)); // the second pass starts a new search worker
  const second = await runQuestions(questions, null, (done, total) => say(`Second pass: ${done} of ${total}`));
  controlReachable.end = await reachable("end");
  online.end = navigator.onLine;
  const log = await networkLog();
  return {
    format: "mesurado-device-run/1", date: new Date().toISOString(), split, final,
    questions: set.version, packHash: set.packHash, commit: set.commit, uncommitted: set.uncommitted,
    appPack: info.version, shell: log.version, config: first.config, device: await deviceFacts(),
    online, controlReachable,
    network: { sameWorker: log.started === started.started, requests: log.requests, dropped: log.dropped },
    demo, engineStartMs: first.loadedMs, records: first.records, repeat: second.records,
  };
}

const median = (values) => {
  const sorted = [...values].sort((a, b) => a - b);
  return Math.round(sorted[Math.ceil(sorted.length / 2) - 1]);
};

function show(run, saved) {
  const proof = offlineEvidence(run);
  const verdict = !proof.networkOff ? "Offline proof: NOT TESTED (the network was on)" : `Offline proof: ${proof.ok ? "PASS" : "FAIL"}`;
  const name = `mesurado-${run.split}-${run.date.replace(/[-:]|\.\d+/g, "")}.json`;
  const url = URL.createObjectURL(new Blob([JSON.stringify(run)], { type: "application/json" }));
  $("result").replaceChildren(
    el("div", { className: "card" },
      el("h2", {}, verdict),
      el("p", {}, `${run.device.model}, ${run.split} half, ${new Date(run.date).toLocaleString()}`),
      el("ul", {}, ...run.demo.map((s) => el("li", {}, `${s.ok ? "pass" : "FAIL"}: ${s.name}${s.error ? ` (${s.error})` : ""}`))),
      el("p", {}, `Requests to the network by the app: ${proof.appRequests.length}. Network log ${proof.logWorked ? "worked" : "did NOT work"}.`),
      el("p", {}, `${run.records.length} questions. Median ${median(run.records.map((r) => r.totalMs))} ms to an answer or refusal. Search start ${run.engineStartMs} ms.`),
      el("p", {}, el("a", { className: "button", href: url, download: name }, "Download the results file")),
      !saved && el("p", { className: "problem" }, "This browser could not keep a copy. Download the file before leaving the page.")));
}

function keep(run) {
  try {
    localStorage.setItem(SAVED, JSON.stringify(run));
    return true;
  } catch {
    return false;
  }
}

function lastRun() {
  try {
    return JSON.parse(localStorage.getItem(SAVED));
  } catch {
    return null;
  }
}

async function start() {
  const [set, info] = await Promise.all([json("bench-questions.json"), json("pack.json")]);
  const count = (half) => set.questions.filter((q) => q.split === half).length;
  $("facts").replaceChildren(
    el("p", {}, `Commit ${set.commit.slice(0, 7)}${set.uncommitted ? " plus uncommitted changes" : ""}. Pack ${set.packHash.slice(0, 12)}.`),
    el("p", {}, `Question set ${set.version}: ${count("dev")} dev, ${count("test")} test.`));
  const previous = lastRun();
  if (previous) show(previous, true);
  const problem = await readiness(info);
  if (problem) {
    $("problem").textContent = problem;
    return;
  }
  $("controls").hidden = false;
  $("split").addEventListener("change", () => { $("final-row").hidden = $("split").value !== "test"; });
  $("start").addEventListener("click", async () => {
    $("start").disabled = true;
    $("problem").textContent = "";
    $("result").replaceChildren();
    try {
      const run = await measure(set, info);
      show(run, keep(run));
      say("Finished.");
    } catch (error) {
      console.error(error);
      say("");
      $("problem").textContent = String(error.message ?? error);
    }
    $("start").disabled = false;
  });
}

start().catch((error) => { $("problem").textContent = `The benchmark could not start. ${error.message}`; });

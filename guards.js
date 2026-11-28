// Rules that keep the reported numbers honest (spec: evaluation R1.5, R3.6, R4.1, R4.2). Pure functions.

// Which half a run may use. The test half is only for the final run, and never for a sweep.
export function chooseSplit({ split = "dev", final = false, sweep = false }) {
  if (split !== "dev" && split !== "test") throw new Error(`Unknown split: ${split}. Use dev or test.`);
  if (split === "test" && sweep) throw new Error("A sweep tunes thresholds, so it runs on the dev split only.");
  if (split === "test" && !final) throw new Error("The test split is kept for the final run. Add --final if this is that run.");
  if (final && split !== "test") throw new Error("--final goes with --split test.");
  return split;
}

// Before a final run the thresholds must already be fixed, from a dev-split sweep of this pack and question set.
export function checkTuned(config, { packHash, questions }) {
  const tuned = config.tuned;
  if (!tuned) throw new Error("ask.json has no record of a threshold sweep. Tune on the dev split first.");
  if (tuned.split !== "dev") throw new Error(`ask.json says its thresholds were tuned on the ${tuned.split} split.`);
  if (tuned.pack !== packHash) throw new Error("ask.json was tuned on a different pack. Run the sweep again.");
  if (tuned.questions !== questions) throw new Error("ask.json was tuned on a different question set version. Run the sweep again.");
}

// The benchmark page asks for one file that does not exist, once before and once after a run. With the network off the
// request must fail, and it must still show up in the service worker's log, which proves that the log was working.
export const CONTROL = "bench-control-";

// What a device run's own evidence says about the network (R2.7, R7.1).
export function offlineEvidence({ online, controlReachable, network, demo }) {
  const networkOff = [online.start, online.end, controlReachable.start, controlReachable.end].every((on) => on === false);
  const controls = network.requests.filter((r) => r.url.includes(CONTROL));
  const logWorked = network.sameWorker === true && network.dropped === 0 && controls.length >= 2;
  const appRequests = network.requests.filter((r) => !r.url.includes(CONTROL)).map((r) => r.url);
  const demoPassed = demo.length > 0 && demo.every((step) => step.ok);
  return { networkOff, logWorked, appRequests, demoPassed, ok: networkOff && logWorked && demoPassed && !appRequests.length };
}

// Before a device export is scored: it must be for this pack and question set, hold every question of one split, and,
// for the test split, be a final run of a committed build with tuned settings and the network off.
export function checkDeviceRun(run, { packHash, questions, ids }) {
  if (run?.format !== "mesurado-device-run/1") throw new Error("This file is not a Mesurado device run.");
  chooseSplit({ split: run.split, final: run.final });
  if (run.packHash !== packHash) throw new Error("The device ran a different pack from the one given here (--pack).");
  if (run.questions !== questions) throw new Error(`The device ran question set ${run.questions}; this is ${questions}.`);
  const wanted = [...ids[run.split]].sort().join();
  for (const [name, records] of [["first", run.records], ["second", run.repeat]]) {
    if ((records ?? []).map((r) => r.id).sort().join() !== wanted) {
      throw new Error(`The ${name} pass does not hold exactly the ${run.split} split's questions.`);
    }
  }
  if (run.split !== "test") return;
  checkTuned(run.config, { packHash, questions });
  if (run.uncommitted) throw new Error("A final run needs a build from committed files.");
  if (!offlineEvidence(run).networkOff) throw new Error("A final run needs the network off from start to end.");
}

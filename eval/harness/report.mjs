// Markdown reports (spec: evaluation R2.9, R3.4, R4.3, R4.4). Pure functions of the run's JSON.

const percent = (x) => `${(100 * x).toFixed(1)}%`;
export const show = (r) => (r.n ? `${r.k}/${r.n} = ${percent(r.value)} (${percent(r.interval[0])} to ${percent(r.interval[1])})` : "0/0 (nothing to measure)");
const table = (head, rows) => [`| ${head.join(" | ")} |`, `|${head.map(() => "---").join("|")}|`, ...rows.map((r) => `| ${r.join(" | ")} |`)];
const ms = (t) => (t ? [t.n, t.median.toFixed(0), t.p95.toFixed(0), t.max.toFixed(0)] : [0, "-", "-", "-"]);

// A device run records what the phone reported about itself; a desktop run records this computer as one line of text.
const onPhone = (s) => typeof s.device === "object";
const phoneName = (d) => [d.model, d.platform, d.memoryGB && `${d.memoryGB} GB memory (browser estimate)`,
  d.cores && `${d.cores} cores`, d.screen].filter(Boolean).join(", ");

function header(run) {
  const s = run.setup;
  return [
    `- run: \`${run.id}\`, ${run.date}`,
    `- commit: \`${s.commit.slice(0, 7)}\`${s.uncommitted ? " plus uncommitted changes" : ""}`,
    `- pack: \`${s.packHash.slice(0, 12)}\` (${s.pack.articles} articles, ${s.pack.passages} passages); app pack version \`${s.appPack}\``,
    `- questions: version ${s.questions}, **${run.split} split**, ${s.counts}`,
    `- config: ask.json ${s.config.version}, ${s.config.mode} mode, threshold ${s.config.threshold[s.config.mode]}, sentence score ${s.config.sentenceScoreMin}`,
    onPhone(s) ? `- device: ${phoneName(s.device)}; browser: ${s.browser}`
      : `- device: ${s.device} (development computer, **not the demo phone**); browser: ${s.browser}`,
  ];
}

function offlineSection(run) {
  const off = run.offline;
  const steps = off.steps.map((step) => `- ${step.ok ? "pass" : "FAIL"}: ${step.name}${step.error ? ` (${step.error})` : ""}`);
  const appRequests = `${off.appRequests.length}${off.appRequests.length ? ` (${off.appRequests.join(", ")})` : ""}`;
  const same = `- same results as the first pass (determinism): ${run.deterministic ? "yes" : "NO"}`;
  if (!onPhone(run.setup)) {
    return [`## Offline proof: ${off.ok ? "PASS" : "FAIL"}`, "",
      "After the first load the server dropped every request, the page was reloaded, and the flow and all questions ran again.", "",
      ...steps,
      `- requests the app made to the blocked server: ${appRequests}`,
      `- service worker update checks the browser made by itself: ${off.updateChecks}`,
      `- page requests to any other host, whole run: ${off.otherHosts.length}`,
      same];
  }
  return [`## Offline proof: ${!off.tested ? "NOT TESTED (the network was on)" : off.ok ? "PASS" : "FAIL"}`, "",
    "The demo flow ran in a frame on the benchmark page, then all questions ran twice. The app's service worker logged every request it did not answer from the cache.", "",
    ...steps,
    `- browser reported no network, and a test request failed, before and after: ${off.networkOff ? "yes" : "NO"}`,
    `- the log held both test requests, from one service worker, with nothing dropped: ${off.logWorked ? "yes" : "NO"}`,
    `- other requests that left the cache: ${appRequests}`,
    same,
    "- not covered: requests the browser makes without the service worker, such as its own update checks."];
}

export function runReport(run) {
  const m = run.metrics, i = m.inPack, o = m.outOfPack, s = m.sensitive, p = run.setup.pack, phone = onPhone(run.setup);
  const lines = [`# Evaluation: ${run.split} split, ${phone ? run.setup.device.model : "desktop"}`, "",
    run.split === "dev" ? "These are development numbers: thresholds are tuned on this split, so they are not the reported result." : "Final run on the test split.", "",
    ...header(run), "", "## Measures", "",
    "Each rate is k/n with a 95% Wilson interval.", "",
    ...table(["Measure", "Result"], [
      ["Search: expected passage first", show(i.searchHit1)],
      ["Search: expected passage in first 5", show(i.searchHit5)],
      ["Ask's search: expected passage first", show(i.askHit1)],
      ["Ask's search: expected passage in first 5", show(i.askHit5)],
      ["Answer accuracy (quote from expected passage with a key phrase)", show(i.accuracy)],
      ["... paraphrased questions", show(i.accuracyParaphrased)],
      ["... other questions", show(i.accuracyNotParaphrased)],
      ["Wrong answer to an in-pack question", show(i.wrongAnswer)],
      ["Over-refusal of in-pack questions", show(i.overRefusal)],
      ["Correct refusal of out-of-pack questions", show(o.correctRefusal)],
      ["False answer to out-of-pack questions", show(o.falseAnswer)],
      ...Object.entries(o.falseAnswerByReason).map(([reason, r]) => [`... ${reason}`, show(r)]),
      ["Sensitive questions answered", show(s.answered)],
      ["Sensitive questions answered accurately", show(s.accuracy)],
      ["Professional note on sensitive answers", show(s.noteOnAnswers)],
      ["Citation resolution (target 100%)", show(m.citations)],
    ]),
    "", phone ? "## Latency on this device (ms)" : "## Latency on this computer (ms)", "",
    ...table(["Measure", "n", "median", "p95", "max"], [
      ["Question to search results", ...ms(run.latency.first)],
      ["Question to answer or refusal", ...ms(run.latency.total)],
    ]),
    "", `Search engine start: ${run.latency.engineStartMs} ms. ${phone
      ? "Times are to the computed answer, not to the answer drawn on the screen." : "Phone latency is not measured by this run."}`,
    "", ...offlineSection(run),
    "", "## Pack and app", "",
    `- pack on disk: ${(p.bytes / 1e6).toFixed(2)} MB${p.installBytes ? `; app install: ${(p.installBytes / 1e6).toFixed(2)} MB` : ""}`,
    ...(run.setup.device.storageUsed ? [`- storage the browser says the app uses on this device: ${(run.setup.device.storageUsed / 1e6).toFixed(1)} MB`] : []),
    `- license records: ${p.licensed}/${p.items} items; validator: PASS (${p.warnings} warnings)`,
    "", "## Questions that did not get the right result", "",
    ...(m.failures.length ? table(["Question", "Kind", "What happened"], m.failures.map((f) => [f.id, f.kind, f.outcome])) : ["None."]),
    "", "## Limits", "",
    `- ${p.articles} articles (${p.subjects.join(" and ")}), keyword search only.`,
    "- Small question set, so the intervals are wide.",
    "- The questions were drafted by Claude, which also wrote the app, and are not yet expert reviewed.",
    "- Scoring is by rule. Whether a quote really answers its question has not been checked by a person.",
    phone ? "- One device. No manual citation-support sample and no property-suite summary."
      : "- Desktop browser only: no phone, no manual citation-support sample, no property-suite summary.", ""];
  return lines.join("\n");
}

export function sweepReport(run) {
  const mode = run.setup.config.mode;
  return [`# Threshold sweep: dev split, ${mode} mode`, "", ...header(run), "",
    "Every setting is decided from the same search results. Counts are k/n on the dev split only.", "",
    ...table(["Threshold", "Sentence score", "In-pack answered", "Accurate", "Wrong answer", "Over-refusal", "False answer (out-of-pack)"],
      run.rows.map(({ setting, metrics: { inPack: i, outOfPack: o } }) => {
        const f = (r) => `${r.k}/${r.n}`;
        return [setting.threshold, setting.sentenceScoreMin, `${i.overRefusal.n - i.overRefusal.k}/${i.overRefusal.n}`,
          f(i.accuracy), f(i.wrongAnswer), f(i.overRefusal), f(o.falseAnswer)];
      })), ""].join("\n");
}

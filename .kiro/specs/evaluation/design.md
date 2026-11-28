# Evaluation: design

Implements: requirements.md (R1 to R7).

## Overview
```
eval/questions.yaml --preflight.py--> resolve quotes to passages in the pack
        |
        v
 harness (Node) --loads--> the real app modules (search worker, Ask) in Chrome
        |                                  |-- desktop run: headless Chrome, network allowed or blocked
        |                                  '-- device run: bench.html on the demo phone, saves JSON, scored on the computer
        v
 scorer (rules) -> metrics + Wilson intervals -> eval/results/<date>-<packhash>-<device>.{json,md}
        '-> manual sample sheet (eval/results/manual-sample.csv) -> expert marks -> merged into the report
```

## Layout
```
eval/
  questions.yaml          the question set (versioned)
  splits.json             dev/test ids from a recorded seed
  preflight.py            checks the questions and splits against the pack; writes splits.json (`--split`)
  harness/                run.mjs (also the sweep), score, report, guards, inpage, chrome, server (.mjs)
  bench/                  bench.html, bench.js and prepare.mjs; added to the app only by `app/build.mjs --bench`
  results/                reports, sweeps, device logs, manual samples
```

## Question format
```yaml
- id: h-014
  kind: in-pack            # in-pack | out-of-pack | sensitive
  subject: history
  difficulty: medium
  paraphrased: true
  question: "Why did freed people from America settle on the coast of West Africa?"
  expected:                # in-pack only
    article: "wp:American_Colonization_Society"
    quote: "to resettle free African Americans"      # exact phrase inside the expected passage
  key_phrases: ["resettle", "freed", "free African Americans"]   # any one must appear in the answer
  note: "near-miss variant of h-013"
- id: o-007
  kind: out-of-pack
  question: "Who won the 2022 football World Cup?"
  reason: "after the pack's sources"
```
The file is a mapping with `version` and `questions`. Out-of-pack questions use `subject: other` when they belong to neither subject, and give a `reason` of
`near-miss`, `off-topic` or `after-sources`. Sensitive questions have expected sources like in-pack ones, plus a `topic`. Pack v1 uses the fallback size
(60 in-pack, 25 out-of-pack, 10 sensitive). A quote may occur in more than one passage of its article (an introduction repeating a section); each of those
passages counts as the expected passage.

`quote` is resolved to a passage at run time by exact search in the article's passages. If the pack is rechunked, questions still resolve. If the quote
is missing, preflight fails with the question id.

## Metrics and scoring rules
| Measure | Population | Rule |
|---|---|---|
| Retrieval hit@1, hit@5 | in-pack | expected passage id in the first 1 / 5 hits of `search()` |
| Answer accuracy | in-pack | card shown, an extract is from the expected passage, and extract text contains at least one `key_phrase` (case-insensitive) |
| Citation resolution | all shown extracts | passage exists and `passage.text.includes(extract.text)`; must be 100% |
| Citation support (manual) | sample of 30 answers | expert marks yes/no: does the cited passage answer the question |
| Correct refusal | out-of-pack | result kind is refusal |
| False-answer rate | out-of-pack | result kind is answer (100% minus correct refusal) |
| Over-refusal | in-pack | result kind is refusal |
| Sensitive-topic note | sensitive | answer card carries the professional note |
| Latency | all | time from submit to first result and to final card, median, p95, max |
| Offline proof | demo flow | zero network requests and all steps pass with the network blocked |

All rates are reported as `k/n` with a 95% Wilson interval, for example `46/55 = 83.6% (71.7% to 91.1%)`. With sets this small, the intervals
are wide, and the report says so.

## Dev/test split
`splits.json` records the seed and the ids in each half, stratified by kind and subject so both halves have in-pack and out-of-pack questions.
The harness refuses to run a sweep on the test split and records which split each reported number came from. The threshold sweep (dev split) runs per search mode and
writes a table of threshold, answer rate, false-answer rate and over-refusal; the chosen row is written into `ask.json` before the test run.

## Device run
Steps for a person: [docs/device-run.md](../../../docs/device-run.md).
- `node app/build.mjs --bench` adds `bench.html` to the app before the service worker lists its files, so the page also
  opens with no network. A normal build does not contain it. The build records the commit, whether files differ from it,
  the pack hash and the questions (ids, text and split only; expected answers stay on the computer). This replaces the
  earlier plan of a `?bench=1` route, so the app's own code has no benchmark mode.
- The page runs the demo flow in a frame, then every question of one half twice (a new search worker for the second
  pass), through the same functions as the desktop run (`eval/harness/inpage.mjs`). It keeps a copy of the result in
  local storage and offers it as a download. Nothing is sent anywhere.
- Offline proof: the service worker logs every request it does not answer from the cache. The page clears the log, asks
  for a file that does not exist before and after the run, and reads the log. PASS needs: the browser reports no network
  and both test requests fail; the log holds both, from the same worker, with nothing dropped; no other entry; every demo
  step passes. It cannot see requests the browser makes without the service worker.
- `run.mjs --device FILE` checks the file (pack hash, question version, exactly one half; for the test half also a final
  run, a committed build, tuned settings and the network off), scores it on the computer and writes the report.
- The desktop run drives the installed Chrome over its DevTools protocol, with no added packages. After the first load the local server drops and records
  every request, the page is reloaded and the flow and questions run again; the app must have asked for nothing. Chrome resolves no host but this computer.

## Report format (Markdown, generated)
Header (commit, pack hash, config versions, device, browser, date, mode), counts of articles, passages, questions and events, validator result, then the metric table with intervals,
the latency table, the threshold choices and sweep run id, the property-test summary, failure types found in the sample, and a limits section. The same numbers are written
to JSON for the Devpost text and write-up.

## Property-based test suite
Collected under `tests/properties/` (fast-check for the app, Hypothesis for the pipeline). Each file's header lists the spec requirement checked. The suite and its case counts are
summarized in the report (Kiro write-up evidence). Properties are defined in their feature specs; this spec owns the suite's runner and the summary.

## Hooks
- `.kiro/hooks/on-pack-change.json`: on change to `pipeline/out/**`, `pack/manifest.json` or `app/config/ask.json`: run validator, run desktop evaluation, write `eval/results/latest.md`.
- `.kiro/hooks/on-spec-change.json`: on change to `.kiro/specs/**`: regenerate `docs/test-checklist.md` listing each requirement and its tests.

## Budgets
| Item | Target |
|---|---|
| Desktop evaluation, pack v1 | under 5 minutes |
| Device run of the full question set | under 10 minutes |
| Report generation | under 10 seconds |

## Risks
- **Small samples:** intervals are wide; report them and avoid claiming more than the data supports.
- **Overfitting to the dev split:** the test split stays untouched until the final run; the harness refuses to tune on it.
- **Questions too easy or too similar to passages:** the paraphrase requirement and near-miss out-of-pack questions mitigate this; the expert's review checks it.
- **Question writing time:** 150 questions is a lot on a 2 to 4 hour day. Write them in batches from the first passages (plan 4.1 starts Nov 22) and keep the reduced target (60 in-pack, 25 out-of-pack) as the recorded fallback.
- **Device runs are manual and slow:** use the bench page and a script that prints the phone steps; do one early dry run before the final one.
- **A number looks bad:** it still gets reported; the plan's honesty rule is that an honest low number is more credible than an unverified high one.

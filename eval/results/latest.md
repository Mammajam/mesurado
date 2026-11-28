# Latest check of the pack

<!-- fingerprint: 55ca25c216f1e766a98afbf0d4b75f2f4556c49d03c5c90d99655a15ccfed34a -->
Written by `tools/hooks/on_pack_change.py` on 2026-11-27 22:46 UTC. Do not edit by hand.

## Pack
- name: dev, version: 2026-11-17+3387072c
- content hash: `3387072ca40594b7...`
- articles: 87, passages: 2826, subjects: geography, history

## Validator: PASS
- articles: 87
- distinct_licenses: 2
- errors: 0
- files: 98
- items: 90
- passages: 2826
- warnings: 1
- WARNING TIMELINE_UNREVIEWED: 62 of 62 events are not marked reviewed by the subject expert

## Evaluation
Desktop evaluation: passed in 2 s

```
# Evaluation: dev split, desktop

These are development numbers: thresholds are tuned on this split, so they are not the reported result.

- run: `dev-20261127T224629Z-3387072c`, 2026-11-27T22:46:29.371Z
- commit: `59816c8` plus uncommitted changes
- pack: `3387072ca405` (87 articles, 2826 passages); app pack version `712d69cbcebe`
- questions: version 1.0.0-draft, **dev split**, 30 in-pack, 13 out-of-pack, 5 sensitive
- config: ask.json 0.2.0-dev-tuned, keyword mode, threshold 0.55, sentence score 0.7
- device: Apple M5, darwin 27.2.0 arm64 (development computer, **not the demo phone**); browser: Chrome/158.0.8127.37

## Measures

Each rate is k/n with a 95% Wilson interval.

| Measure | Result |
|---|---|
| Search: expected passage first | 15/30 = 50.0% (33.2% to 66.8%) |
| Search: expected passage in first 5 | 22/30 = 73.3% (55.6% to 85.8%) |
| Ask's search: expected passage first | 14/30 = 46.7% (30.2% to 63.9%) |
| Ask's search: expected passage in first 5 | 22/30 = 73.3% (55.6% to 85.8%) |
| Answer accuracy (quote from expected passage with a key phrase) | 8/30 = 26.7% (14.2% to 44.4%) |
| ... paraphrased questions | 0/12 = 0.0% (0.0% to 24.2%) |
| ... other questions | 8/18 = 44.4% (24.6% to 66.3%) |
| Wrong answer to an in-pack question | 3/30 = 10.0% (3.5% to 25.6%) |
| Over-refusal of in-pack questions | 19/30 = 63.3% (45.5% to 78.1%) |
| Correct refusal of out-of-pack questions | 13/13 = 100.0% (77.2% to 100.0%) |
| False answer to out-of-pack questions | 0/13 = 0.0% (0.0% to 22.8%) |
| ... near-miss | 0/6 = 0.0% (0.0% to 39.0%) |
| ... off-topic | 0/4 = 0.0% (0.0% to 49.0%) |
| ... after-sources | 0/3 = 0.0% (0.0% to 56.1%) |
| Sensitive questions answered | 1/5 = 20.0% (3.6% to 62.4%) |
| Sensitive questions answered accurately | 1/5 = 20.0% (3.6% to 62.4%) |
| Professional note on sensitive answers | 1/1 = 100.0% (20.7% to 100.0%) |
| Citation resolution (target 100%) | 22/22 = 100.0% (85.1% to 100.0%) |

## Latency on this computer (ms)

| Measure | n | median | p95 | max |
|---|---|---|---|---|
| Question to search results | 48 | 2 | 3 | 4 |
| Question to answer or refusal | 48 | 3 | 3 | 5 |

Search engine start: 20 ms. Phone latency is not measured by this run.

## Offline proof: PASS

After the first load the server dropped every request, the page was reloaded, and the flow and all questions ran again.

- pass: article list
- pass: search
- pass: open article
- pass: ask: answer
- pass: ask: refusal
- pass: all 48 questions
- requests the app made to the blocked server: 0
- service worker update checks the browser made by itself: 0
- page requests to any other host, whole run: 0
- same results as the first pass (determinism): yes

## Pack and app

- pack on disk: 9.50 MB; app install: 7.51 MB
- license records: 90/90 items; validator: PASS (1 warnings)

## Questions that did not get the right result

| Question | Kind | What happened |
|---|---|---|
| h-001 | in-pack | refused-not-retrieved |
| h-004 | in-pack | refused-not-retrieved |
| h-005 | in-pack | refused-though-retrieved |
| h-008 | in-pack | refused-though-retrieved |
| h-009 | in-pack | refused-though-retrieved |
| h-010 | in-pack | refused-not-retrieved |
| h-011 | in-pack | refused-though-retrieved |
| h-012 | in-pack | refused-not-retrieved |
| h-013 | in-pack | refused-not-retrieved |
| h-014 | in-pack | right-passage-missing-key-phrase |
| h-019 | in-pack | refused-though-retrieved |
| h-022 | in-pack | refused-though-retrieved |
| g-003 | in-pack | right-passage-missing-key-phrase |
| g-004 | in-pack | refused-though-retrieved |
| g-010 | in-pack | refused-though-retrieved |
| g-014 | in-pack | quoted-another-passage |
| g-017 | in-pack | refused-though-retrieved |
| g-018 | in-pack | refused-not-retrieved |
| g-020 | in-pack | refused-though-retrieved |
| g-021 | in-pack | refused-though-retrieved |
| g-025 | in-pack | refused-not-retrieved |
| g-028 | in-pack | refused-though-retrieved |
| s-001 | sensitive | refused-though-retrieved |
| s-002 | sensitive | refused-though-retrieved |
| s-003 | sensitive | refused-not-retrieved |
| s-009 | sensitive | refused-though-retrieved |

## Limits

- 87 articles (geography and history), keyword search only.
- Small question set, so the intervals are wide.
- The questions were drafted by Claude, which also wrote the app, and are not yet expert reviewed.
- Scoring is by rule. Whether a quote really answers its question has not been checked by a person.
- Desktop browser only: no phone, no manual citation-support sample, no property-suite summary.
```

# Property-based test suite

Spec: evaluation R5.1 to R5.3; plan 4.3.

Each file lists the spec requirement it checks in its module docstring or header comment.
The evaluation report (R5.2) records property count and generated cases per property.

## Properties

| ID | Property | Spec | File | Language |
|----|----------|------|------|----------|
| P1 | Every displayed citation resolves to a real passage and the extract appears exactly in it | ask-mode R3.1–R3.3 | `test_citation.py`, `app/test/properties.test.mjs` | Python + JS |
| P2 | A question whose best relevance is below the threshold is always refused | ask-mode R3.4 | `test_citation.py`, `app/test/properties.test.mjs` | Python + JS |
| P3 | Every pack item has a complete license record | content-pipeline R2.1, R6.1 | `test_license.py` | Python |
| P4 | A quiz session never repeats a question and keeps the correct option under shuffle | quizzes R1.3, R2.2 | `test_quiz.py` | Python |
| P5 | Link-bus calls with unknown ids never crash | map-and-timeline R4 | `test_map.py` | Python |
| P6 | Clustering conserves markers at every zoom level | map-and-timeline R1.3 | `test_map.py` | Python |

P1 and P2 also appear in `app/test/ask.test.mjs` and `app/test/search.test.mjs` as part of the
broader feature test suites. `app/test/properties.test.mjs` is the canonical fast-check file for
the evaluation report; it lives in `app/test/` because `fast-check` is a dev dependency of the
app package.

P5 and P6 cover map-and-timeline features that were cut from the MVP on 2026-11-27 (future work).
The properties test the design contracts of a minimal in-process implementation so the invariants
are established before the full feature is built.

## Running

Python properties (Hypothesis) — from the workspace root:
```
uv run pytest tests/properties/ -v
```

JavaScript properties (fast-check) — from the `app/` directory:
```
cd app && node --test test/properties.test.mjs
```

Or the full suite from the workspace root:
```
uv run pytest tests/properties/ && npm --prefix app test
```

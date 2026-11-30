# Property-based test suite

Spec: evaluation R5.1 to R5.3; plan 4.3.

Each file lists the spec requirement it checks in its module docstring or header comment.
The evaluation report (R5.2) records property count and generated cases per property.

## Properties

| ID | Property | Spec | File | Runs shipped code? |
|----|----------|------|------|--------------------|
| P1 | Every displayed citation resolves to a real passage and the extract appears exactly in it | ask-mode R3.1–R3.3 | `app/test/properties.test.mjs` | Yes (`app/src/ask.js`) |
| P1 | Same property on a model of the resolver | ask-mode R3.1–R3.3 | `test_citation.py` | No: design model |
| P2 | A question whose best relevance is below the threshold is always refused | ask-mode R3.4 | `app/test/properties.test.mjs` | Yes (`app/src/ask.js`) |
| P2 | Same property on a model of the decision | ask-mode R3.4 | `test_citation.py` | No: design model |
| P3 | Every pack item has a complete license record | content-pipeline R2.1, R6.1 | `test_license.py` | Yes (`pipeline/validate`) |
| P4 | A quiz session never repeats a question and keeps the correct option under shuffle | quizzes R1.3, R2.2 | `test_quiz.py` | No: design model (feature cut) |
| P5 | Link-bus calls with unknown ids never crash | map-and-timeline R4 | `test_map.py` | No: design model (feature cut) |
| P6 | Clustering conserves markers at every zoom level | map-and-timeline R1.3 | `test_map.py` | No: design model (feature cut) |

A **design-model test** checks logic written inside the test file. It states the contract the spec asks for, but says
nothing about the app. Each such file says "Design-model tests" in its docstring, and `docs/test-checklist.md` does not
count it. Map, timeline and quiz screens were cut from the MVP on 2026-11-27.

`app/test/properties.test.mjs` is the fast-check file for the evaluation report; it lives in `app/test/` because
`fast-check` is a dev dependency of the app package. P1 and P2 are also exercised by `app/test/ask.test.mjs`.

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

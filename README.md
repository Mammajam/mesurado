# Mesurado

An offline-first, curated learning companion for students in Liberia and West Africa (WASSCE preparation). A small,
openly licensed content pack is built once, saved on a phone, and works with no network: articles, search, and an "Ask" mode that only answers with a cited passage from the pack (no source, no answer).

Entry for Kiroween 2026, Resurrection track. The plan and the architecture are in [docs/brief.md](docs/brief.md) and
[docs/plan.md](docs/plan.md); the Kiro specs, steering files and hooks are in [.kiro/](.kiro/).

Try it: https://mesurado-beta.vercel.app/ (wait for "Ready to use without internet", then it works offline). A copy with
the phone benchmark page is at https://mammajam.github.io/mesurado/.

## Status

| Part | State |
|---|---|
| Content pipeline (select, fetch, clean, passages, indexes, embeddings, ZIM, attribution, timeline, sample questions, fallback map, validator) | working, 108 tests |
| Quiz bank | candidates generated; the bank stays empty until questions are reviewed by a person |
| Images, pack size and speed on the demo phone | not started |
| App shell (installable, offline cache) and article reader with passage highlight and attribution | working in a desktop browser; not yet tested on the demo phone |
| Keyword search (worker, typeahead, highlighted passages) | working in a desktop browser; meaning-based search not built |
| Ask (quotes with citations, refuses when the pack does not cover a question) | working in a desktop browser; tuned on the dev half, weak on reworded questions |
| Evaluation (question set, harness, results, phone benchmark page) | dev half run on a desktop computer; no phone run or final run yet |
| Map, timeline and quiz screens | cut on 2026-11-27 |

## Build the content pack

Needs [uv](https://docs.astral.sh/uv/) (it installs Python 3.12 and the dependencies).

```bash
uv run --python 3.12 python -m pipeline.build
```

The command prints each stage and a summary, and writes the pack to `pipeline/out/dev/`. It stops at the first failing
stage, and the previous pack is replaced only if the validator passes.

| Option | Effect |
|---|---|
| `--offline` | never use the network; works from the pins and the caches (a full rebuild takes under 10 seconds) |
| `--subjects history` | build one subject into `pipeline/out/dev-history/`; never replaces the full pack |

Caches (`pipeline/cache/`, ignored by git): fetched articles by revision, Natural Earth map data, and embedding vectors.
`pipeline/pins.json` pins every article to a revision, so a rebuild fetches the same text.

Check any pack directory on its own (exit code 1 on any error):

```bash
uv run --python 3.12 python -m pipeline.validate pipeline/out/dev
```

Run the tests (the real embedding model test is skipped unless you add `-m slow`):

```bash
uv run --python 3.12 pytest
```

## Run the app

Needs Node 22 or later and a built pack. The app has no JavaScript dependencies at run time; the tests use one
(see [docs/third-party.md](docs/third-party.md)).

```bash
node app/build.mjs
```

```bash
node app/serve.mjs
```

Open http://localhost:4173. The first visit saves the app (about 68 KB) and the pack (about 7.4 MB); after that it
works with no network. `app/dist/` is a static site: any HTTPS host can serve it. Run the app tests:

```bash
npm ci --prefix app
```

```bash
npm test --prefix app
```

## Publish

The app is a static site. To put it on GitHub Pages, build and check what would be published (nothing is sent):

```bash
node app/publish.mjs
```

Add `--push` to publish: the built files are added as a commit on the `gh-pages` branch, which GitHub Pages serves
(repository Settings, Pages). It refuses to publish code that is not committed and pushed to `main`. Add `--bench` to
include the [phone benchmark page](docs/device-run.md). The pack is built on your computer because it is not in git.

For Vercel (needs the Vercel CLI, signed in), build and deploy the folder as it is:

```bash
node app/build.mjs
```

```bash
vercel deploy app/dist --prod --yes --project mesurado
```

## How Ask decides

Ask uses no generative model. It searches the pack, refuses if the best passage matches too little of the question, and
otherwise quotes sentences word for word. A check in code ([app/src/ask.js](app/src/ask.js), `resolveExtracts`) drops any
quote it cannot find in a licensed article. Keyword matching can still quote a sentence that shares the question's words
but does not answer it, and Ask often refuses questions worded differently from the pack; see
[the tuning record](eval/results/ask-tuning.md). Settings are in
[app/config/](app/config/).

## Evaluation questions

[eval/questions.yaml](eval/questions.yaml) holds 60 in-pack, 25 out-of-pack and 10 sensitive questions, split into dev
and test halves ([eval/splits.json](eval/splits.json)). They were drafted by Claude, which also wrote the search and Ask
code, and a subject expert has not reviewed them yet. Only the dev half has been run, and Ask's settings were tuned on it; at those settings it answers 8 of its 30 in-pack
questions accurately ([tuning record](eval/results/ask-tuning.md)). To check that
every expected quote is still in the built pack:

```bash
uv run --python 3.12 python eval/preflight.py
```

To run the dev half through the app in headless Chrome (needs the built pack, uv and Chrome; set `CHROME_PATH` if
Chrome is not found), with an offline check:

```bash
npm run eval --prefix app
```

Add `-- --sweep` for the threshold table. Reports go to [eval/results/](eval/results/). The test half is reserved for
the final run.

To measure on a phone, build with the benchmark page and follow [docs/device-run.md](docs/device-run.md):

```bash
node app/build.mjs --bench
```

## What is in a pack

`manifest.json` (every item with source URL, revision, license and attribution), `passages.jsonl`, `articles/*.txt`,
`mesurado.zim`, `keyword.idx`, `embeddings.i8`, `timeline.json`, `sample-questions.json`, `fallback-map.svg`,
`attribution.json` and `attribution.md`, and `meta.json` (version and content hash). Rules the validator enforces: every
item has an allowed license and attribution, every passage is an exact slice of its article, every file is listed,
indexes describe exactly the passages, timeline events and quiz answers trace to a passage.

## Licenses

- Code: MIT, see [LICENSE](LICENSE).
- Content: each item carries its own license in the manifest. The pack is distributed under CC BY-SA 4.0 with visible
  attribution, see [CONTENT-LICENSE.md](CONTENT-LICENSE.md). Articles are adapted from Wikipedia (CC BY-SA 4.0);
  map data is from Natural Earth (public domain).
- Embedding model: all-MiniLM-L6-v2 (Apache-2.0).
# mesurado_

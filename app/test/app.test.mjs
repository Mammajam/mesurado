// App tests (plan 3.1, 3.2). The pack tests need a built pack in pipeline/out/dev and are skipped without one.
import assert from "node:assert/strict";
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { build } from "../build.mjs";
import { articleHref, parseRoute, segments, toBlocks } from "../src/article.js";
import { savePack } from "../src/offline.js";
import { openPack, passageRange } from "../src/pack.js";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const PACK = join(ROOT, "pipeline", "out", "dev");
const noPack = existsSync(join(PACK, "meta.json")) ? false : "no built pack";

test("routes round-trip article and passage ids with unusual characters", () => {
  for (const id of ["wp:Liberia", "wp:Charles_Taylor_(Liberian_politician)", "wp:Côte/d%27"]) {
    assert.deepEqual(parseRoute(articleHref(id, `${id}#007`)), { name: "article", articleId: id, passageId: `${id}#007` });
  }
  assert.equal(parseRoute("").name, "home");
  assert.equal(parseRoute("#/about").name, "about");
  assert.equal(parseRoute("#/article/%E0%A4%A").name, "missing");
  assert.equal(parseRoute("#/nothing").name, "missing");
});

test("passage offsets are code points, and a wrong range is rejected", () => {
  const text = "A 𐍈 sign.\n\nHistory\n\nThe end.";
  const passage = { text: "The end.", start: [...text].length - 8, end: [...text].length };
  const range = passageRange(text, passage);
  assert.equal(text.slice(range.start, range.end), "The end.");
  assert.equal(passageRange(text, { ...passage, start: passage.start - 1 }), null);
  assert.equal(passageRange(text, { ...passage, end: 999 }), null);
});

test("headings come from heading paths and highlighting never changes the text", () => {
  const text = "Intro.\n\nHistory\n\nFirst. Second.";
  const blocks = toBlocks(text, [{ heading_path: ["History"] }]);
  assert.deepEqual(blocks.map((b) => b.level), [0, 1, 0]);
  const range = { start: text.indexOf("Second"), end: text.length };
  assert.deepEqual(segments(blocks[2], range), [["First. ", false], ["Second.", true]]);
  assert.deepEqual(segments(blocks[0], range), [["Intro.", false]]);
});

test("a failed download is not marked ready, and a retry fetches only what is missing", async () => {
  const stores = new Map([["mesurado-pack-old", new Map()]]);
  const cacheStorage = {
    open: async (n) => {
      if (!stores.has(n)) stores.set(n, new Map());
      const s = stores.get(n);
      return { match: async (u) => s.get(u), put: async (u, r) => void s.set(u, r) };
    },
    keys: async () => [...stores.keys()],
    delete: async (n) => stores.delete(n),
  };
  const pack = { version: "new", base: "pack/new/", bytes: 3, files: ["a", "b", "c"].map((path) => ({ path, bytes: 1 })) };
  const asked = [];
  const fetcher = (broken) => async (url) => {
    asked.push(url.split("/").pop());
    return { ok: !(broken && url.endsWith("/b")), status: 500 };
  };
  const options = { cacheStorage, base: "http://localhost/" };
  await assert.rejects(savePack(pack, { ...options, fetcher: fetcher(true) }), /Could not download b/);
  assert.ok(!stores.get("mesurado-pack-new").has("http://localhost/pack/new/_complete"));
  assert.ok(stores.has("mesurado-pack-old"), "the old pack stays until the new one is complete");
  asked.length = 0;
  await savePack(pack, { ...options, fetcher: fetcher(false), prune: false });
  assert.ok(stores.has("mesurado-pack-old"), "an update keeps the old pack until the new app version runs");
  assert.deepEqual(asked, ["b"]);
  asked.length = 0;
  await savePack(pack, { ...options, fetcher: fetcher(false) });
  assert.deepEqual(asked, []);
  assert.deepEqual([...stores.keys()], ["mesurado-pack-new"]);
});

test("build output is complete, repeatable, and every passage can be shown", { skip: noPack }, async () => {
  const dir = mkdtempSync(join(tmpdir(), "mesurado-"));
  try {
    const a = build({ pack: PACK, out: join(dir, "a") });
    const b = build({ pack: PACK, out: join(dir, "b") });
    assert.equal(a.shellVersion, b.shellVersion);
    assert.equal(a.pack.version, b.pack.version);
    for (const f of a.shell) assert.ok(existsSync(join(a.out, f)), f);
    const sw = readFileSync(join(a.out, "sw.js"), "utf-8");
    assert.ok(!sw.includes("__SHELL"));

    const listed = new Set(a.pack.files.map((f) => f.path));
    const pack = await openPack(a.pack, async (url) => {
      const path = decodeURIComponent(url.slice(a.pack.base.length));
      assert.ok(listed.has(path), `${path} is read but not saved for offline use`);
      const data = readFileSync(join(a.out, a.pack.base, path), "utf-8");
      return { ok: true, text: async () => data, json: async () => JSON.parse(data) };
    });
    let shown = 0;
    for (const article of pack.articles.values()) {
      const text = await pack.articleText(article.id);
      const blocks = toBlocks(text, pack.passagesOf(article.id));
      for (const passage of pack.passagesOf(article.id)) {
        const range = passageRange(text, passage);
        assert.ok(range, passage.id);
        assert.ok(blocks.some((x) => segments(x, range).some(([, marked]) => marked)), passage.id);
        shown += 1;
      }
    }
    await pack.attribution();
    assert.equal(shown, readFileSync(join(PACK, "passages.jsonl"), "utf-8").trim().split("\n").length);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("the shell loads nothing from another host", () => {
  for (const f of ["index.html", "styles.css", "main.js", "sw.js", "offline.js", "pack.js", "article.js", "manifest.webmanifest"]) {
    assert.doesNotMatch(readFileSync(join(ROOT, "app", "src", f), "utf-8"), /https?:\/\//, f);
  }
});

// Publishing tests (plan 5.2): the built app works offline below a subpath, as on a project site, and publishing adds
// commits to gh-pages without touching the source checkout. Pushes here go to a throwaway repository in a temporary
// folder. The browser test needs a built pack and Chrome.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { findChrome, launchChrome } from "../../eval/harness/chrome.mjs";
import { demoFlow, waitForOfflineReady } from "../../eval/harness/inpage.mjs";
import { startServer } from "../../eval/harness/server.mjs";
import { build } from "../build.mjs";
import { pagesUrl, pushSite } from "../publish.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const unable = !existsSync(join(ROOT, "pipeline", "out", "dev", "meta.json")) ? "no built pack" : !findChrome() ? "no Chrome" : false;

test("the project site address follows the GitHub remote", () => {
  assert.equal(pagesUrl("https://github.com/Someone/mesurado.git"), "https://someone.github.io/mesurado/");
  assert.equal(pagesUrl("git@github.com:Someone/mesurado"), "https://someone.github.io/mesurado/");
  assert.equal(pagesUrl("https://example.com/a/b.git"), null);
});

test("publishing appends to gh-pages, skips an unchanged site and leaves the checkout alone", () => {
  const work = mkdtempSync(join(tmpdir(), "mesurado-publish-test-"));
  try {
    const repo = join(work, "repo"), remote = join(work, "remote.git"), site = join(work, "site");
    const git = (cwd, ...args) => execFileSync("git", args, { cwd, encoding: "utf-8" }).trim();
    git(work, "init", "--quiet", "--bare", remote);
    git(work, "init", "--quiet", repo);
    git(repo, "config", "user.name", "Test");
    git(repo, "config", "user.email", "test@example.test");
    git(repo, "remote", "add", "origin", remote);
    writeFileSync(join(repo, ".gitignore"), "dist/\n");
    mkdirSync(join(site, "dist"), { recursive: true });
    writeFileSync(join(site, "index.html"), "one");
    writeFileSync(join(site, "dist", "kept.log"), "ignored by source rules, still published");
    const publish = () => pushSite(site, { repo, message: "publish" });
    const first = publish();
    assert.deepEqual(git(remote, "ls-tree", "-r", "--name-only", "gh-pages").split("\n"), ["dist/kept.log", "index.html"]);
    assert.equal(publish(), null);
    rmSync(join(site, "dist"), { recursive: true });
    writeFileSync(join(site, "index.html"), "two");
    const second = publish();
    assert.equal(git(remote, "rev-parse", "gh-pages"), second);
    assert.equal(git(remote, "rev-parse", "gh-pages^"), first);
    assert.equal(git(remote, "ls-tree", "-r", "--name-only", "gh-pages"), "index.html");
    assert.equal(git(repo, "status", "--porcelain"), "?? .gitignore");
  } finally {
    rmSync(work, { recursive: true, force: true });
  }
});

test("the app below a subpath is saved and then works with the server blocked", { skip: unable, timeout: 240000 }, async () => {
  const work = mkdtempSync(join(tmpdir(), "mesurado-subpath-test-"));
  let server = null, chrome = null;
  try {
    build({ out: join(work, "mesurado") });
    server = await startServer(work);
    chrome = await launchChrome();
    await chrome.open(`${server.url}mesurado/`);
    await chrome.run(waitForOfflineReady, 60000);
    server.block();
    await chrome.reload();
    const steps = await chrome.run(demoFlow, 60000);
    assert.deepEqual(steps.filter((step) => !step.ok), []);
    assert.deepEqual(server.refused.filter((url) => url !== "/mesurado/sw.js"), []);
  } finally {
    await chrome?.close();
    server?.close();
    rmSync(work, { recursive: true, force: true });
  }
});

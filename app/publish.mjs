// Publish the built app to GitHub Pages (plan 5.2). Without --push nothing leaves this computer.
//   node app/publish.mjs                    build and say what would be published
//   node app/publish.mjs --push             publish: add a commit to the gh-pages branch and push it
//   node app/publish.mjs --bench --push     the same, with the device benchmark page (bench.html)
// The published files are public. They are built here because the content pack is not in git.
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { ROOT, buildState } from "../eval/harness/tools.mjs";
import { build } from "./build.mjs";

const BRANCH = "gh-pages";

function git(repo, args, env = {}) {
  return execFileSync("git", args, { cwd: repo, encoding: "utf-8", env: { ...process.env, ...env }, stdio: ["ignore", "pipe", "pipe"] }).trim();
}

// Add the folder `site` as the next commit of the remote's gh-pages branch and push it. The checked-out files and the
// index of `repo` are not touched, and the push is never forced. Returns the commit, or null if nothing changed.
export function pushSite(site, { repo, remote = "origin", message }) {
  const scratch = mkdtempSync(join(tmpdir(), "mesurado-publish-"));
  try {
    const env = { GIT_INDEX_FILE: join(scratch, "index") };
    const gitDir = resolve(repo, git(repo, ["rev-parse", "--git-dir"]));
    let parent = null;
    if (git(repo, ["ls-remote", "--heads", remote, BRANCH])) {
      git(repo, ["fetch", "--quiet", remote, BRANCH]);
      parent = git(repo, ["rev-parse", "FETCH_HEAD"]);
    }
    // --force: ignore rules meant for the source tree (such as dist/) must not drop any published file.
    git(repo, ["--git-dir", gitDir, "--work-tree", site, "add", "--all", "--force", "."], env);
    const tree = git(repo, ["write-tree"], env);
    if (parent && git(repo, ["rev-parse", `${parent}^{tree}`]) === tree) return null;
    const commit = git(repo, ["commit-tree", tree, ...(parent ? ["-p", parent] : []), "-m", message]);
    git(repo, ["push", "--quiet", remote, `${commit}:refs/heads/${BRANCH}`]);
    return commit;
  } finally {
    rmSync(scratch, { recursive: true, force: true });
  }
}

// The address GitHub Pages gives a project site, or null for a remote that is not on GitHub.
export function pagesUrl(remoteUrl) {
  const m = remoteUrl.match(/github\.com[:/]([^/]+)\/(.+?)(\.git)?\/?$/);
  return m && `https://${m[1].toLowerCase()}.github.io/${m[2]}/`;
}

// What is published must come from code that anyone can read in the public repository.
function checkSource() {
  if (buildState().uncommitted) throw new Error("Commit the changes to the app, pipeline and evaluation first.");
  git(ROOT, ["fetch", "--quiet", "origin", "main"]);
  try {
    git(ROOT, ["merge-base", "--is-ancestor", "HEAD", "origin/main"]);
  } catch {
    throw new Error("Push this commit to origin/main first.");
  }
}

function main(argv) {
  const unknown = argv.filter((a) => a !== "--push" && a !== "--bench");
  if (unknown.length) throw new Error(`Unknown option: ${unknown.join(" ")}`);
  const push = argv.includes("--push"), bench = argv.includes("--bench");
  if (push) checkSource();
  const work = mkdtempSync(join(tmpdir(), "mesurado-site-"));
  try {
    const site = join(work, "site");
    const r = build({ out: site, bench });
    writeFileSync(join(site, ".nojekyll"), ""); // serve every file as it is
    const url = pagesUrl(git(ROOT, ["remote", "get-url", "origin"]));
    console.log(`app ${r.shellVersion}, pack ${r.pack.version}, ${((r.shellBytes + r.pack.bytes) / 1e6).toFixed(2)} MB` +
      `${bench ? ", with bench.html" : ""}`);
    if (!push) {
      console.log(`Nothing was published. With --push this goes to the ${BRANCH} branch, public at ${url}`);
      return;
    }
    const source = git(ROOT, ["rev-parse", "--short", "HEAD"]);
    const commit = pushSite(site, { repo: ROOT, message: `5.2: publish app from ${source}, pack ${r.pack.version}${bench ? ", with bench" : ""}` });
    console.log(commit ? `Pushed ${commit.slice(0, 7)} to ${BRANCH}.` : `${BRANCH} already holds these files.`);
    console.log(`Address (once GitHub Pages is set to the ${BRANCH} branch): ${url}`);
  } finally {
    rmSync(work, { recursive: true, force: true });
  }
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  try {
    main(process.argv.slice(2));
  } catch (error) {
    console.error(error.stderr || error.message);
    process.exitCode = 1;
  }
}

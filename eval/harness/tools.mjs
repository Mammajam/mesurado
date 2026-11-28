// Calls to git and to the Python checks, shared by the harness and the benchmark build.
import { execFileSync } from "node:child_process";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

export const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..");

export function python(args, what) {
  try {
    return execFileSync("uv", ["run", "--offline", "--python", "3.12", "python", ...args], { cwd: ROOT, encoding: "utf-8", maxBuffer: 1 << 26 });
  } catch (error) {
    throw new Error(`${what} failed:\n${error.stdout || ""}${error.stderr || error.message}`);
  }
}

const git = (...args) => execFileSync("git", args, { cwd: ROOT, encoding: "utf-8" }).trim();

// The commit, and whether anything that changes the results differs from it.
export const buildState = () => ({
  commit: git("rev-parse", "HEAD"),
  uncommitted: git("status", "--porcelain", "--", "app", "eval/harness", "eval/bench", "eval/questions.yaml", "pipeline") !== "",
});

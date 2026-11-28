// Adds the device benchmark page to a built app (spec: evaluation R3.3; plan 4.4). Only `app/build.mjs --bench` calls it.
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { buildState, python } from "../harness/tools.mjs";

const BENCH = dirname(fileURLToPath(import.meta.url));
const HARNESS = join(BENCH, "..", "harness");

export function addBench(out, pack) {
  const work = mkdtempSync(join(tmpdir(), "mesurado-bench-"));
  try {
    const exported = join(work, "questions.json");
    python(["eval/preflight.py", "--pack", pack, "--export", exported], "Question preflight");
    const set = JSON.parse(readFileSync(exported, "utf-8"));
    const { content_hash: packHash } = JSON.parse(readFileSync(join(pack, "meta.json"), "utf-8"));
    // The phone gets the questions only. Expected answers stay here, where the export is scored.
    writeFileSync(join(out, "bench-questions.json"), JSON.stringify({
      ...buildState(), packHash, version: set.version,
      questions: set.questions.map(({ id, question, split }) => ({ id, question, split })),
    }));
  } finally {
    rmSync(work, { recursive: true, force: true });
  }
  for (const file of ["bench.html", "bench.js"]) cpSync(join(BENCH, file), join(out, file));
  // Renamed to .js: not every static host serves .mjs as a script.
  cpSync(join(HARNESS, "inpage.mjs"), join(out, "bench-run.js"));
  cpSync(join(HARNESS, "guards.mjs"), join(out, "guards.js"));
}

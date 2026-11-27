// Build the PWA into app/dist (plan 3.1): shell files, icons, one versioned copy of the pack, and the service worker.
//   node app/build.mjs [pack directory]        default: pipeline/out/dev
// The same sources and pack give byte-identical output. No dependencies.
import { createHash } from "node:crypto";
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { iconPng } from "./icon.mjs";

const APP = dirname(fileURLToPath(import.meta.url));
// Files the app reads today, plus the keyword index that search (plan 3.3) reads next. Articles come from the manifest.
const PACK_FILES = ["meta.json", "manifest.json", "passages.jsonl", "attribution.md", "sample-questions.json", "keyword.idx"];

const sha = (data) => createHash("sha256").update(data).digest("hex");

export function build({ pack = join(APP, "..", "pipeline", "out", "dev"), out = join(APP, "dist") } = {}) {
  if (!existsSync(join(pack, "meta.json"))) {
    throw new Error(`No pack at ${pack}. Build it first: uv run --python 3.12 python -m pipeline.build`);
  }
  const meta = JSON.parse(readFileSync(join(pack, "meta.json"), "utf-8"));
  const manifest = JSON.parse(readFileSync(join(pack, "manifest.json"), "utf-8"));
  const files = [...PACK_FILES, ...manifest.items.filter((i) => i.type === "article").map((i) => i.text_file)];

  rmSync(out, { recursive: true, force: true });
  cpSync(join(APP, "src"), out, { recursive: true });
  cpSync(join(APP, "config"), join(out, "config"), { recursive: true });
  mkdirSync(join(out, "icons"), { recursive: true });
  for (const size of [192, 512]) writeFileSync(join(out, "icons", `icon-${size}.png`), iconPng(size));

  // The pack version covers the bytes of every copied file, so a changed pack always gets a new path and cache.
  const entries = files.map((path) => {
    const data = readFileSync(join(pack, path));
    return { path, bytes: data.length, sha256: sha(data) };
  });
  const version = sha(entries.map((e) => `${e.path}:${e.sha256}`).join("\n")).slice(0, 12);
  const base = `pack/${version}/`;
  for (const { path } of entries) {
    mkdirSync(dirname(join(out, base, path)), { recursive: true });
    cpSync(join(pack, path), join(out, base, path));
  }
  const packInfo = {
    version, base, name: meta.name, built: meta.built, license: meta.license,
    bytes: entries.reduce((n, e) => n + e.bytes, 0),
    files: entries.map(({ path, bytes }) => ({ path, bytes })),
  };
  writeFileSync(join(out, "pack.json"), JSON.stringify(packInfo));

  // Everything outside pack/ is the shell. sw.js is excluded: the browser checks it for updates itself.
  const shell = readdirSync(out, { recursive: true, withFileTypes: true })
    .filter((d) => d.isFile())
    .map((d) => join(d.parentPath, d.name).slice(out.length + 1).replaceAll("\\", "/"))
    .filter((p) => p !== "sw.js" && !p.startsWith("pack/"))
    .sort();
  const sw = readFileSync(join(out, "sw.js"), "utf-8");
  const shellVersion = sha(shell.map((p) => `${p}:${sha(readFileSync(join(out, p)))}`).join("\n") + sw).slice(0, 12);
  writeFileSync(
    join(out, "sw.js"),
    sw.replace('"__SHELL_VERSION__"', JSON.stringify(shellVersion)).replace('["__SHELL_FILES__"]', JSON.stringify(["./", ...shell])),
  );
  const shellBytes = shell.reduce((n, p) => n + readFileSync(join(out, p)).length, 0);
  return { out, shell, shellVersion, shellBytes, pack: packInfo };
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  const r = build(process.argv[2] ? { pack: resolve(process.argv[2]) } : {});
  console.log(`shell ${r.shellVersion}: ${r.shell.length} files, ${(r.shellBytes / 1024).toFixed(1)} KB`);
  console.log(`pack  ${r.pack.version}: ${r.pack.files.length} files, ${(r.pack.bytes / 1e6).toFixed(2)} MB`);
  console.log(r.out);
}

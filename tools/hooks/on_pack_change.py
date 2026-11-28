"""Kiro hook script: validate the pack and run the desktop evaluation when the pack or ask.json changed.

Spec: evaluation R6.1. Run by `.kiro/hooks/on-pack-change.json` (and by hand):

    uv run --python 3.12 python tools/hooks/on_pack_change.py [--pack DIR] [--force]

It computes a fingerprint (pack content hash plus a hash of app/config/ask.json when present) and compares it with the
one stored in eval/results/latest.md. If it is unchanged the script exits at once, so it is safe to run after every agent
turn. Otherwise it runs the validator, runs the desktop evaluation (eval/harness/run.mjs on the dev split; it needs Node and
Chrome), and rewrites eval/results/latest.md. Exit code 1 if the validator reports errors or the evaluation fails.
"""

from __future__ import annotations

import argparse
import hashlib
import json
import re
import subprocess
import sys
import time
from datetime import datetime, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
DEFAULT_PACK = ROOT / "pipeline" / "out" / "dev"
ASK_CONFIG = ROOT / "app" / "config" / "ask.json"
LATEST = ROOT / "eval" / "results" / "latest.md"
EVAL_SCRIPT = ROOT / "eval" / "harness" / "run.mjs"
EVAL_TIMEOUT_SECONDS = 300  # evaluation R6.3: the desktop evaluation finishes in under 5 minutes
_MARK = re.compile(r"<!-- fingerprint: ([0-9a-f]{64}) -->")


def fingerprint(pack: Path, ask_config: Path = ASK_CONFIG) -> str | None:
    """Hash of the pack's content hash and ask.json; None if there is no pack to check."""
    meta = pack / "meta.json"
    if not meta.is_file():
        return None
    content_hash = json.loads(meta.read_text(encoding="utf-8")).get("content_hash", "")
    ask = hashlib.sha256(ask_config.read_bytes()).hexdigest() if ask_config.is_file() else "no-ask-config"
    return hashlib.sha256(f"{content_hash}|{ask}".encode()).hexdigest()


def stored_fingerprint(latest: Path = LATEST) -> str | None:
    if not latest.is_file():
        return None
    m = _MARK.search(latest.read_text(encoding="utf-8"))
    return m.group(1) if m else None


def run_evaluation(pack: Path, script: Path = EVAL_SCRIPT, timeout: int = EVAL_TIMEOUT_SECONDS) -> tuple[str, bool]:
    """Run the desktop evaluation if it exists. Returns (markdown section, ok)."""
    if not script.is_file():
        return f"Desktop evaluation: not run ({script.name} was not found).", True
    # The harness runs the dev split only; the hook never touches the test split and writes no dated report files.
    command = ["node", str(script), "--no-write"] if script.suffix == ".mjs" else [sys.executable, str(script)]
    t0 = time.monotonic()
    try:
        proc = subprocess.run([*command, "--pack", str(pack)], capture_output=True, text=True, timeout=timeout, cwd=ROOT)
    except subprocess.TimeoutExpired:
        return f"Desktop evaluation: TIMED OUT after {timeout} s (the budget is {EVAL_TIMEOUT_SECONDS} s).", False
    body = (proc.stdout or "").strip()[-12000:]
    status = "passed" if proc.returncode == 0 else f"FAILED (exit {proc.returncode})"
    err = f"\n\nstderr:\n```\n{proc.stderr.strip()[-1500:]}\n```" if proc.returncode and proc.stderr.strip() else ""
    return f"Desktop evaluation: {status} in {time.monotonic() - t0:.0f} s\n\n```\n{body}\n```{err}", proc.returncode == 0


def build_report(pack: Path, report, eval_section: str, fp: str, now: datetime | None = None) -> str:
    meta = json.loads((pack / "meta.json").read_text(encoding="utf-8"))
    now = now or datetime.now(timezone.utc)
    lines = [
        "# Latest check of the pack",
        "",
        f"<!-- fingerprint: {fp} -->",
        f"Written by `tools/hooks/on_pack_change.py` on {now.strftime('%Y-%m-%d %H:%M UTC')}. Do not edit by hand.",
        "",
        "## Pack",
        f"- name: {meta.get('name')}, version: {meta.get('version')}",
        f"- content hash: `{meta.get('content_hash', '')[:16]}...`",
        f"- articles: {meta.get('articles')}, passages: {meta.get('passages')}, subjects: {', '.join(meta.get('subjects', []))}",
        "",
        f"## Validator: {'PASS' if report.ok else 'FAIL'}",
    ]
    lines += [f"- {k}: {v}" for k, v in sorted(report.counts.items())]
    for issue in report.errors[:20]:
        lines.append(f"- ERROR {issue.code} [{issue.location}]: {issue.message}")
    for issue in report.warnings[:20]:
        lines.append(f"- WARNING {issue.code}: {issue.message}")
    lines += ["", "## Evaluation", eval_section, ""]
    return "\n".join(lines)


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--pack", type=Path, default=DEFAULT_PACK)
    ap.add_argument("--force", action="store_true", help="run even if nothing changed")
    ns = ap.parse_args(argv)
    sys.path.insert(0, str(ROOT))
    from pipeline.validate import validate_path

    fp = fingerprint(ns.pack)
    if fp is None:
        print(f"no pack at {ns.pack}; nothing to check")
        return 0
    if fp == stored_fingerprint() and not ns.force:
        print("pack and ask.json unchanged since the last check; nothing to do")
        return 0
    report = validate_path(str(ns.pack))
    eval_section, eval_ok = run_evaluation(ns.pack) if report.ok else ("Desktop evaluation: skipped because the validator failed.", True)
    LATEST.parent.mkdir(parents=True, exist_ok=True)
    LATEST.write_text(build_report(ns.pack, report, eval_section, fp), encoding="utf-8")
    print(f"validator {'PASS' if report.ok else 'FAIL'}; evaluation {'ok' if eval_ok else 'FAILED'}; wrote {LATEST.relative_to(ROOT)}")
    return 0 if report.ok and eval_ok else 1


if __name__ == "__main__":
    sys.exit(main())

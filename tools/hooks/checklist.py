"""Kiro hook script: regenerate docs/test-checklist.md from the specs (evaluation R6.2).

Run by `.kiro/hooks/on-spec-change.json` (and by hand):

    uv run --python 3.12 python tools/hooks/checklist.py [--check]

For every spec in .kiro/specs/ it lists each numbered acceptance criterion of every requirement (R1.1, R1.2, ...) with the
tasks that cite it (`_R4.1, R4.3_` in tasks.md) and the test files that name it. A test names a requirement in its module
docstring (in JavaScript, the comment lines at the top) with the spec name directly before the ids, for example
`(spec: content-pipeline R6; tasks 6.5)` or `search R3.2 to R3.5`. Ids belong only to that spec. A bare `R5` covers all
criteria of R5. A file whose docstring says "Design-model tests" checks logic defined in the test file, so it is not counted.
`--check` writes nothing and exits 1 if the file on disk is out of date.
"""

from __future__ import annotations

import argparse
import re
import sys
from dataclasses import dataclass, field
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
SPECS = ROOT / ".kiro" / "specs"
TEST_DIRS = [ROOT / "tests", ROOT / "app" / "test"]
OUT = ROOT / "docs" / "test-checklist.md"

_REQ = re.compile(r"^###\s+R(\d+[a-z]?)\.\s+(.*)$")
_CRIT = re.compile(r"^(\d+)\.\s+\S")
_TASK = re.compile(r"^\s*- \[([ x~])\]\s+(\S+)\s")
_TASK_REFS = re.compile(r"_((?:R\d+(?:\.\d+)?(?:,\s*)?)+)_")
_ID = r"R\d+(?:\.\d+)?"
_JOIN = r"(?:\s*(?:,|and|to|-|\u2013)\s*)"
_ID_PARTS = re.compile(r"R(\d+)(?:\.(\d+))?")
_RANGE_JOIN = re.compile(r"\s*(?:to|-|\u2013)\s*")
DESIGN_MODEL_MARK = "design-model tests"


@dataclass
class Criterion:
    id: str  # "R4.1"
    text: str
    tasks: list[str] = field(default_factory=list)
    tests: list[str] = field(default_factory=list)


@dataclass
class Requirement:
    id: str
    title: str
    criteria: list[Criterion] = field(default_factory=list)


def parse_requirements(text: str) -> list[Requirement]:
    reqs: list[Requirement] = []
    for line in text.splitlines():
        m = _REQ.match(line)
        if m:
            reqs.append(Requirement(f"R{m.group(1)}", m.group(2).strip()))
        elif reqs:
            c = _CRIT.match(line)
            if c:
                reqs[-1].criteria.append(Criterion(f"{reqs[-1].id}.{c.group(1)}", line.split(".", 1)[1].strip()))
    return reqs


def parse_task_refs(text: str) -> dict[str, list[str]]:
    """criterion or requirement id -> task numbers citing it."""
    refs: dict[str, list[str]] = {}
    for line in text.splitlines():
        t = _TASK.match(line)
        if not t:
            continue
        for group in _TASK_REFS.findall(line):
            for tok in re.findall(r"R\d+(?:\.\d+)?", group):
                refs.setdefault(tok, []).append(t.group(2).rstrip("."))
    return refs


def doc_refs(docstring: str, spec: str) -> set[str]:
    """Requirement ids a test docstring names for `spec`: only the id list written directly after the spec name.

    Design-model files return nothing: they do not test shipped code.
    """
    if DESIGN_MODEL_MARK in docstring.lower():
        return set()
    text = re.sub(r"(?m)^\s*//", " ", docstring)  # a JavaScript id list may wrap onto the next comment line
    out: set[str] = set()
    for found in re.finditer(rf"(?<![\w-]){re.escape(spec)}\s+({_ID}(?:{_JOIN}{_ID})*)", text):
        out |= _expand(found.group(1))
    return out


def _expand(id_list: str) -> set[str]:
    """`R3.2 to R3.4, R6` -> {R3.2, R3.3, R3.4, R6}; `R9 to R11` -> {R9, R10, R11}."""
    out: set[str] = set()
    previous: tuple[str, str | None, int] | None = None
    for m in _ID_PARTS.finditer(id_list):
        req, crit = m.group(1), m.group(2)
        out.add(m.group(0))
        if previous and _RANGE_JOIN.fullmatch(id_list[previous[2]:m.start()]):
            first_req, first_crit, _ = previous
            if crit and first_crit and req == first_req:
                out |= {f"R{req}.{k}" for k in range(int(first_crit), int(crit) + 1)}
            elif not crit and not first_crit:
                out |= {f"R{k}" for k in range(int(first_req), int(req) + 1)}
        previous = (req, crit, m.end())
    return out


def module_docstring(path: Path) -> str:
    """The Python module docstring, or for a JavaScript test the // comment lines at the top of the file."""
    text = path.read_text(encoding="utf-8", errors="replace")
    if path.suffix == ".mjs":
        return re.match(r"(?://.*\n)*", text).group(0)
    m = re.match(r'\s*(?:#.*\n\s*)*(?:"""(.*?)"""|\'\'\'(.*?)\'\'\')', text, re.S)
    return (m.group(1) or m.group(2) or "") if m else ""


def collect_tests(dirs: list[Path] = TEST_DIRS) -> list[tuple[str, str]]:
    out = []
    for d in dirs:
        for p in sorted([*d.rglob("test_*.py"), *d.rglob("*.test.mjs")]):
            out.append((p.relative_to(ROOT).as_posix(), module_docstring(p)))
    return out


def covers(token: str, criterion_id: str) -> bool:
    """`R5` covers R5.1 and R5.2; `R5.1` covers only itself."""
    return token == criterion_id or ("." not in token and criterion_id.startswith(token + "."))


def build_checklist(specs: Path = SPECS, tests: list[tuple[str, str]] | None = None) -> str:
    tests = collect_tests() if tests is None else tests
    lines = ["# Test checklist", "",
             "Generated by `tools/hooks/checklist.py` from `.kiro/specs/**` and the test files. Do not edit by hand.",
             "A box is ticked when at least one test file names the criterion (or its whole requirement) in its docstring.",
             "Design-model tests, which check logic written inside the test file, are not counted.", ""]
    total = covered = 0
    for spec_dir in sorted(p for p in specs.iterdir() if (p / "requirements.md").is_file()):
        spec = spec_dir.name
        reqs = parse_requirements((spec_dir / "requirements.md").read_text(encoding="utf-8"))
        task_refs = parse_task_refs((spec_dir / "tasks.md").read_text(encoding="utf-8")) if (spec_dir / "tasks.md").is_file() else {}
        lines += [f"## {spec}", ""]
        for req in reqs:
            lines.append(f"### {req.id}. {req.title}")
            for c in req.criteria:
                c.tasks = sorted({t for tok, ts in task_refs.items() if covers(tok, c.id) for t in ts}, key=lambda s: [int(x) if x.isdigit() else x for x in re.split(r"(\d+)", s)])
                c.tests = sorted({name for name, doc in tests if any(covers(tok, c.id) for tok in doc_refs(doc, spec))})
                total += 1
                covered += bool(c.tests)
                box = "x" if c.tests else " "
                short = c.text if len(c.text) <= 110 else c.text[:107] + "..."
                lines.append(f"- [{box}] **{c.id}** {short}")
                lines.append(f"  - tasks: {', '.join(c.tasks) or 'none'}")
                lines.append(f"  - tests: {', '.join(c.tests) or 'none yet'}")
            lines.append("")
    lines.insert(5, f"**{covered} of {total} criteria have a test that names them.**")
    lines.insert(6, "")
    return "\n".join(lines).rstrip() + "\n"


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--check", action="store_true", help="exit 1 if docs/test-checklist.md is out of date; write nothing")
    ns = ap.parse_args(argv)
    text = build_checklist()
    if ns.check:
        current = OUT.read_text(encoding="utf-8") if OUT.is_file() else ""
        if current != text:
            print("docs/test-checklist.md is out of date")
            return 1
        print("docs/test-checklist.md is up to date")
        return 0
    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(text, encoding="utf-8")
    print(f"wrote {OUT.relative_to(ROOT)}: {text.splitlines()[5]}")
    return 0


if __name__ == "__main__":
    sys.exit(main())

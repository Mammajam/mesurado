"""Tests for the Kiro hook scripts and hook files (spec: evaluation R6.1, R6.2; tasks 6.1, 6.2)."""

from __future__ import annotations

import json
import re
from pathlib import Path

import pytest

from tools.hooks import checklist, on_pack_change

ROOT = Path(__file__).resolve().parents[2]
HOOKS = ROOT / ".kiro" / "hooks"
# Trigger strings shown in https://kiro.dev/docs/hooks/ (read 2026-11-28). Not yet observed firing in Kiro (task 6.3).
KNOWN_TRIGGERS = {"PostFileSave", "Stop"}


@pytest.mark.parametrize("name", ["on-pack-change", "on-spec-change"])
def test_hook_files_are_valid(name):
    data = json.loads((HOOKS / f"{name}.json").read_text(encoding="utf-8"))
    assert data["version"] == "v1" and data["hooks"]
    for h in data["hooks"]:
        assert h["trigger"] in KNOWN_TRIGGERS
        assert h["action"]["type"] == "command" and h["action"]["command"].startswith("uv run")
        script = h["action"]["command"].split()[-1]
        assert (ROOT / script).is_file(), f"{script} does not exist"
        if "matcher" in h:
            re.compile(h["matcher"])
        assert 0 < h["timeout"] <= 300


def test_matchers_select_the_right_files():
    pack = json.loads((HOOKS / "on-pack-change.json").read_text())["hooks"][0]["matcher"]
    spec = json.loads((HOOKS / "on-spec-change.json").read_text())["hooks"][0]["matcher"]
    assert re.search(pack, "pipeline/out/dev/manifest.json") and re.search(pack, "app/config/ask.json")
    assert not re.search(pack, "README.md")
    assert re.search(spec, ".kiro/specs/ask-mode/requirements.md") and not re.search(spec, "docs/plan.md")


def fake_pack(tmp_path: Path, content_hash: str = "a" * 64) -> Path:
    (tmp_path / "meta.json").write_text(json.dumps({"content_hash": content_hash}))
    return tmp_path


def test_fingerprint_changes_with_pack_and_ask_config(tmp_path):
    ask = tmp_path / "ask.json"
    (tmp_path / "p").mkdir()
    pack = fake_pack(tmp_path / "p")
    base = on_pack_change.fingerprint(pack, ask)
    ask.write_text("{}")
    with_ask = on_pack_change.fingerprint(pack, ask)
    ask.write_text('{"x":1}')
    assert len({base, with_ask, on_pack_change.fingerprint(pack, ask)}) == 3
    (pack / "meta.json").write_text(json.dumps({"content_hash": "b" * 64}))
    assert on_pack_change.fingerprint(pack, ask) != with_ask


def test_no_pack_means_nothing_to_check(tmp_path):
    assert on_pack_change.fingerprint(tmp_path) is None


def test_stored_fingerprint_roundtrip(tmp_path):
    latest = tmp_path / "latest.md"
    assert on_pack_change.stored_fingerprint(latest) is None
    latest.write_text(f"x\n<!-- fingerprint: {'c' * 64} -->\n")
    assert on_pack_change.stored_fingerprint(latest) == "c" * 64


def test_evaluation_missing_is_reported_not_failed(tmp_path):
    text, ok = on_pack_change.run_evaluation(tmp_path, script=tmp_path / "nope.py")
    assert ok and "not run" in text


def test_evaluation_failure_and_timeout(tmp_path):
    bad = tmp_path / "bad.py"
    bad.write_text("import sys; print('boom'); sys.exit(3)")
    text, ok = on_pack_change.run_evaluation(tmp_path, script=bad)
    assert not ok and "FAILED (exit 3)" in text and "boom" in text
    slow = tmp_path / "slow.py"
    slow.write_text("import time; time.sleep(5)")
    text, ok = on_pack_change.run_evaluation(tmp_path, script=slow, timeout=1)
    assert not ok and "TIMED OUT" in text


def test_checklist_parsing():
    reqs = checklist.parse_requirements("### R1. Asking\n1. WHEN a\n2. THE b\n### R2. More\n1. THE c\n")
    assert [(r.id, [c.id for c in r.criteria]) for r in reqs] == [("R1", ["R1.1", "R1.2"]), ("R2", ["R2.1"])]
    refs = checklist.parse_task_refs("- [ ] 1.1 Do it. _R1.1, R2_\n- [x] 2 Other _R1.2_\n")
    assert refs == {"R1.1": ["1.1"], "R2": ["1.1"], "R1.2": ["2"]}


def test_doc_refs_and_covers():
    doc = "(spec: content-pipeline R3.2 to R3.4, R6; tasks 4.1)"
    assert checklist.doc_refs(doc, "content-pipeline") == {"R3.2", "R3.3", "R3.4", "R6"}
    assert checklist.doc_refs(doc, "ask-mode") == set()
    assert checklist.covers("R6", "R6.2") and not checklist.covers("R6.1", "R6.2") and checklist.covers("R6.2", "R6.2")
    assert not checklist.covers("R6", "R60.1")


def test_ids_belong_only_to_the_spec_named_before_them():
    doc = "P1 ask-mode R3.1, R3.2 (not the trimmed search excerpt).\nP3 content-pipeline R6.1; evaluation report, see R9"
    assert checklist.doc_refs(doc, "ask-mode") == {"R3.1", "R3.2"}
    assert checklist.doc_refs(doc, "content-pipeline") == {"R6.1"}
    assert checklist.doc_refs(doc, "search") == set()
    assert checklist.doc_refs(doc, "evaluation") == set()


def test_id_lists_expand_ranges_and_wrap_over_comment_lines():
    assert checklist.doc_refs("spec: content-pipeline R6, R9 to R11", "content-pipeline") == {"R6", "R9", "R10", "R11"}
    assert checklist.doc_refs("ask-mode R3.1\u2013R3.3", "ask-mode") == {"R3.1", "R3.2", "R3.3"}
    wrapped = "// tests (spec: evaluation R2.9, R3.3,\n// R4.1; plan 4.2)\n"
    assert checklist.doc_refs(wrapped, "evaluation") == {"R2.9", "R3.3", "R4.1"}


def test_design_model_tests_are_not_counted():
    doc = "Title.\n\nDesign-model tests: logic is defined here.\n\nP5 map-and-timeline R4\n"
    assert checklist.doc_refs(doc, "map-and-timeline") == set()


def test_real_design_model_files_are_marked():
    docs = dict(checklist.collect_tests())
    for name in ("test_citation", "test_quiz", "test_map"):
        assert checklist.DESIGN_MODEL_MARK in docs[f"tests/properties/{name}.py"].lower()
    assert checklist.DESIGN_MODEL_MARK not in docs["tests/properties/test_license.py"].lower()


def test_checklist_marks_covered_criteria(tmp_path):
    spec = tmp_path / "demo"
    spec.mkdir()
    (spec / "requirements.md").write_text("### R1. Thing\n1. THE a\n2. THE b\n")
    (spec / "tasks.md").write_text("- [ ] 1.1 Build _R1.1_\n")
    out = checklist.build_checklist(tmp_path, tests=[("tests/test_a.py", "(spec: demo R1.1)")])
    assert "[x] **R1.1**" in out and "[ ] **R1.2**" in out and "1 of 2 criteria" in out
    assert "tasks: 1.1" in out and "tests: tests/test_a.py" in out


def test_checklist_on_disk_is_current():
    """The committed docs/test-checklist.md matches the specs (the hook keeps it so)."""
    assert checklist.main(["--check"]) == 0

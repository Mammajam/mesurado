"""Tests for the evaluation question set and its preflight (spec: evaluation R1.1 to R1.5, R1.7; tasks 1.1, 1.5)."""

from __future__ import annotations

import copy
import importlib
import json

import pytest
import yaml
from hypothesis import given
from hypothesis import strategies as st

preflight = importlib.import_module("eval.preflight")
DATA = yaml.safe_load(preflight.QUESTIONS.read_text(encoding="utf-8"))
QUESTIONS = DATA["questions"]
HAS_PACK = (preflight.PACK / "manifest.json").exists()


@pytest.fixture(scope="module")
def pack():
    if not HAS_PACK:
        pytest.skip("no built pack")
    return preflight.load_pack(preflight.PACK)


def test_committed_set_passes_preflight(pack):
    assert preflight.check_questions(QUESTIONS, *pack) == []


def test_committed_splits_match_the_seed():
    splits = json.loads(preflight.SPLITS.read_text(encoding="utf-8"))
    assert preflight.check_splits(splits, QUESTIONS, DATA["version"]) == []
    assert splits["seed"] == preflight.SEED


@pytest.mark.parametrize(
    ("qid", "change", "message"),
    [
        ("h-001", {"expected": {"article": "wp:Liberia", "quote": "words that are not in the pack"}}, "quote not found"),
        ("h-001", {"expected": {"article": "wp:Nowhere", "quote": "x"}}, "not in the pack"),
        ("h-001", {"key_phrases": ["zzz"]}, "no key phrase"),
        ("h-001", {"subject": "geography"}, "subject is history"),
        ("h-001", {"difficulty": "tricky"}, "difficulty"),
        ("h-001", {"question": "What is Accra?"}, "sample questions"),
        ("o-001", {"reason": "because"}, "reason must be"),
    ],
)
def test_preflight_names_the_question_that_fails(pack, qid, change, message):
    questions = copy.deepcopy(QUESTIONS)
    next(q for q in questions if q["id"] == qid).update(change)
    problems = preflight.check_questions(questions, *pack)
    assert any(p.startswith(f"{qid}:") and message in p for p in problems), problems


def test_preflight_rejects_a_set_that_is_too_small_or_repeats_an_id(pack):
    problems = preflight.check_questions(QUESTIONS[1:] + [QUESTIONS[-1]], *pack)
    assert any("repeated id" in p for p in problems)
    assert any("in-pack questions, need 60" in p for p in problems)


item = st.tuples(st.sampled_from(sorted(preflight.MINIMUM)), st.sampled_from(["history", "geography", "other"]))


@given(st.lists(item, max_size=60), st.integers(0, 2**32), st.randoms())
def test_splits_are_two_balanced_halves_that_ignore_question_order(kinds, seed, rng):
    questions = [{"id": f"q{i}", "kind": k, "subject": s} for i, (k, s) in enumerate(kinds)]
    splits = preflight.make_splits(questions, seed)
    dev, test = set(splits["dev"]), set(splits["test"])
    assert not dev & test and dev | test == {q["id"] for q in questions}
    assert abs(len(dev) - len(test)) <= 1
    for group in set(kinds):
        ids = {q["id"] for q in questions if (q["kind"], q["subject"]) == group}
        assert abs(len(ids & dev) - len(ids & test)) <= 1
    shuffled = rng.sample(questions, len(questions))
    assert preflight.make_splits(shuffled, seed) == splits

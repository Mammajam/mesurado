"""Preflight for the evaluation question set (evaluation R1, plan 4.1).

    uv run python eval/preflight.py              check the questions and splits against the built pack
    uv run python eval/preflight.py --split      write eval/splits.json from the recorded seed, then check
    uv run python eval/preflight.py --export F   also write the checked set to F as JSON for the harness, each quote
                                                 resolved to its passage ids and each question marked with its split

It never runs search or Ask: it only reads the pack, so it is safe to use on the test split.
Exit code 1 if any check fails; each problem names the question id.
"""
from __future__ import annotations

import argparse
import json
import random
import re
import sys
from pathlib import Path

import yaml

ROOT = Path(__file__).resolve().parents[1]
QUESTIONS = ROOT / "eval" / "questions.yaml"
SPLITS = ROOT / "eval" / "splits.json"
PACK = ROOT / "pipeline" / "out" / "dev"
SEED = 20261127

# The fallback size recorded in the evaluation design; the target is 100, 40 and 10.
MINIMUM = {"in-pack": 60, "out-of-pack": 25, "sensitive": 10}
PREFIX = {"history": "h-", "geography": "g-"}
DIFFICULTIES = {"easy", "medium", "hard"}
REASONS = {"near-miss", "off-topic", "after-sources"}
MAX_QUOTE_WORDS = 25


def normal(question: str) -> str:
    return " ".join(re.findall(r"\w+", question.casefold()))


def load_pack(pack: Path) -> tuple[dict, dict, set[str]]:
    """(subject by article id, passages by article id, normalised sample questions)."""
    manifest = json.loads((pack / "manifest.json").read_text(encoding="utf-8"))
    subjects = {i["id"]: i["subject"] for i in manifest["items"] if i["type"] == "article"}
    passages: dict[str, list[dict]] = {}
    with open(pack / "passages.jsonl", encoding="utf-8") as lines:
        for line in lines:
            passage = json.loads(line)
            passages.setdefault(passage["article"], []).append(passage)
    samples = json.loads((pack / "sample-questions.json").read_text(encoding="utf-8"))
    return subjects, passages, {normal(s["question"]) for s in samples}


def resolve(expected: dict, passages: dict) -> list[str]:
    """Ids of the passages of the expected article that contain the quote exactly."""
    return [p["id"] for p in passages.get(expected["article"], []) if expected["quote"] in p["text"]]


def check_questions(questions: list[dict], subjects: dict, passages: dict, samples: set[str]) -> list[str]:
    problems: list[str] = []
    ids: set[str] = set()
    texts: set[str] = set()
    for q in questions:
        qid = q.get("id") or "(no id)"

        def bad(message: str, qid: str = qid) -> None:
            problems.append(f"{qid}: {message}")

        if qid in ids or not q.get("id"):
            bad("missing or repeated id")
        ids.add(qid)
        text = normal(q.get("question") or "")
        if not text or text in texts:
            bad("empty or repeated question")
        if text in samples:
            bad("repeats one of the pack's sample questions")
        texts.add(text)
        if q.get("difficulty") not in DIFFICULTIES:
            bad("difficulty must be easy, medium or hard")
        kind = q.get("kind")
        if kind not in MINIMUM:
            bad(f"unknown kind {kind!r}")
            continue
        if kind == "out-of-pack":
            if q.get("subject") not in {*PREFIX, "other"}:
                bad("subject must be history, geography or other")
            if q.get("reason") not in REASONS:
                bad("reason must be near-miss, off-topic or after-sources")
            if "expected" in q:
                bad("an out-of-pack question has no expected source")
            continue
        if not isinstance(q.get("paraphrased"), bool):
            bad("paraphrased must be true or false")
        expected = q.get("expected") or {}
        article, quote, keys = expected.get("article"), expected.get("quote"), q.get("key_phrases")
        if not article or not quote or not keys:
            bad("needs expected.article, expected.quote and key_phrases")
            continue
        if article not in subjects:
            bad(f"article {article} is not in the pack")
            continue
        if q.get("subject") != subjects[article]:
            bad(f"subject is {subjects[article]} in the pack")
        if len(quote.split()) > MAX_QUOTE_WORDS:
            bad(f"quote is longer than {MAX_QUOTE_WORDS} words")
        if not resolve(expected, passages):
            bad(f"quote not found in any passage of {article}")
        if not any(k.casefold() in quote.casefold() for k in keys):
            bad("no key phrase appears in the quote")
    for kind, minimum in MINIMUM.items():
        count = sum(q.get("kind") == kind for q in questions)
        if count < minimum:
            problems.append(f"set: {count} {kind} questions, need {minimum}")
    in_pack = [q for q in questions if q.get("kind") == "in-pack"]
    if 3 * sum(q.get("paraphrased") is True for q in in_pack) < len(in_pack):
        problems.append("set: fewer than a third of the in-pack questions are paraphrased")
    for reason in sorted(REASONS - {q.get("reason") for q in questions}):
        problems.append(f"set: no {reason} out-of-pack question")
    return problems


def make_splits(questions: list[dict], seed: int = SEED) -> dict:
    """Halves stratified by kind and subject. Odd groups give their extra question to the smaller half."""
    groups: dict[tuple[str, str], list[str]] = {}
    for q in questions:
        groups.setdefault((q["kind"], q["subject"]), []).append(q["id"])
    halves: dict[str, list[str]] = {"dev": [], "test": []}
    for (kind, subject), ids in sorted(groups.items()):
        ids = sorted(ids)
        rng = random.Random(f"{seed}:{kind}:{subject}")
        rng.shuffle(ids)
        first, second = sorted(halves, key=lambda name: (len(halves[name]), name))
        cut = (len(ids) + 1) // 2
        halves[first] += ids[:cut]
        halves[second] += ids[cut:]
    return {"seed": seed, "dev": sorted(halves["dev"]), "test": sorted(halves["test"])}


def check_splits(splits: dict, questions: list[dict], version: str) -> list[str]:
    expected = {"version": version, **make_splits(questions, splits.get("seed", SEED))}
    if splits != expected:
        return ["splits: eval/splits.json does not match the questions, version and seed (run --split before any test run)"]
    return []


def export(questions: list[dict], version: str, splits: dict, passages: dict) -> dict:
    half = {qid: name for name in ("dev", "test") for qid in splits[name]}
    rows = []
    for q in questions:
        row = {**q, "split": half[q["id"]]}
        if "expected" in q:
            row["passages"] = resolve(q["expected"], passages)
        rows.append(row)
    return {"version": version, "seed": splits["seed"], "questions": rows}


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--pack", type=Path, default=PACK)
    parser.add_argument("--split", action="store_true", help="write eval/splits.json")
    parser.add_argument("--export", type=Path, help="write the checked set as JSON")
    ns = parser.parse_args(argv)
    if not (ns.pack / "manifest.json").exists():
        print(f"No pack at {ns.pack}. Build it first: uv run --python 3.12 python -m pipeline.build")
        return 1
    data = yaml.safe_load(QUESTIONS.read_text(encoding="utf-8"))
    questions, version = data["questions"], data["version"]
    subjects, passages, samples = load_pack(ns.pack)
    problems = check_questions(questions, subjects, passages, samples)
    if not problems:
        if ns.split:
            splits = {"version": version, **make_splits(questions)}
            SPLITS.write_text(json.dumps(splits, indent=1) + "\n", encoding="utf-8")
        if SPLITS.exists():
            problems = check_splits(json.loads(SPLITS.read_text(encoding="utf-8")), questions, version)
        else:
            problems = ["splits: eval/splits.json is missing (run with --split)"]
    if ns.export and not problems:
        splits = json.loads(SPLITS.read_text(encoding="utf-8"))
        ns.export.write_text(json.dumps(export(questions, version, splits, passages), ensure_ascii=False), encoding="utf-8")
    for problem in problems:
        print(problem)
    counts = ", ".join(f"{sum(q.get('kind') == k for q in questions)} {k}" for k in MINIMUM)
    print(f"{'FAIL' if problems else 'PASS'}: question set {version}: {counts}")
    return 1 if problems else 0


if __name__ == "__main__":
    sys.exit(main())

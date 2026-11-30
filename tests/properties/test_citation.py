"""Property-based tests for citation resolution and refusal.

Design-model tests: the logic under test is defined in this file, not imported from the app. They are not counted as
coverage of the app. The shipped Ask code is tested by app/test/properties.test.mjs and app/test/ask.test.mjs.

Spec traces
-----------
P1  citation-resolution  ask-mode R3.1, R3.2, R3.3
    Every displayed extract resolves: its passage id exists in the pack's passage store and the extract
    text is found, character for character, inside that passage's full text.

P2  refusal-below-threshold  ask-mode R3.4
    When the best hit's relevance is below the configured threshold the result is always a Refusal,
    never an AnswerCard.

These properties are tested on the Python-side passage store (the pack model) and the citation-resolver
contract, which mirrors the JavaScript implementation in app/src/ask.js.  The equivalent fast-check
tests live in app/test/ask.test.mjs (properties "every displayed quote resolves" and "below threshold
always refuses").

Plan task: 4.3 (property-based tests).
"""

from __future__ import annotations

from hypothesis import given, settings
from hypothesis import strategies as st

# ---------------------------------------------------------------------------
# Minimal in-process passage store (mirrors pack.js openPack for the
# citation-resolver contract, without network or file I/O).
# ---------------------------------------------------------------------------

ALPHABET = "abcdefghijklmnopqrstuvwxyz AEIOU\n"


def _build_store(texts: list[str]) -> dict[str, str]:
    """Return {passage_id: full_text} for a generated list of article texts."""
    store = {}
    chunk = 40
    for art_i, text in enumerate(texts):
        for k, start in enumerate(range(0, len(text), chunk)):
            pid = f"wp:A{art_i}#{k:03d}"
            store[pid] = text[start : start + chunk]
    return store


def _resolve_extract(extract: dict, store: dict[str, str]) -> bool:
    """Return True iff the extract resolves: passage exists and text is a substring of its full text.

    Implements ask-mode R3.1: "passage id exists in the pack's passage store and the extract text is
    found, character for character including whitespace, inside that passage's full text".
    """
    passage_text = store.get(extract["passage_id"])
    if passage_text is None:
        return False
    return extract["text"] in passage_text


# ---------------------------------------------------------------------------
# Strategies
# ---------------------------------------------------------------------------

article_text = st.text(
    alphabet=ALPHABET, min_size=80, max_size=400
).filter(lambda t: t.strip())

texts_st = st.lists(article_text, min_size=1, max_size=4)


def _valid_extract_st(store: dict[str, str]):
    """An extract whose text is a real substring of a real passage."""
    pids = list(store.keys())
    return st.sampled_from(pids).flatmap(
        lambda pid: st.integers(0, max(0, len(store[pid]) - 1)).flatmap(
            lambda start: st.integers(start + 1, len(store[pid])).map(
                lambda end: {"passage_id": pid, "text": store[pid][start:end]}
            )
        )
    )


# ---------------------------------------------------------------------------
# P1 — citation resolution
# ---------------------------------------------------------------------------


@settings(max_examples=200, deadline=None)
@given(texts_st)
def test_valid_extract_always_resolves(texts: list[str]) -> None:
    """P1 citation-resolution (ask-mode R3.1-R3.3):
    An extract whose text is taken verbatim from the passage it cites always resolves."""
    store = _build_store(texts)
    for pid, full in store.items():
        # Pick every possible non-empty substring (a few representative ones suffice).
        for start in range(0, len(full), max(1, len(full) // 4)):
            for end in range(start + 1, min(start + 20, len(full) + 1)):
                extract = {"passage_id": pid, "text": full[start:end]}
                assert _resolve_extract(extract, store), (
                    f"P1 FAIL: extract from {pid!r} did not resolve\n"
                    f"  text={extract['text']!r}\n"
                    f"  full={full!r}"
                )


@settings(max_examples=200, deadline=None)
@given(texts_st, st.data())
def test_altered_extract_does_not_resolve(texts: list[str], data: st.DataObject) -> None:
    """P1 citation-resolution (ask-mode R3.1-R3.3):
    An extract whose text has been changed by one character must not resolve."""
    store = _build_store(texts)
    pids = list(store.keys())
    pid = data.draw(st.sampled_from(pids))
    full = store[pid]
    if len(full) < 2:
        return
    start = data.draw(st.integers(0, len(full) - 2))
    end = data.draw(st.integers(start + 1, len(full)))
    original = full[start:end]
    altered = original + "\x01"  # character guaranteed to be outside ALPHABET
    extract = {"passage_id": pid, "text": altered}
    assert not _resolve_extract(extract, store), (
        f"P1 FAIL: altered extract should not resolve\n"
        f"  pid={pid!r}, text={altered!r}"
    )


@settings(max_examples=100, deadline=None)
@given(texts_st, st.text(alphabet=ALPHABET, min_size=1, max_size=20))
def test_unknown_passage_never_resolves(texts: list[str], text: str) -> None:
    """P1 citation-resolution (ask-mode R3.1-R3.3):
    An extract whose passage id does not exist in the store never resolves."""
    store = _build_store(texts)
    extract = {"passage_id": "wp:Missing#999", "text": text}
    assert not _resolve_extract(extract, store), "P1 FAIL: unknown passage resolved"


# ---------------------------------------------------------------------------
# P2 — refusal below threshold
# ---------------------------------------------------------------------------

THRESHOLD = 0.55  # matches app/config/ask.json keyword threshold


def _decide_refusal(hits: list[dict]) -> bool:
    """Return True (Refusal) when the best relevance is below the threshold.

    Implements ask-mode R3.4: "IF the best hit's relevance is below the threshold, THEN THE app
    SHALL show the refusal".
    """
    if not hits:
        return True
    return max(h["relevance"] for h in hits) < THRESHOLD


@settings(max_examples=300, deadline=None)
@given(
    st.lists(
        st.floats(min_value=0.0, max_value=THRESHOLD - 1e-9, allow_nan=False),
        min_size=0,
        max_size=10,
    )
)
def test_below_threshold_always_refuses(relevances: list[float]) -> None:
    """P2 refusal-below-threshold (ask-mode R3.4):
    When every hit's relevance is strictly below the threshold the result is always a Refusal."""
    hits = [{"relevance": r} for r in relevances]
    assert _decide_refusal(hits), (
        f"P2 FAIL: expected Refusal for relevances {relevances}, threshold {THRESHOLD}"
    )


@settings(max_examples=100, deadline=None)
@given(
    st.floats(min_value=THRESHOLD, max_value=1.0, allow_nan=False),
    st.lists(
        st.floats(min_value=0.0, max_value=1.0, allow_nan=False),
        min_size=0,
        max_size=5,
    ),
)
def test_at_or_above_threshold_is_not_refused_by_relevance(best: float, rest: list[float]) -> None:
    """P2 refusal-below-threshold (ask-mode R3.4, contrapositive):
    When the best hit is at or above the threshold the relevance gate does not force a Refusal."""
    hits = [{"relevance": r} for r in [best] + rest]
    assert not _decide_refusal(hits), (
        f"P2 FAIL: best={best} >= {THRESHOLD} should not be refused by relevance alone"
    )

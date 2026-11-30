"""Property-based tests for quiz session correctness.

Design-model tests: the logic under test is defined in this file. Quiz screens were cut from the MVP on 2026-11-27, so
there is no app code to test and these are not counted as coverage of the app.

Spec traces
-----------
P4  quiz-session-no-repeats  quizzes R1.3
    A quiz session never shows the same question twice.

P4  quiz-session-shuffle-keeps-correct  quizzes R2.2
    When options are shuffled per session, exactly one correct option is present in the shuffled
    list and it is the option at the ``answer`` index recorded after shuffling.

The two sub-properties together guarantee that the quiz bank's ``answer`` index (0-based position
of the correct text in ``options``) remains valid after the shuffle applied by the session, and that
no question is wasted by repetition.

The session logic is a pure function so the properties run without a browser.

Plan task: 4.3 (property-based tests).
"""

from __future__ import annotations

import hashlib
from typing import NamedTuple

from hypothesis import given, settings
from hypothesis import strategies as st

# ---------------------------------------------------------------------------
# Minimal session implementation (quizzes R1.3, R2.2, R7.3).
#
# The session is a pure function so the property tests run without a browser.
# The shipped JavaScript implementation (plan task 3.7) must satisfy the same
# contracts; these tests describe the requirements, not a specific code path.
# ---------------------------------------------------------------------------


class Question(NamedTuple):
    id: str
    options: list[str]   # four distinct strings
    answer: int          # 0-based index of the correct option in `options`


def _shuffle_seed(session_seed: int, question_id: str) -> int:
    """Deterministic per-question shuffle seed (quizzes R2.2, R7.3)."""
    h = hashlib.sha256(f"{session_seed}|{question_id}".encode()).digest()
    return int.from_bytes(h[:8], "big")


def _shuffle_options(question: Question, session_seed: int) -> Question:
    """Return the question with options shuffled by a deterministic per-session-and-question seed.

    The correct answer moves to whichever position the shuffle places it; the returned Question
    has an updated ``answer`` index pointing at the same option text (quizzes R2.2).
    """
    correct_text = question.options[question.answer]
    rng_seed = _shuffle_seed(session_seed, question.id)

    # Fisher-Yates using the seed.
    opts = list(question.options)
    n = len(opts)
    for i in range(n - 1, 0, -1):
        rng_seed, j = divmod(rng_seed * 6364136223846793005 + 1442695040888963407, 2**64)
        j = j % (i + 1)
        opts[i], opts[j] = opts[j], opts[i]

    new_answer = opts.index(correct_text)
    return Question(id=question.id, options=opts, answer=new_answer)


def build_session(bank: list[Question], length: int, session_seed: int) -> list[Question]:
    """Pick `length` questions without repeats, shuffle each one's options (quizzes R1.3, R2.2).

    Returns the questions in session order, each with shuffled options and an updated answer index.
    """
    # Deterministic selection without repeats: sort by hash of (seed, id), take first `length`.
    scored = sorted(
        bank,
        key=lambda q: hashlib.sha256(f"{session_seed}|{q.id}".encode()).digest(),
    )
    selected = scored[: min(length, len(bank))]
    return [_shuffle_options(q, session_seed) for q in selected]


# ---------------------------------------------------------------------------
# Strategies
# ---------------------------------------------------------------------------

OPTION_TEXT = st.text(
    alphabet="abcdefghijklmnopqrstuvwxyz AEIOU0123456789",
    min_size=3,
    max_size=30,
)

four_distinct_options = st.lists(OPTION_TEXT, min_size=4, max_size=4).filter(
    lambda opts: len(set(opts)) == 4
)

question_st = four_distinct_options.flatmap(
    lambda opts: st.integers(0, 3).map(
        lambda ans: Question(
            id=f"q-{abs(hash(str(opts)))%10**9:09d}",
            options=opts,
            answer=ans,
        )
    )
)

bank_st = st.lists(question_st, min_size=1, max_size=30).filter(
    lambda bank: len({q.id for q in bank}) == len(bank)  # unique ids
)


# ---------------------------------------------------------------------------
# P4 — quiz session correctness
# ---------------------------------------------------------------------------


@settings(max_examples=200, deadline=None)
@given(bank_st, st.integers(1, 20), st.integers())
def test_session_has_no_repeated_questions(
    bank: list[Question], length: int, seed: int
) -> None:
    """P4 quiz-session-no-repeats (quizzes R1.3):
    A quiz session never shows the same question twice, regardless of bank size or requested length.
    """
    session = build_session(bank, length, seed)
    ids = [q.id for q in session]
    assert len(ids) == len(set(ids)), (
        f"P4 FAIL: repeated question id in session: {ids}"
    )
    assert len(session) <= length, (
        f"P4 FAIL: session length {len(session)} exceeds requested {length}"
    )
    assert len(session) <= len(bank), (
        f"P4 FAIL: session length {len(session)} exceeds bank size {len(bank)}"
    )


@settings(max_examples=200, deadline=None)
@given(bank_st, st.integers(1, 20), st.integers())
def test_shuffle_keeps_exactly_one_correct_option(
    bank: list[Question], length: int, seed: int
) -> None:
    """P4 quiz-session-shuffle-keeps-correct (quizzes R2.2):
    After shuffling, the options list still has exactly four entries, the correct text appears
    exactly once, and the ``answer`` index points at it.
    """
    session = build_session(bank, length, seed)
    for q_in in bank:
        correct_text = q_in.options[q_in.answer]
        # Find the shuffled version (if it was selected).
        shuffled = next((q for q in session if q.id == q_in.id), None)
        if shuffled is None:
            continue
        assert len(shuffled.options) == 4, (
            f"P4 FAIL: shuffled question {q_in.id!r} has {len(shuffled.options)} options, expected 4"
        )
        assert shuffled.options.count(correct_text) == 1, (
            f"P4 FAIL: correct text {correct_text!r} appears "
            f"{shuffled.options.count(correct_text)} times in {shuffled.options}"
        )
        assert shuffled.options[shuffled.answer] == correct_text, (
            f"P4 FAIL: answer index {shuffled.answer} points at "
            f"{shuffled.options[shuffled.answer]!r}, expected {correct_text!r}"
        )


@settings(max_examples=100, deadline=None)
@given(bank_st, st.integers())
def test_session_is_deterministic(bank: list[Question], seed: int) -> None:
    """P4 quiz-session-no-repeats (quizzes R7.3):
    The same bank and seed always produce the same session (determinism is a requirement of R7.3).
    """
    s1 = build_session(bank, len(bank), seed)
    s2 = build_session(bank, len(bank), seed)
    assert s1 == s2, f"P4 FAIL: same seed produced different sessions"

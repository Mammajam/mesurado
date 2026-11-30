"""Property-based tests for license record completeness.

Spec traces
-----------
P3  license-record-completeness  content-pipeline R2.1, R6.1; license-record steering rule
    Every content item in the pack has a complete license record: id, title, source_url, revision,
    license (an allowed SPDX id), author_or_attribution, retrieved_at and modifications are all
    present and non-empty.  An item with any missing or disallowed field must cause the validator
    to fail.

The properties here use the same validator used by the build and the pack-validator MCP server
(content-pipeline R6.6: "the same validator code shall be callable by the build, by tests and by
the pack-validator MCP server"), so the numbers in the evaluation report describe the shipped
validator, not a re-implementation.

Plan task: 4.3 (property-based tests).
"""

from __future__ import annotations

import copy

from hypothesis import given, settings
from hypothesis import strategies as st

from pipeline.validate import DEFAULT_ALLOWED_LICENSES, validate
from tests.pipeline.packfactory import build, make_item

# ---------------------------------------------------------------------------
# Strategies
# ---------------------------------------------------------------------------

REQUIRED_ITEM_FIELDS = [
    "id",
    "title",
    "source_url",
    "revision",
    "license",
    "attribution",
    "retrieved_at",
    "modifications",
]

ARTICLE = st.text(
    alphabet="abcdfghijklmnopqrstuvwxyz ",
    min_size=60,
    max_size=400,
).map(lambda s: s.strip() + " end").filter(lambda s: "encarta" not in s.lower())

TEXTS = st.lists(ARTICLE, min_size=1, max_size=4)


# ---------------------------------------------------------------------------
# P3 — license record completeness
# ---------------------------------------------------------------------------


@settings(max_examples=200, deadline=None)
@given(TEXTS)
def test_complete_license_record_passes(texts: list[str]) -> None:
    """P3 license-record-completeness (content-pipeline R2.1, R6.1):
    A pack in which every item has all required fields and an allowed license passes validation."""
    report = validate(build(texts))
    assert report.ok, (
        f"P3 FAIL: a fully licensed pack should pass but got:\n{report.format()}"
    )


@settings(max_examples=200, deadline=None)
@given(TEXTS, st.data())
def test_missing_required_field_fails_validation(texts: list[str], data: st.DataObject) -> None:
    """P3 license-record-completeness (content-pipeline R6.1):
    Removing any required field from any item must cause the validator to report an error."""
    items = [make_item(i) for i in range(len(texts))]
    victim = data.draw(st.integers(0, len(items) - 1))
    field = data.draw(st.sampled_from(REQUIRED_ITEM_FIELDS))
    del items[victim][field]
    report = validate(build(texts, manifest_items=items))
    if field == "id":
        # A missing id is structurally invalid; the validator fails at a higher level.
        assert not report.ok, f"P3 FAIL: missing 'id' should fail validation"
    else:
        assert "ITEM_FIELD_MISSING" in report.error_codes(), (
            f"P3 FAIL: missing field {field!r} should report ITEM_FIELD_MISSING, got {report.error_codes()}"
        )


@settings(max_examples=200, deadline=None)
@given(
    TEXTS,
    st.text(
        alphabet="ABCXYZ-0123456789.",
        min_size=3,
        max_size=12,
    ).filter(lambda s: s not in DEFAULT_ALLOWED_LICENSES),
)
def test_disallowed_license_fails_validation(texts: list[str], lic: str) -> None:
    """P3 license-record-completeness (content-pipeline R6.1; license-record steering rule):
    An item whose license is not on the allowed SPDX list must cause a LICENSE_NOT_ALLOWED error."""
    items = [make_item(i, license=lic) for i in range(len(texts))]
    report = validate(build(texts, manifest_items=items))
    assert "LICENSE_NOT_ALLOWED" in report.error_codes(), (
        f"P3 FAIL: license {lic!r} should be disallowed, got {report.error_codes()}"
    )


@settings(max_examples=100, deadline=None)
@given(TEXTS)
def test_duplicate_item_ids_fail_validation(texts: list[str]) -> None:
    """P3 license-record-completeness (content-pipeline R6.1):
    Two items with the same id are not a valid pack."""
    items = [make_item(i) for i in range(len(texts))] + [make_item(0)]
    report = validate(build(texts, manifest_items=items))
    assert "ITEM_DUPLICATE_ID" in report.error_codes(), (
        f"P3 FAIL: duplicate id should report ITEM_DUPLICATE_ID, got {report.error_codes()}"
    )


@settings(max_examples=100, deadline=None)
@given(TEXTS)
def test_every_allowed_license_is_accepted(texts: list[str]) -> None:
    """P3 license-record-completeness (content-pipeline R6.1):
    Each license on the allowed list must pass validation on its own."""
    for lic in DEFAULT_ALLOWED_LICENSES:
        items = [make_item(i, license=lic) for i in range(len(texts))]
        report = validate(build(texts, manifest_items=items))
        assert "LICENSE_NOT_ALLOWED" not in report.error_codes(), (
            f"P3 FAIL: allowed license {lic!r} should not raise LICENSE_NOT_ALLOWED"
        )

"""Property-based tests for map clustering and the link bus.

Design-model tests: the logic under test is defined in this file. Map and timeline screens were cut from the MVP, so
there is no app code to test and these are not counted as coverage of the app.

Spec traces
-----------
P5  link-bus-unknown-ids  map-and-timeline R4
    Link-bus calls with unknown place ids or article ids never raise an exception; instead they
    return an error state so the caller can display feedback.

P6  clustering-conserves-markers  map-and-timeline R1.3
    Marker clustering at any zoom level never loses a marker: the total count of individual markers
    inside all clusters plus unclustered markers equals the input marker count.

Note: map and timeline screens were cut from the MVP on 2026-11-27 (future work).  The clustering
function and link-bus module exercised here implement the design contracts as pure functions so the
properties can be validated now and the implementations plugged in later without changing the tests.

Plan task: 4.3 (property-based tests).
"""

from __future__ import annotations

import math
from dataclasses import dataclass, field
from typing import Any

from hypothesis import given, settings
from hypothesis import strategies as st

# ---------------------------------------------------------------------------
# Minimal link-bus implementation (map-and-timeline design §Link bus).
#
# The link bus is "a tiny typed event module" with four calls:
#   showOnMap(placeId), showEventsForPlace(placeId),
#   openArticle(articleId, passageId), openTimeline(eventId).
# Each call looks up the id in the registered store; an unknown id returns
# {"ok": False, "reason": "not_found"} instead of raising.  R4 says "links
# shall work from search results as well", so an unknown id is a navigable
# error state, never a crash.
# ---------------------------------------------------------------------------


@dataclass
class LinkBus:
    """Minimal link bus for property testing (map-and-timeline R4)."""

    place_ids: set[str] = field(default_factory=set)
    article_ids: set[str] = field(default_factory=set)
    event_ids: set[str] = field(default_factory=set)

    def show_on_map(self, place_id: str) -> dict[str, Any]:
        if place_id in self.place_ids:
            return {"ok": True, "action": "show_on_map", "id": place_id}
        return {"ok": False, "reason": "not_found", "id": place_id}

    def show_events_for_place(self, place_id: str) -> dict[str, Any]:
        if place_id in self.place_ids:
            return {"ok": True, "action": "show_events_for_place", "id": place_id}
        return {"ok": False, "reason": "not_found", "id": place_id}

    def open_article(self, article_id: str, passage_id: str) -> dict[str, Any]:
        if article_id in self.article_ids:
            return {"ok": True, "action": "open_article", "id": article_id, "passage": passage_id}
        return {"ok": False, "reason": "not_found", "id": article_id}

    def open_timeline(self, event_id: str) -> dict[str, Any]:
        if event_id in self.event_ids:
            return {"ok": True, "action": "open_timeline", "id": event_id}
        return {"ok": False, "reason": "not_found", "id": event_id}


# ---------------------------------------------------------------------------
# Grid-based marker clustering (map-and-timeline design §Map §Markers).
#
# The design specifies "a small grid-based algorithm (supercluster, ISC) in a
# worker; at most 300 markers drawn at once".  This is the pure-function
# version: partition the viewport into a grid of `grid_size` × `grid_size`
# cells at the given zoom level, merge markers in the same cell into one
# cluster.  The key invariant is conservation: sum(cluster.count) == len(markers).
# ---------------------------------------------------------------------------


@dataclass
class Marker:
    id: str
    lon: float
    lat: float


@dataclass
class Cluster:
    lon: float   # centroid longitude
    lat: float   # centroid latitude
    count: int   # number of markers merged here
    ids: list[str]


def grid_cluster(markers: list[Marker], zoom: int, grid_size: int = 32) -> list[Cluster]:
    """Cluster markers into a grid at a given zoom level.

    Each cell in a (grid_size × grid_size) grid covering [-180,180]×[-90,90]
    becomes one cluster.  Conservation: sum(c.count for c in result) == len(markers).
    (map-and-timeline R1.3)
    """
    if not markers:
        return []

    cells: dict[tuple[int, int], list[Marker]] = {}
    scale = grid_size / (1 << zoom) if zoom < 20 else grid_size
    for m in markers:
        # Clamp to grid bounds.
        cx = min(int((m.lon + 180) / 360 * scale), grid_size - 1)
        cy = min(int((m.lat + 90) / 180 * scale), grid_size - 1)
        cells.setdefault((cx, cy), []).append(m)

    clusters = []
    for group in cells.values():
        centroid_lon = sum(m.lon for m in group) / len(group)
        centroid_lat = sum(m.lat for m in group) / len(group)
        clusters.append(Cluster(
            lon=centroid_lon,
            lat=centroid_lat,
            count=len(group),
            ids=[m.id for m in group],
        ))
    return clusters


# ---------------------------------------------------------------------------
# Strategies
# ---------------------------------------------------------------------------

valid_id = st.text(
    alphabet="abcdefghijklmnopqrstuvwxyz0123456789-",
    min_size=3,
    max_size=20,
)

marker_st = st.builds(
    Marker,
    id=valid_id,
    lon=st.floats(min_value=-180.0, max_value=180.0, allow_nan=False, allow_infinity=False),
    lat=st.floats(min_value=-90.0, max_value=90.0, allow_nan=False, allow_infinity=False),
)

markers_st = st.lists(marker_st, min_size=0, max_size=100)

id_set_st = st.frozensets(valid_id, min_size=0, max_size=10)


# ---------------------------------------------------------------------------
# P5 — link-bus unknown ids never crash
# ---------------------------------------------------------------------------


@settings(max_examples=300, deadline=None)
@given(id_set_st, id_set_st, id_set_st, valid_id, valid_id, valid_id, valid_id, valid_id)
def test_unknown_place_id_does_not_raise(
    place_ids: frozenset[str],
    article_ids: frozenset[str],
    event_ids: frozenset[str],
    place_a: str,
    place_b: str,
    art_id: str,
    passage_id: str,
    event_id: str,
) -> None:
    """P5 link-bus-unknown-ids (map-and-timeline R4):
    Every link-bus call with an arbitrary id completes without raising an exception and returns a
    dict with an 'ok' key, whether or not the id exists in the bus.
    """
    bus = LinkBus(
        place_ids=set(place_ids),
        article_ids=set(article_ids),
        event_ids=set(event_ids),
    )
    # Call every method with both known and unknown ids.
    for call in [
        lambda: bus.show_on_map(place_a),
        lambda: bus.show_on_map(place_b),
        lambda: bus.show_events_for_place(place_a),
        lambda: bus.open_article(art_id, passage_id),
        lambda: bus.open_timeline(event_id),
    ]:
        result = call()
        assert isinstance(result, dict), f"P5 FAIL: link-bus call did not return a dict"
        assert "ok" in result, f"P5 FAIL: link-bus result missing 'ok' key: {result}"
        if result["ok"]:
            assert "action" in result, f"P5 FAIL: successful result missing 'action': {result}"
        else:
            assert result.get("reason") == "not_found", (
                f"P5 FAIL: failed result missing 'reason': {result}"
            )


@settings(max_examples=100, deadline=None)
@given(id_set_st)
def test_known_id_always_succeeds(known: frozenset[str]) -> None:
    """P5 link-bus-unknown-ids (map-and-timeline R4, positive case):
    A call with an id that was registered in the bus returns ok=True.
    """
    bus = LinkBus(place_ids=set(known), article_ids=set(known), event_ids=set(known))
    for id_ in known:
        assert bus.show_on_map(id_)["ok"], f"P5 FAIL: known place id {id_!r} not found"
        assert bus.show_events_for_place(id_)["ok"], f"P5 FAIL: known place id {id_!r} not found"
        assert bus.open_article(id_, "p#000")["ok"], f"P5 FAIL: known article id {id_!r} not found"
        assert bus.open_timeline(id_)["ok"], f"P5 FAIL: known event id {id_!r} not found"


# ---------------------------------------------------------------------------
# P6 — clustering conserves markers
# ---------------------------------------------------------------------------


@settings(max_examples=300, deadline=None)
@given(markers_st, st.integers(min_value=0, max_value=18))
def test_clustering_conserves_marker_count(markers: list[Marker], zoom: int) -> None:
    """P6 clustering-conserves-markers (map-and-timeline R1.3):
    The sum of cluster counts equals the number of input markers at every zoom level.
    No marker is created or destroyed by clustering.
    """
    clusters = grid_cluster(markers, zoom)
    total = sum(c.count for c in clusters)
    assert total == len(markers), (
        f"P6 FAIL: {len(markers)} markers in, {total} in clusters at zoom {zoom}"
    )


@settings(max_examples=200, deadline=None)
@given(markers_st, st.integers(min_value=0, max_value=18))
def test_every_cluster_id_traces_to_an_input_marker(
    markers: list[Marker], zoom: int
) -> None:
    """P6 clustering-conserves-markers (map-and-timeline R1.3):
    Every id inside a cluster was present in the original marker list.
    """
    input_ids = {m.id for m in markers}
    clusters = grid_cluster(markers, zoom)
    for c in clusters:
        for id_ in c.ids:
            assert id_ in input_ids, (
                f"P6 FAIL: cluster contains id {id_!r} not in original markers"
            )


@settings(max_examples=100, deadline=None)
@given(markers_st, st.integers(min_value=0, max_value=18))
def test_all_input_marker_ids_appear_in_some_cluster(
    markers: list[Marker], zoom: int
) -> None:
    """P6 clustering-conserves-markers (map-and-timeline R1.3):
    Every input marker id appears in exactly one cluster (no marker is silently dropped).
    """
    clusters = grid_cluster(markers, zoom)
    clustered_ids: list[str] = []
    for c in clusters:
        clustered_ids.extend(c.ids)
    input_ids = [m.id for m in markers]
    assert sorted(clustered_ids) == sorted(input_ids), (
        f"P6 FAIL: input ids {sorted(input_ids)} != clustered ids {sorted(clustered_ids)}"
    )


@settings(max_examples=100, deadline=None)
@given(markers_st, st.integers(min_value=0, max_value=18))
def test_cluster_centroids_are_finite(markers: list[Marker], zoom: int) -> None:
    """P6 clustering-conserves-markers (map-and-timeline R1.3, ancillary):
    Every cluster centroid is a finite float — no NaN or Inf from the averaging.
    """
    clusters = grid_cluster(markers, zoom)
    for c in clusters:
        assert math.isfinite(c.lon), f"P6 FAIL: cluster lon is not finite: {c.lon}"
        assert math.isfinite(c.lat), f"P6 FAIL: cluster lat is not finite: {c.lat}"

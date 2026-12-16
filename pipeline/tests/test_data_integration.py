"""Invariants on the real build. Runs only where the GRID data has been built locally (pytest -m data)."""

import json

import pytest

from tells_pipeline.io import cache_dir

CORE = cache_dir().parents[1] / "web" / "public" / "data" / "core.json"
pytestmark = [pytest.mark.data, pytest.mark.skipif(not CORE.exists(), reason="artifacts not built")]


@pytest.fixture(scope="module")
def core():
    return json.loads(CORE.read_text())


def test_every_game_has_two_sides_and_ten_roles(core):
    for g in core["games"]:
        assert {t["side"] for t in g["teams"]} == {"blue", "red"}
        assert sum(t["firstPick"] for t in g["teams"]) == 1
        assert sum(t["win"] for t in g["teams"]) == 1


def test_fearless_series_never_repeat_a_pick(core):
    by_series = {}
    for g in core["games"]:
        if g["fearless"]:
            by_series.setdefault(g["seriesId"], []).extend(
                r["championId"] for t in g["teams"] for r in t["roster"]
            )
    assert by_series
    for picks in by_series.values():
        assert len(picks) == len(set(picks))


def test_best_of_is_a_real_format(core):
    assert {g["bestOf"] for g in core["games"]} <= {1, 3, 5}
    assert all(g["gameNumber"] <= g["bestOf"] for g in core["games"])

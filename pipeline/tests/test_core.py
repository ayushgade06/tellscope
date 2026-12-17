"""Pipeline unit tests on hand-written synthetic inputs (no GRID data)."""

import numpy as np
import pytest

from tells_pipeline import archetypes as arch
from tells_pipeline import features as feat
from tells_pipeline import geometry as geo
from tells_pipeline import roles
from tells_pipeline.replay import GameClock, replay_series


# ---------- geometry
def test_normalize_and_own_mirror():
    u, v = geo.normalize(0, -300, None)
    assert (u, v) == (0.0, 0.0)
    assert geo.normalize(15000, 14700, None) == (1.0, 1.0)
    # red base (top-right) maps onto the own base (bottom-left); red top lane stays top lane
    assert geo.own(0.95, 0.95, "red") == (1 - 0.95, 1 - 0.95)
    assert geo.zone(*geo.own(0.07, 0.6, "blue")) == "TL"
    assert geo.zone(*geo.own(0.4, 0.93, "red")) == "TL"  # red's top lane is the top edge, x mirrored
    assert geo.own(0.3, 0.2, "blue") == (0.3, 0.2)


def test_zone_codes():
    assert geo.zone(0.05, 0.05) == "OB"
    assert geo.zone(0.95, 0.95) == "EB"
    assert geo.zone(0.5, 0.5) == "ML"
    assert geo.zone(0.3, 0.45) == "JT"
    assert geo.zone(0.45, 0.3) == "JB"
    assert geo.zone(0.7, 0.55) == "XB"
    assert geo.zone(0.38, 0.62) in ("RT", "JT")


def test_resample_interpolates_and_flags_gaps():
    s = {0.0: (0, 0), 10.0: (100, 100), 40.0: (400, 400)}
    r = geo.resample(s, 40)
    assert len(r) == 9
    assert r[1] == (50, 50, False)  # 5 s, between samples 10 s apart: not a gap
    assert r[4][2] is True  # 20 s sits inside a 30 s hole
    assert r[2] == (100, 100, False)


# ---------- replay
def env(t, events):
    return {"occurredAt": f"2026-01-01T00:{t // 60:02d}:{t % 60:02d}Z", "events": events}


def state(gid, secs, players=(), paused=None):
    g = {
        "id": gid,
        "clock": {"currentSeconds": secs},
        "teams": [{"players": [{"id": pid, "position": {"x": x, "y": y}} for pid, x, y in players]}],
    }
    if paused is not None:
        g["paused"] = paused
    return {"seriesState": {"games": [g], "valid": True}}


def test_clock_advances_capped_and_freezes_when_paused():
    c = GameClock()
    c.update({"clock": {"currentSeconds": 100}}, wall=0)
    assert c.t(3) == 103
    assert c.t(60) == 105  # capped at 5 s past the last clock update
    c.update({"paused": True}, wall=4)
    assert c.t(30) == 100


def test_replay_merges_partial_state_and_undoes_purchases():
    evs = [
        env(
            0, [{"type": "series-started-game", "target": {"id": "g1"}, **state("g1", 0, [("p1", 100, 100)])}]
        ),
        env(2, [{**state("g1", 2, [("p1", 200, 200)])}]),
        env(
            3,
            [
                {
                    "type": "player-purchased-item",
                    "actor": {"id": "p1"},
                    "target": {"id": "1055", "state": {"name": "Doran's Blade"}},
                }
            ],
        ),
        env(
            4,
            [
                {
                    "type": "player-!purchased-item",
                    "actor": {"id": "p1"},
                    "target": {"id": "1055", "state": {"name": "Doran's Blade"}},
                }
            ],
        ),
        env(
            5,
            [
                {
                    "type": "player-killed-ATierNPC",
                    "actor": {
                        "id": "p1",
                        "state": {"teamId": "t1", "game": {"position": {"x": 9000, "y": 4000}}},
                    },
                    "target": {"id": "infernalDrake"},
                }
            ],
        ),
    ]
    out = replay_series(evs)
    g = out["games"]["1:g1"]
    assert g["positions"]["p1"] == {0.0: (100, 100), 2.0: (200, 200)}
    assert g["items"] == []
    assert g["objectives"][0]["kind"] == "infernalDrake" and g["objectives"][0]["x"] == 9000


def test_replay_drops_rolled_back_games_and_counts_sessions():
    evs = [
        env(
            0,
            [
                {"type": "grid-started-feed"},
                {"type": "series-started-game", "target": {"id": "g1"}, **state("g1", 0)},
            ],
        ),
        env(1, [{"type": "series-!started-game", "target": {"id": "g1"}}]),
        env(
            2,
            [
                {"type": "grid-started-feed"},
                {"type": "series-started-game", "target": {"id": "g1"}, **state("g1", 0)},
            ],
        ),
    ]
    out = replay_series(evs)
    assert out["sessions"] == 2
    assert "1:g1" not in out["games"] and "2:g1" in out["games"]
    assert out["rolled_back"] == ["1:g1"]


# ---------- features
def ctx_with_jungler(path):
    """path: list of own-perspective (u, v) for the jungler, one per 5 s step."""
    track = [(u, v, False) for u, v in path]
    return {
        "side": "blue",
        "team_id": "t1",
        "team_of": {"jg": "t1"},
        "roles": {"jg": "JGL"},
        "tracks_own": {"jg": track},
        "tracks": {"jg": track},
        "kills": [],
        "objectives": [],
        "towers": [],
    }


def test_jungle_start_side():
    top = ctx_with_jungler([(0.3, 0.45)] * 40)
    bot = ctx_with_jungler([(0.45, 0.3)] * 40)
    assert feat.jg_start_side(top) == "top"
    assert feat.jg_start_side(bot) == "bot"
    assert feat.jg_start_side(ctx_with_jungler([(0.05, 0.05)] * 40)) is None  # stayed in base


# ---------- archetypes
def test_kmeans_is_deterministic_and_finds_blobs():
    rng = np.random.default_rng(0)
    x = np.vstack([rng.normal(c, 0.05, size=(10, 2)) for c in ((0, 0), (3, 3), (0, 3))])
    a = arch.kmeans(x, k=3, seed=7)
    b = arch.kmeans(x, k=3, seed=7)
    la, lb = a[0] if isinstance(a, tuple) else a, b[0] if isinstance(b, tuple) else b
    assert np.array_equal(np.asarray(la), np.asarray(lb))
    labels = np.asarray(la)
    for i in range(3):
        assert len(set(labels[i * 10 : (i + 1) * 10])) == 1
    assert len(set(labels)) == 3


def test_kmeans_handles_identical_points():
    lab, centroids = arch.kmeans(np.ones((4, 5)))
    assert len(lab) == 4 and np.allclose(centroids, 1)


def test_assign_game_rejects_a_six_player_team():
    occ = {"jungle": 0.1, "top": 0.2, "mid": 0.3, "bot": 0.4}
    players = [{"player_id": str(i), "occ": occ, "gold": i} for i in range(6)]
    with pytest.raises(ValueError, match="got 6"):
        roles.assign_game(players)
    assert len(roles.assign_game(players[:5])) == 5

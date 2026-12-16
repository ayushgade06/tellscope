"""Per-series extraction: replay a feed, join it with meta/, write one JSON per series to .cache/extract."""

import traceback
from pathlib import Path

import orjson

from . import geometry as geo
from .io import read_envelopes
from .replay import replay_series

TRACK_T = 900  # resampled tracks cover 0..15:00


def _r(v: float | None, nd: int = 4):
    return None if v is None else round(v, nd)


def build_games(series_row: dict, meta_games: list[dict], rosters: dict, replay: dict) -> list[dict]:
    out = []
    by_id = {}
    for g in replay["games"].values():
        by_id.setdefault(g["game_id"], g)
    for mg in meta_games:
        g = by_id.get(mg["game_id"])
        if g is None or str(g["session"]) != mg["session"]:
            continue
        bounds = g["map_bounds"]
        players = rosters.get(mg["game_id"], [])
        side_of_team = {mg["team1_id"]: mg["team1_side"], mg["team2_id"]: mg["team2_side"]}

        def norm(x, y, bounds=bounds):
            if x is None:
                return None, None
            u, v = geo.normalize(x, y, bounds)
            return _r(u), _r(v)

        draft = sorted(g["draft"].values(), key=lambda d: d.get("sequenceNumber", 0))
        tracks = {}
        for pid, samples in g["positions"].items():
            rs = geo.resample(samples, TRACK_T)
            tracks[pid] = [[*norm(x, y), gap] for x, y, gap in rs]
        networth = {
            pid: sorted([t, nw] for t, nw in s.items() if t <= TRACK_T) for pid, s in g["networth"].items()
        }
        out.append(
            {
                "game_id": mg["game_id"],
                "series_id": series_row["series_id"],
                "event": series_row["event"],
                "stage": series_row["stage"],
                "scheduled_start": series_row["scheduled_start"],
                "session": int(mg["session"]),
                "game_number": int(mg["game_number"]),
                "patch": mg["patch"],
                "started_at": mg["started_at"],
                "winner_team_id": mg["winner_team_id"] or None,
                "valid": mg["session_valid"] == "True" and mg["finished"] == "True",
                "clock_method": "clock+wall",
                "teams": [
                    {"team_id": mg["team1_id"], "name": mg["team1_name"], "side": mg["team1_side"]},
                    {"team_id": mg["team2_id"], "name": mg["team2_name"], "side": mg["team2_side"]},
                ],
                "draft": [
                    {
                        "seq": d.get("sequenceNumber"),
                        "kind": d.get("type"),
                        "team_id": (d.get("drafter") or {}).get("id"),
                        "champion_id": (d.get("draftable") or {}).get("id"),
                        "champion_name": (d.get("draftable") or {}).get("name"),
                    }
                    for d in draft
                ],
                "participants": [
                    {
                        "player_id": p["player_id"],
                        "name": p["player_name"],
                        "team_id": p["team_id"],
                        "side": side_of_team.get(p["team_id"], p["side"]),
                        "champion_id": p["character_id"],
                        "champion_name": p["character_name"],
                    }
                    for p in players
                    if p["participation_status"] in ("active", "")
                ],
                "tracks": tracks,
                "networth": networth,
                "kills": [
                    {**k, "t": _r(k["t"], 1), **dict(zip(("x", "y"), norm(k["x"], k["y"])))}
                    for k in g["kills"]
                    if k["t"] <= TRACK_T
                ],
                "objectives": [
                    {**o, "t": _r(o["t"], 1), **dict(zip(("x", "y"), norm(o["x"], o["y"])))}
                    for o in g["objectives"]
                    if o["t"] <= 1500
                ],
                "towers": [{**tw, "t": _r(tw["t"], 1)} for tw in g["towers"] if tw["t"] <= 1500],
                "items": [it for it in g["items"] if it["t"] <= 120],
            }
        )
    return out


def extract_one(args) -> dict:
    """Worker entry. Returns a small status dict (the data goes to disk, not over IPC)."""
    series_row, meta_games, rosters, src, dest = args
    try:
        replay = replay_series(read_envelopes(Path(src)))
        games = build_games(series_row, meta_games, rosters, replay)
        Path(dest).write_bytes(
            orjson.dumps(
                {
                    "series_id": series_row["series_id"],
                    "sessions": replay["sessions"],
                    "rolled_back": replay["rolled_back"],
                    "games": games,
                }
            )
        )
        return {"series_id": series_row["series_id"], "ok": True, "games": len(games)}
    except Exception as exc:  # noqa: BLE001 - one bad series never aborts the run
        return {
            "series_id": series_row["series_id"],
            "ok": False,
            "error": repr(exc),
            "trace": traceback.format_exc(limit=3),
        }

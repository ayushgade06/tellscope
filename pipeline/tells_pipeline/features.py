"""Plan Signature: early-game macro features per (game, team). Pure functions over one team-game context.

ctx keys: side, team_id, tracks_own {pid: [(u,v,gap)]} (this team's own perspective, all 10 players),
tracks {pid: [(u,v,gap)]} (global coords), roles {pid: role}, team_of {pid: team_id},
kills/objectives/towers (lists of dicts, global coords, sorted by t), gold {pid: {600: nw, 900: nw}}.
"""

import json
import math
from functools import cache
from pathlib import Path

from . import geometry as geo

DRAKES = {"chemtechDrake", "cloudDrake", "mountainDrake", "infernalDrake", "hextechDrake", "oceanDrake"}
ENEMY_JG = {"XT", "XB"}
RIVER = {"RT", "RB"}


@cache
def cfg() -> dict:
    return json.loads((Path(__file__).resolve().parents[1] / "config" / "features.json").read_text())


def idx(t: int) -> int:
    return t // geo.STEP


def _players(ctx, own=True):
    return [p for p, tm in ctx["team_of"].items() if (tm == ctx["team_id"]) == own]


def _role(ctx, role, own=True):
    return next((p for p in _players(ctx, own) if ctx["roles"].get(p) == role), None)


def _zone_at(ctx, pid, i):
    tr = ctx["tracks_own"].get(pid)
    if not tr or i >= len(tr):
        return None
    u, v, _gap = tr[i]  # interpolated points inside gaps are used (see DECISIONS.md)
    return None if u is None else geo.zone(u, v)


def lvl1(ctx) -> tuple[bool | None, str | None]:
    c = cfg()
    mates = _players(ctx)
    if not any(ctx["tracks_own"].get(p) for p in mates):
        return None, None
    invade = False
    for i in range(idx(c["lvl1InvadeWindow"][0]), idx(c["lvl1InvadeWindow"][1]) + 1):
        if sum(_zone_at(ctx, p, i) in ENEMY_JG for p in mates) >= c["lvl1MinPlayers"]:
            invade = True
    shape = "default"
    for i in range(idx(c["lvl1ShapeWindow"][0]), idx(c["lvl1ShapeWindow"][1]) + 1):
        zs = [_zone_at(ctx, p, i) for p in mates]
        if sum(z in ENEMY_JG for z in zs) >= c["lvl1MinPlayers"]:
            shape = "invade"
            break
        if sum(z in RIVER for z in zs) >= c["lvl1MinPlayers"]:
            shape = "river_cover"
    return invade, shape


def jg_start_side(ctx) -> str | None:
    jg = _role(ctx, "JGL")
    a, b = cfg()["jgStartWindow"]
    zs = [_zone_at(ctx, jg, i) for i in range(idx(a), idx(b) + 1)] if jg else []
    top, bot = zs.count("JT"), zs.count("JB")
    if top + bot == 0:
        return None
    return "top" if top >= bot else "bot"


def jg_path(ctx) -> str | None:
    jg = _role(ctx, "JGL")
    if not jg:
        return None
    a, b = cfg()["jgPathWindow"]
    zs = [_zone_at(ctx, jg, idx(t)) or "--" for t in range(a, b + 1, cfg()["jgPathEvery"])]
    return None if all(z == "--" for z in zs) else ",".join(zs)


def first_gank(ctx) -> tuple[str | None, float | None, str | None]:
    c = cfg()
    jg = _role(ctx, "JGL")
    tr = ctx["tracks_own"].get(jg) if jg else None
    if not tr:
        return None, None, None
    enemies = _players(ctx, own=False)
    run, lane_run = 0, None
    for i in range(idx(c["gankWindow"][0]), idx(c["gankWindow"][1]) + 1):
        lane = None
        near = False
        u, v, _ = tr[i] if i < len(tr) else (None, None, True)
        if u is not None and _zone_at(ctx, jg, i) not in ("OB", "EB"):
            ln = min(("top", "mid", "bot"), key=lambda name: geo.lane_dist(u, v, name))
            lane = ln if geo.lane_dist(u, v, ln) < geo.zones()["gankLaneDist"] else None
        if lane:
            for e in enemies:
                et = ctx["tracks_own"].get(e)
                if (
                    et
                    and i < len(et)
                    and et[i][0] is not None
                    and math.hypot(et[i][0] - u, et[i][1] - v) < c["gankRadius"]
                ):
                    near = True
                    break
        if near and lane == lane_run:
            run += 1
        elif near:
            run, lane_run = 1, lane
        else:
            run, lane_run = 0, None
        if run >= c["gankConsecutive"]:
            t0 = (i - c["gankConsecutive"] + 1) * geo.STEP
            kill = any(
                k["killer_team"] == ctx["team_id"]
                and t0 <= k["t"] <= t0 + c["gankKillWindow"]
                and (k["killer"] == jg or jg in (k["assists"] or []))
                for k in ctx["kills"]
            )
            return lane_run, float(t0), "kill" if kill else "no_kill"
    return "none", None, None


def scuttle(ctx) -> tuple[str, float | None]:
    for o in ctx["objectives"]:
        if o["team_id"] == ctx["team_id"] and o["kind"] in ("riftScuttlerTop", "riftScuttlerBot"):
            return ("top" if o["kind"].endswith("Top") else "bot"), o["t"]
    return "none", None


def lane_swap(ctx) -> bool | None:
    a, b = cfg()["laneSwapWindow"]
    rng = range(idx(a), idx(b) + 1)

    def majority(pid, zone_code):
        zs = [z for z in (_zone_at(ctx, pid, i) for i in rng) if z in ("TL", "ML", "BL")]
        return bool(zs) and zs.count(zone_code) / len(zs) > 0.5

    bot, sup, top = _role(ctx, "BOT"), _role(ctx, "SUP"), _role(ctx, "TOP")
    if not (bot and sup and top):
        return None
    return (majority(bot, "TL") and majority(sup, "TL")) or majority(top, "BL")


def _epic_kind(kind):
    if kind.startswith("voidGrub"):
        return "grubs"
    if kind in DRAKES:
        return "drake"
    if kind == "riftHerald":
        return "herald"
    return None


def epics(ctx) -> dict:
    team = ctx["team_id"]
    first_epic = next(
        (_epic_kind(o["kind"]) for o in ctx["objectives"] if o["team_id"] == team and _epic_kind(o["kind"])),
        "none",
    )
    drakes = [o for o in ctx["objectives"] if o["kind"] in DRAKES]
    grubs = [o for o in ctx["objectives"] if o["kind"].startswith("voidGrub")]
    grub_set = None
    if grubs:
        t0 = grubs[0]["t"]
        grub_set = sum(1 for o in grubs if o["team_id"] == team and o["t"] <= t0 + cfg()["grubSetWindow"])
    return {
        "firstEpic": first_epic,
        "tookFirstDrake": (drakes[0]["team_id"] == team) if drakes else None,
        "grubsFirstSet": grub_set,
        "drake1Presence": presence(ctx, drakes[0]["t"], "drake") if drakes else None,
        "grubs1Presence": presence(ctx, grubs[0]["t"], "baron") if grubs else None,
    }


def presence(ctx, t_kill: float, pit: str) -> int:
    px, py = geo.zones()["pits"][pit]
    r = geo.zones()["pitRadius"]
    lo, hi = idx(max(0, int(t_kill - cfg()["presenceLookback"]))), idx(int(t_kill))
    n = 0
    for p in _players(ctx):
        tr = ctx["tracks"].get(p) or []
        if any(
            i < len(tr) and tr[i][0] is not None and math.hypot(tr[i][0] - px, tr[i][1] - py) < r
            for i in range(lo, hi + 1)
        ):
            n += 1
    return n


def _lane_at(ctx, x, y):
    if x is None:
        return None
    u, v = geo.own(x, y, ctx["side"])
    z = geo.zone(u, v)
    return geo.LANE_OF_ZONE.get(z, "jungle" if z[0] in "JX" else "river" if z[0] == "R" else "base")


def firsts(ctx) -> dict:
    fb = ctx["kills"][0] if ctx["kills"] else None
    tw = ctx["towers"][0] if ctx["towers"] else None
    return {
        "firstBlood": {
            "got": fb["killer_team"] == ctx["team_id"],
            "lane": _lane_at(ctx, fb["x"], fb["y"]),
            "t": fb["t"],
        }
        if fb
        else None,
        "firstTower": {
            "got": tw["owner"] != ctx["side"] if tw["owner"] else tw["team_id"] == ctx["team_id"],
            "lane": tw["lane"],
            "t": tw["t"],
        }
        if tw
        else None,
    }


def gold_diff(ctx, t: int) -> int | None:
    own = [ctx["gold"].get(p, {}).get(t) for p in _players(ctx)]
    opp = [ctx["gold"].get(p, {}).get(t) for p in _players(ctx, own=False)]
    if None in own or None in opp or not own:
        return None
    return int(sum(own) - sum(opp))


def jg_kp(ctx) -> int | None:
    jg = _role(ctx, "JGL")
    if not jg:
        return None
    cut = cfg()["kpCutoff"]
    return sum(1 for k in ctx["kills"] if k["t"] < cut and (k["killer"] == jg or jg in (k["assists"] or [])))


def team_features(ctx) -> dict:
    inv, shape = lvl1(ctx)
    gank_lane, gank_t, gank_res = first_gank(ctx)
    sc_side, sc_t = scuttle(ctx)
    return {
        "lvl1Invade": inv,
        "lvl1Shape": shape,
        "jgStartSide": jg_start_side(ctx),
        "jgPathZones": jg_path(ctx),
        "jgFirstGankLane": gank_lane,
        "jgFirstGankT": gank_t,
        "jgFirstGankResult": gank_res,
        "firstScuttleSide": sc_side,
        "firstScuttleT": sc_t,
        "laneSwap": lane_swap(ctx),
        **epics(ctx),
        **firsts(ctx),
        "gd10": gold_diff(ctx, 600),
        "gd15": gold_diff(ctx, 900),
        "jgKpPre10": jg_kp(ctx),
    }

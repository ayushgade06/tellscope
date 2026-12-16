"""Static artifacts for the web app (schemaVersion 1). Aggregates, drafts, per-game facts and resampled
low-resolution tracks only; no raw envelopes. Output dir is gitignored (web/public/data)."""

import gzip
import json
import shutil
import subprocess
from collections import defaultdict
from datetime import UTC, datetime
from pathlib import Path

from . import geometry as geo
from .ddragon import champion_keys
from .features_run import BACKTEST_START
from .io import data_dir
from .load import connect

SCHEMA_VERSION = 1
TRAIL_POINTS = 360 // geo.STEP + 1
ATTRIBUTION = (
    "Match data provided by GRID (Sky's The Limit 2026 hackathon license). Champion portraits from "
    "Riot Data Dragon. Tellscope isn't endorsed by Riot Games and doesn't reflect the views or opinions "
    "of Riot Games or anyone officially involved in producing or managing Riot Games properties. "
    "Not affiliated with or endorsed by Cloud9 or JetBrains."
)


def _i(v):  # 0..1 -> 0..1000 int
    return None if v is None else max(0, min(1000, round(v * 1000)))


def _gapbits(flags) -> str:
    return "".join("1" if g else "0" for g in flags)


def _dump(path: Path, obj):
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(obj, separators=(",", ":")))


def export_all(out: Path):
    con = connect(read_only=True)
    if out.exists():
        shutil.rmtree(out)
    out.mkdir(parents=True)

    # --- champions
    champ_rows = con.execute("""SELECT champion_id, any_value(champion_name) FROM (
        SELECT champion_id, champion_name FROM participants UNION ALL
        SELECT champion_id, champion_name FROM draft_actions) WHERE coalesce(champion_id, '') <> '' GROUP BY 1""").fetchall()
    dd_version, dd = champion_keys([n for _, n in champ_rows])
    arch = {
        c: (a, n, json.loads(p))
        for c, a, n, p in con.execute(
            "SELECT champion_id, archetype, n_games, profile FROM champion_archetypes"
        ).fetchall()
    }
    short = {}
    champions = []
    for cid, name in sorted(champ_rows, key=lambda r: r[1] or ""):
        key = dd.get(name) or "".join(ch for ch in (name or cid) if ch.isalnum())
        short[cid] = key
        a = arch.get(cid)
        champions.append(
            {
                "id": key,
                "name": name,
                "ddragon": dd.get(name),
                "archetype": a[0] if a else None,
                "archetypeGames": a[1] if a else 0,
            }
        )

    # --- games (valid only; invalid counted in coverage)
    games = con.execute("""SELECT game_id, series_id, coalesce(started_at, scheduled_start), event, league, stage,
        best_of, fearless, game_number, patch, blue_team_id, red_team_id, first_pick_team_id, winner_team_id
        FROM v_valid_games ORDER BY coalesce(started_at, scheduled_start), series_id, game_number""").fetchall()
    parts = defaultdict(list)
    for gid, tid, pid, cid, role, conf in con.execute(
        "SELECT game_id, team_id, player_id, champion_id, role, role_conf FROM participants"
    ).fetchall():
        parts[(gid, tid)].append(
            {
                "playerId": pid,
                "role": role,
                "championId": short.get(cid, cid),
                "roleConf": round(conf or 0, 2),
            }
        )
    drafts = defaultdict(list)
    for gid, seq, kind, tid, cid in con.execute(
        "SELECT game_id, seq, kind, team_id, champion_id FROM draft_actions ORDER BY game_id, seq"
    ).fetchall():
        drafts[gid].append(
            {"seq": seq, "kind": kind, "teamId": tid, "championId": short.get(cid) if cid else None}
        )
    feats = {
        (g, t): json.loads(f)
        for g, t, f in con.execute("SELECT game_id, team_id, features FROM team_game_features").fetchall()
    }
    role_order = {"TOP": 0, "JGL": 1, "MID": 2, "BOT": 3, "SUP": 4}
    rows = []
    for gid, sid, date, event, league, stage, bo, fearless, gn, patch, blue, red, fp, winner in games:
        teams = []
        for tid, side in ((blue, "blue"), (red, "red")):
            roster = sorted(parts[(gid, tid)], key=lambda r: role_order.get(r["role"], 9))
            teams.append(
                {
                    "teamId": tid,
                    "side": side,
                    "firstPick": fp == tid,
                    "win": winner == tid,
                    "roster": roster,
                    "features": feats.get((gid, tid)),
                }
            )
        if any(t["features"] is None or len(t["roster"]) != 5 for t in teams):
            continue
        rows.append(
            {
                "gameId": gid,
                "seriesId": sid,
                "date": date.isoformat()[:19] + "Z",
                "event": event,
                "league": league,
                "stage": stage,
                "bestOf": bo,
                "fearless": bool(fearless),
                "gameNumber": gn,
                "patch": patch,
                "draft": drafts[gid],
                "teams": teams,
            }
        )
    game_ids = {r["gameId"] for r in rows}

    # --- teams / players / events
    team_names = dict(con.execute("SELECT team_id, name FROM teams").fetchall())
    team_stats = defaultdict(lambda: {"games": 0, "last": "", "league": None})
    for r in rows:
        for t in r["teams"]:
            s = team_stats[t["teamId"]]
            s["games"] += 1
            if r["date"] >= s["last"]:
                s["last"], s["league"] = r["date"], r["league"]
    teams_out = sorted(
        (
            {
                "id": tid,
                "name": team_names.get(tid, tid),
                "league": s["league"],
                "games": s["games"],
                "lastPlayed": s["last"],
            }
            for tid, s in team_stats.items()
        ),
        key=lambda t: t["name"],
    )
    pl = defaultdict(lambda: {"name": None, "teams": []})
    for gid, tid, pid, name, date in con.execute("""SELECT p.game_id, p.team_id, p.player_id, p.player_name,
            coalesce(g.started_at, g.scheduled_start) FROM participants p JOIN v_valid_games g USING (game_id)
            ORDER BY 5""").fetchall():
        pl[pid]["name"] = name
        if tid not in pl[pid]["teams"]:
            pl[pid]["teams"].append(tid)
    players = [{"id": pid, "name": p["name"], "teamIds": p["teams"]} for pid, p in pl.items()]
    events = defaultdict(lambda: {"games": 0, "series": set(), "from": "9", "to": "", "league": None})
    for r in rows:
        e = events[r["event"]]
        e["games"] += 1
        e["series"].add(r["seriesId"])
        e["from"], e["to"], e["league"] = min(e["from"], r["date"]), max(e["to"], r["date"]), r["league"]
    events_out = [
        {
            "name": k,
            "league": v["league"],
            "series": len(v["series"]),
            "games": v["games"],
            "from": v["from"][:10],
            "to": v["to"][:10],
        }
        for k, v in sorted(events.items(), key=lambda kv: kv[1]["from"])
    ]

    archetypes_out = defaultdict(list)
    for c in champions:
        if c["archetype"]:
            archetypes_out[c["archetype"]].append(c["id"])
    profiles = {short[cid]: p for cid, (_, _, p) in arch.items()}
    bt_members = defaultdict(list)
    for cid, a in con.execute("SELECT champion_id, archetype FROM champion_archetypes_bt").fetchall():
        bt_members[a].append(short.get(cid, cid))

    core = {
        "schemaVersion": SCHEMA_VERSION,
        "teams": teams_out,
        "players": players,
        "champions": champions,
        "archetypes": {
            "members": dict(archetypes_out),
            "profiles": profiles,
            "backtest": {"cutoff": BACKTEST_START, "members": dict(bt_members)},
        },
        "events": events_out,
        "games": rows,
    }
    _dump(out / "core.json", core)

    # --- trails (jungler, own perspective, 0..6:00) and replays (all 10, global, 0..15:00)
    tracks = defaultdict(dict)
    for gid, pid, u, v, gap in con.execute("SELECT game_id, player_id, u, v, gap FROM tracks").fetchall():
        if gid in game_ids:
            tracks[gid][pid] = (u, v, gap)
    trails = defaultdict(dict)
    by_game = {r["gameId"]: r for r in rows}
    names = {p["id"]: p["name"] for p in players}
    ev = defaultdict(list)
    for gid, t, killer_team, x, y in con.execute(
        "SELECT game_id, t, killer_team, x, y FROM kills"
    ).fetchall():
        ev[gid].append({"t": t, "kind": "kill", "x": _i(x), "y": _i(y), "team": killer_team})
    for gid, t, kind, team, x, y in con.execute(
        "SELECT game_id, t, kind, team_id, x, y FROM objectives WHERE t <= 900"
    ).fetchall():
        ev[gid].append({"t": t, "kind": kind, "x": _i(x), "y": _i(y), "team": team})
    for gid, t, tower, lane, team in con.execute(
        "SELECT game_id, t, tower_id, lane, team_id FROM towers WHERE t <= 900"
    ).fetchall():
        ev[gid].append({"t": t, "kind": "tower", "lane": lane, "tower": tower, "team": team})
    n_replays = 0
    for gid, r in by_game.items():
        players_out = []
        for t in r["teams"]:
            for p in t["roster"]:
                tr = tracks[gid].get(p["playerId"])
                if not tr:
                    continue
                u, v, gap = tr
                if p["role"] == "JGL":
                    xy = []
                    for k in range(min(TRAIL_POINTS, len(u))):
                        if u[k] is None:
                            break
                        ou, ov = geo.own(u[k], v[k], t["side"])
                        xy += [_i(ou), _i(ov)]
                    trails[t["teamId"]][gid] = {"xy": xy, "gap": _gapbits(gap[:TRAIL_POINTS])}
                players_out.append(
                    {
                        "playerId": p["playerId"],
                        "name": names.get(p["playerId"]),
                        "role": p["role"],
                        "championId": p["championId"],
                        "side": t["side"],
                        "teamId": t["teamId"],
                        "xy": [c for k in range(len(u)) for c in (_i(u[k]), _i(v[k]))],
                        "gap": _gapbits(gap),
                    }
                )
        _dump(
            out / "replays" / f"{gid}.json",
            {
                "schemaVersion": SCHEMA_VERSION,
                "gameId": gid,
                "step": geo.STEP,
                "players": players_out,
                "events": sorted(ev[gid], key=lambda e: e["t"]),
            },
        )
        n_replays += 1
    for tid, tr in trails.items():
        _dump(
            out / "trails" / f"{tid}.json",
            {"schemaVersion": SCHEMA_VERSION, "teamId": tid, "step": geo.STEP, "trails": tr},
        )

    # --- manifest
    total = con.execute("SELECT count(*), count(*) FILTER (WHERE valid) FROM games").fetchone()
    try:
        commit = (
            subprocess.run(
                ["git", "-C", str(data_dir()), "rev-parse", "HEAD"],
                capture_output=True,
                check=False,
                text=True,
                timeout=10,
            ).stdout.strip()
            or None
        )
    except OSError:
        commit = None
    manifest = {
        "schemaVersion": SCHEMA_VERSION,
        "builtAt": datetime.now(UTC).isoformat(timespec="seconds"),
        "gridRepoCommit": commit,
        "ddragonVersion": dd_version,
        "synthetic": False,
        "coverage": {
            "series": len({r["seriesId"] for r in rows}),
            "games": len(rows),
            "gamesInFeeds": total[0],
            "byEvent": events_out,
        },
        "excluded": {"invalid": total[0] - total[1], "incomplete": total[1] - len(rows)},
        "attribution": ATTRIBUTION,
    }
    _dump(out / "manifest.json", manifest)
    con.close()
    core_gz = len(gzip.compress((out / "core.json").read_bytes()))
    print(
        f"export: {len(rows)} games, {len(trails)} trail files, {n_replays} replays, "
        f"core.json {(out / 'core.json').stat().st_size // 1024} KB ({core_gz // 1024} KB gz) -> {out}"
    )

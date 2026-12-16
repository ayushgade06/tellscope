"""features stage: roles -> plan signature -> archetypes, read from and written back to DuckDB."""

import json
import time
from collections import defaultdict

from . import geometry as geo
from . import roles as R
from .archetypes import archetypes
from .features import team_features
from .load import connect

BACKTEST_START = "2026-01-01"  # backtest targets are games on/after this date


def _load(con):
    parts = defaultdict(list)
    for gid, tid, pid, champ, side in con.execute(
        "SELECT game_id, team_id, player_id, champion_id, side FROM participants"
    ).fetchall():
        parts[gid].append({"team_id": tid, "player_id": pid, "champion_id": champ, "side": side})
    tracks = defaultdict(dict)
    for gid, pid, u, v, gap in con.execute("SELECT game_id, player_id, u, v, gap FROM tracks").fetchall():
        tracks[gid][pid] = list(zip(u, v, gap))
    gold = defaultdict(dict)
    for gid, pid, g480, g600, g900 in con.execute("""
        SELECT game_id, player_id, arg_max(net_worth, t) FILTER (WHERE t <= 480),
               arg_max(net_worth, t) FILTER (WHERE t <= 600), arg_max(net_worth, t) FILTER (WHERE t <= 900)
        FROM networth GROUP BY 1, 2""").fetchall():
        gold[gid][pid] = {480: g480, 600: g600, 900: g900}
    ev = {k: defaultdict(list) for k in ("kills", "objectives", "towers")}
    for gid, t, killer, victim, kteam, assists, x, y in con.execute(
        "SELECT game_id, t, killer_id, victim_id, killer_team, assists, x, y FROM kills ORDER BY t"
    ).fetchall():
        ev["kills"][gid].append(
            {
                "t": t,
                "killer": killer,
                "victim": victim,
                "killer_team": kteam,
                "assists": assists,
                "x": x,
                "y": y,
            }
        )
    for gid, t, kind, team, x, y in con.execute(
        "SELECT game_id, t, kind, team_id, x, y FROM objectives ORDER BY t"
    ).fetchall():
        ev["objectives"][gid].append({"t": t, "kind": kind, "team_id": team, "x": x, "y": y})
    for gid, t, tower, owner, lane, team in con.execute(
        "SELECT game_id, t, tower_id, owner, lane, team_id FROM towers ORDER BY t"
    ).fetchall():
        ev["towers"][gid].append({"t": t, "tower_id": tower, "owner": owner, "lane": lane, "team_id": team})
    dates = dict(
        con.execute("SELECT game_id, coalesce(started_at, scheduled_start) FROM v_valid_games").fetchall()
    )
    return parts, tracks, gold, ev, dates


def _own_tracks(tracks: dict, side: str) -> dict:
    return {
        pid: [((*geo.own(u, v, side), gap) if u is not None else (None, None, gap)) for u, v, gap in tr]
        for pid, tr in tracks.items()
    }


def run_features(before: str | None = None):
    t0 = time.time()
    con = connect()
    parts, tracks, gold, ev, dates = _load(con)
    own_cache = {}

    # 1) roles
    per_game = {}
    for gid, ps in parts.items():
        for side in ("blue", "red"):
            team = [p for p in ps if p["side"] == side]
            if len(team) != 5:
                continue
            own = own_cache.setdefault((gid, side), _own_tracks(tracks.get(gid, {}), side))
            players = [
                {
                    "player_id": p["player_id"],
                    "occ": R.occupancy(own.get(p["player_id"], [])),
                    "gold": gold.get(gid, {}).get(p["player_id"], {}).get(480),
                }
                for p in team
            ]
            per_game[(gid, team[0]["team_id"])] = R.assign_game(players)
    final = R.finalize(per_game)
    role_rows = [(role, conf, gid, pid) for (gid, _), a in final.items() for pid, (role, conf) in a.items()]
    con.executemany(
        "UPDATE participants SET role = ?, role_conf = ? WHERE game_id = ? AND player_id = ?", role_rows
    )
    print(f"roles: {len(final)} team-games ({time.time() - t0:.0f}s)")

    # 2) plan signature
    con.execute("DROP TABLE IF EXISTS team_game_features")
    con.execute(
        "CREATE TABLE team_game_features (game_id VARCHAR, team_id VARCHAR, features JSON, "
        "PRIMARY KEY (game_id, team_id))"
    )
    feat_rows, jg_rows = [], []
    for gid, tid in final:
        ps = parts[gid]
        side = next(p["side"] for p in ps if p["team_id"] == tid)
        ctx = {
            "side": side,
            "team_id": tid,
            "tracks_own": own_cache.get((gid, side)) or _own_tracks(tracks.get(gid, {}), side),
            "tracks": tracks.get(gid, {}),
            "roles": {
                pid: r for a in (final.get((gid, p["team_id"]), {}) for p in ps) for pid, (r, _) in a.items()
            },
            "team_of": {p["player_id"]: p["team_id"] for p in ps},
            "kills": ev["kills"].get(gid, []),
            "objectives": ev["objectives"].get(gid, []),
            "towers": ev["towers"].get(gid, []),
            "gold": gold.get(gid, {}),
        }
        f = team_features(ctx)
        feat_rows.append((gid, tid, json.dumps(f)))
        jg = next((p for p in ps if p["team_id"] == tid and ctx["roles"].get(p["player_id"]) == "JGL"), None)
        if jg and gid in dates:
            jg_rows.append((jg["champion_id"], f, str(dates[gid])))
    con.executemany("INSERT INTO team_game_features VALUES (?, ?, ?)", feat_rows)
    print(f"features: {len(feat_rows)} team-games ({time.time() - t0:.0f}s)")

    # 3) archetypes: all games (displayed) and games before the backtest window (no leakage)
    for table, cutoff in (("champion_archetypes", before), ("champion_archetypes_bt", BACKTEST_START)):
        rows = [(c, f) for c, f, d in jg_rows if cutoff is None or d < cutoff]
        arch = archetypes(rows)
        n_games = defaultdict(int)
        for champ, _ in rows:
            n_games[champ] += 1
        con.execute(f"DROP TABLE IF EXISTS {table}")
        con.execute(
            f"CREATE TABLE {table} (champion_id VARCHAR PRIMARY KEY, archetype VARCHAR, "
            "n_games INTEGER, centroid_distance DOUBLE, profile JSON)"
        )
        con.executemany(
            f"INSERT INTO {table} VALUES (?, ?, ?, ?, ?)",
            [
                (c, a["archetype"], n_games[c], a["distance"], json.dumps(a["profile"]))
                for c, a in arch.items()
            ],
        )
    con.close()
    print(f"archetypes: {len(arch)} champions ({time.time() - t0:.0f}s)")

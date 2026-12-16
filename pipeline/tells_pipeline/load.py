"""Load per-series extracts into DuckDB (pipeline/.cache/tells.duckdb, gitignored)."""

import glob
from pathlib import Path

import duckdb
import orjson

from .io import cache_dir

DDL = """
CREATE TABLE series (series_id VARCHAR PRIMARY KEY, event VARCHAR, stage VARCHAR, league VARCHAR,
  scheduled_start TIMESTAMP, best_of INTEGER, valid BOOLEAN, fearless BOOLEAN);
CREATE TABLE games (game_id VARCHAR PRIMARY KEY, series_id VARCHAR, session INTEGER, game_number INTEGER,
  patch VARCHAR, started_at TIMESTAMP, blue_team_id VARCHAR, red_team_id VARCHAR,
  first_pick_team_id VARCHAR, winner_team_id VARCHAR, valid BOOLEAN, clock_method VARCHAR);
CREATE TABLE teams (team_id VARCHAR PRIMARY KEY, name VARCHAR);
CREATE TABLE participants (game_id VARCHAR, team_id VARCHAR, player_id VARCHAR, player_name VARCHAR,
  champion_id VARCHAR, champion_name VARCHAR, side VARCHAR, role VARCHAR, role_conf DOUBLE,
  PRIMARY KEY (game_id, player_id));
CREATE TABLE draft_actions (game_id VARCHAR, seq INTEGER, kind VARCHAR, team_id VARCHAR, champion_id VARCHAR,
  champion_name VARCHAR, PRIMARY KEY (game_id, seq));
CREATE TABLE tracks (game_id VARCHAR, player_id VARCHAR, u DOUBLE[], v DOUBLE[], gap BOOLEAN[],
  PRIMARY KEY (game_id, player_id));
CREATE TABLE networth (game_id VARCHAR, player_id VARCHAR, t DOUBLE, net_worth INTEGER);
CREATE TABLE kills (game_id VARCHAR, t DOUBLE, killer_id VARCHAR, victim_id VARCHAR, killer_team VARCHAR,
  assists VARCHAR[], x DOUBLE, y DOUBLE);
CREATE TABLE objectives (game_id VARCHAR, t DOUBLE, kind VARCHAR, team_id VARCHAR, player_id VARCHAR,
  x DOUBLE, y DOUBLE);
CREATE TABLE towers (game_id VARCHAR, t DOUBLE, tower_id VARCHAR, owner VARCHAR, lane VARCHAR, team_id VARCHAR);
CREATE TABLE items (game_id VARCHAR, t DOUBLE, player_id VARCHAR, item VARCHAR);
"""


def league_of(event: str) -> str:
    return event.split(" - ")[0].strip()


def connect(read_only=False):
    return duckdb.connect(str(cache_dir() / "tells.duckdb"), read_only=read_only)


def infer_best_of(games: list[dict]) -> int:
    """The feeds carry no format field: a series is first-to-W where W is the winner's game count
    (3-0 and 3-1 are Bo5, 2-0 and 2-1 Bo3). Never below the number of games played."""
    wins: dict[str, int] = {}
    for g in games:
        if g.get("winner_team_id"):
            wins[g["winner_team_id"]] = wins.get(g["winner_team_id"], 0) + 1
    w = max(wins.values(), default=1)
    bo = 2 * w - 1
    while bo < max(g["game_number"] for g in games):
        bo += 2
    return bo


def load_all():
    path = cache_dir() / "tells.duckdb"
    path.unlink(missing_ok=True)
    con = connect()
    con.execute(DDL)
    rows = {
        k: []
        for k in (
            "series",
            "games",
            "teams",
            "participants",
            "draft_actions",
            "tracks",
            "networth",
            "kills",
            "objectives",
            "towers",
            "items",
        )
    }
    teams = {}
    for f in sorted(glob.glob(str(cache_dir() / "extract" / "*.json"))):
        doc = orjson.loads(Path(f).read_bytes())
        games = doc["games"]
        if not games:
            continue
        g0 = games[0]
        best_of = infer_best_of(games)
        rows["series"].append(
            (
                doc["series_id"],
                g0["event"],
                g0["stage"],
                league_of(g0["event"]),
                g0["scheduled_start"],
                best_of,
                all(g["valid"] for g in games),
                None,
            )
        )
        for g in games:
            gid = g["game_id"]
            side = {t["side"]: t["team_id"] for t in g["teams"]}
            for t in g["teams"]:
                teams[t["team_id"]] = t["name"]
            picks = [d for d in g["draft"] if d["kind"] == "pick"]
            fp = picks[0]["team_id"] if picks else None
            rows["games"].append(
                (
                    gid,
                    g["series_id"],
                    g["session"],
                    g["game_number"],
                    g["patch"],
                    g["started_at"] or None,
                    side.get("blue"),
                    side.get("red"),
                    fp,
                    g["winner_team_id"],
                    g["valid"],
                    g["clock_method"],
                )
            )
            for p in g["participants"]:
                rows["participants"].append(
                    (
                        gid,
                        p["team_id"],
                        p["player_id"],
                        p["name"],
                        p["champion_id"],
                        p["champion_name"],
                        p["side"],
                        None,
                        None,
                    )
                )
            for d in g["draft"]:
                rows["draft_actions"].append(
                    (gid, d["seq"], d["kind"], d["team_id"], d["champion_id"], d["champion_name"])
                )
            for pid, tr in g["tracks"].items():
                rows["tracks"].append((gid, pid, [p[0] for p in tr], [p[1] for p in tr], [p[2] for p in tr]))
            for pid, s in g["networth"].items():
                rows["networth"].extend((gid, pid, t, int(nw)) for t, nw in s)
            for k in g["kills"]:
                rows["kills"].append(
                    (gid, k["t"], k["killer"], k["victim"], k["killer_team"], k["assists"], k["x"], k["y"])
                )
            for o in g["objectives"]:
                rows["objectives"].append((gid, o["t"], o["kind"], o["team"], o["player"], o["x"], o["y"]))
            for tw in g["towers"]:
                rows["towers"].append((gid, tw["t"], tw["tower"], tw["owner"], tw["lane"], tw["team"]))
            for it in g["items"]:
                rows["items"].append((gid, it["t"], it["player"], it["item"]))
    rows["teams"] = list(teams.items())
    for table, data in rows.items():
        if not data:
            continue
        _bulk(con, table, data)
    _mark_fearless(con)
    con.execute("""CREATE VIEW v_valid_games AS SELECT g.*, s.event, s.league, s.stage, s.best_of, s.fearless,
                   s.scheduled_start FROM games g JOIN series s USING (series_id) WHERE g.valid""")
    con.execute("""CREATE VIEW v_team_games AS SELECT p.game_id, p.team_id, any_value(p.side) AS side
                   FROM participants p GROUP BY 1, 2""")
    counts = {t: con.execute(f"SELECT count(*) FROM {t}").fetchone()[0] for t in rows}
    con.close()
    print("load:", counts)


def _bulk(con, table, data):
    # executemany is slow in DuckDB; write a temp NDJSON (gitignored cache) and read_json it instead.
    cols = [c[0] for c in con.execute(f"DESCRIBE {table}").fetchall()]
    tmp = cache_dir() / f"_load_{table}.ndjson"
    with open(tmp, "wb") as f:
        for r in data:
            f.write(orjson.dumps(dict(zip(cols, r))))
            f.write(b"\n")
    con.execute(
        f"INSERT INTO {table} SELECT * FROM read_json('{tmp.as_posix()}', format='newline_delimited', "
        f"columns={_columns(con, table)})"
    )
    tmp.unlink()


def _columns(con, table) -> str:
    desc = con.execute(f"DESCRIBE {table}").fetchall()
    return "{" + ",".join(f"'{c[0]}': '{c[1]}'" for c in desc) + "}"


def _mark_fearless(con):
    """Fearless = best_of >= 3 and no champion picked twice across the series' valid games."""
    con.execute("""
      UPDATE series SET fearless = q.fearless FROM (
        SELECT g.series_id, count(*) = count(DISTINCT d.champion_id) AS fearless
        FROM draft_actions d JOIN games g USING (game_id)
        WHERE d.kind = 'pick' AND g.valid GROUP BY 1) q
      WHERE series.series_id = q.series_id AND series.best_of >= 3""")
    con.execute("UPDATE series SET fearless = false WHERE fearless IS NULL")

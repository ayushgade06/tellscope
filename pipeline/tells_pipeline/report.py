"""Aggregate-only data-quality report + density render for zone calibration (no raw data leaves the cache)."""

import json
import struct
import zlib
from pathlib import Path

import numpy as np

from . import geometry as geo
from .load import connect


def _png(path: Path, rgb: np.ndarray):
    h, w, _ = rgb.shape
    raw = b"".join(b"\x00" + rgb[y].astype(np.uint8).tobytes() for y in range(h))

    def chunk(tag, data):
        return (
            struct.pack(">I", len(data)) + tag + data + struct.pack(">I", zlib.crc32(tag + data) & 0xFFFFFFFF)
        )

    path.write_bytes(
        b"\x89PNG\r\n\x1a\n"
        + chunk(b"IHDR", struct.pack(">IIBBBBB", w, h, 8, 2, 0, 0, 0))
        + chunk(b"IDAT", zlib.compress(raw, 6))
        + chunk(b"IEND", b"")
    )


def density_grid(n=200, side=None, mirror=False, t_range=(60, 900)):
    """Aggregated 2D histogram of all player positions (optionally one side, mirrored to own perspective)."""
    con = connect(read_only=True)
    q = """SELECT p.side, t.u, t.v FROM tracks t JOIN participants p USING (game_id, player_id)"""
    grid = np.zeros((n, n))
    i0, i1 = t_range[0] // geo.STEP, t_range[1] // geo.STEP
    for s, us, vs in con.execute(q).fetchall():
        if side and s != side:
            continue
        for u, v in zip(us[i0:i1], vs[i0:i1]):
            if u is None:
                continue
            if mirror:
                u, v = geo.own(u, v, s)
            x, y = int(min(max(u, 0), 0.999) * n), int(min(max(v, 0), 0.999) * n)
            grid[y, x] += 1
    con.close()
    return grid


ZONE_COLORS = {
    "OB": (40, 80, 160),
    "EB": (160, 60, 40),
    "TL": (90, 90, 90),
    "ML": (110, 110, 110),
    "BL": (90, 90, 90),
    "RT": (30, 110, 140),
    "RB": (30, 140, 110),
    "JT": (40, 70, 40),
    "JB": (60, 90, 40),
    "XT": (80, 40, 40),
    "XB": (90, 50, 30),
}


def density_png(out: Path, n=300):
    grid = density_grid(n, mirror=True)
    img = np.zeros((n, n, 3))
    for y in range(n):
        for x in range(n):
            img[y, x] = ZONE_COLORS[geo.zone((x + 0.5) / n, (y + 0.5) / n)]
    d = np.log1p(grid)
    d = d / d.max()
    img = img * 0.55 + (d[..., None] * np.array([255, 240, 120]))
    img = np.clip(img, 0, 255)[::-1]  # v up
    out.parent.mkdir(parents=True, exist_ok=True)
    _png(out, img)
    print("wrote", out)


def print_report():
    con = connect(read_only=True)
    q = lambda s: con.execute(s).fetchall()
    rep = {
        "games_total": q("SELECT count(*) FROM games")[0][0],
        "games_valid": q("SELECT count(*) FROM games WHERE valid")[0][0],
        "series_fearless_by_event": q("""SELECT event, count(*) FILTER (WHERE fearless), count(*) FILTER (WHERE best_of>=3),
                                          count(*) FROM series GROUP BY 1 ORDER BY 1"""),
        "first_pick_red_share": q(
            """SELECT avg((first_pick_team_id = red_team_id)::INT) FROM games WHERE valid"""
        )[0][0],
        "draft_actions_per_game": q("""SELECT n, count(*) FROM (SELECT game_id, count(*) n FROM draft_actions GROUP BY 1)
                                       GROUP BY 1 ORDER BY 1"""),
        "participants_per_game": q("""SELECT n, count(*) FROM (SELECT game_id, count(*) n FROM participants GROUP BY 1)
                                      GROUP BY 1 ORDER BY 1"""),
        "draft_order_patterns": q("""SELECT pat, count(*) FROM (
            SELECT d.game_id, string_agg(CASE WHEN d.team_id = g.first_pick_team_id THEN 'F' ELSE 'S' END ||
                   CASE WHEN d.kind='ban' THEN 'b' ELSE 'p' END, '' ORDER BY seq) pat
            FROM draft_actions d JOIN games g USING (game_id) GROUP BY 1) GROUP BY 1 ORDER BY 2 DESC LIMIT 5"""),
        "tracks_gap_share_0_360": q(
            """SELECT avg(list_count(list_filter(gap[1:73], lambda x: x)) / 73.0) FROM tracks"""
        )[0][0],
        "roles_assigned": q("SELECT role, count(*) FROM participants GROUP BY 1 ORDER BY 1"),
    }
    try:
        feats = q("SELECT features FROM team_game_features")
        rep["feature_coverage"] = _coverage([json.loads(f[0]) for f in feats])
        rep["archetypes"] = q("SELECT archetype, count(*) FROM champion_archetypes GROUP BY 1")
    except Exception as exc:  # noqa: BLE001 - features not built yet
        rep["feature_coverage"] = f"n/a ({exc.__class__.__name__})"
    con.close()
    print(json.dumps(rep, indent=1, default=str))
    return rep


def _coverage(rows):
    keys = rows[0].keys() if rows else []
    out = {}
    for k in keys:
        vals = [r[k] for r in rows]
        nn = [v for v in vals if v is not None]
        cov = round(len(nn) / len(vals), 3)
        dist = {}
        if nn and isinstance(nn[0], (str, bool)):
            for v in nn:
                dist[str(v)] = dist.get(str(v), 0) + 1
        elif nn and isinstance(nn[0], (int, float)):
            dist = {"median": float(np.median(nn))}
        out[k] = {"coverage": cov, "dist": dist}
    return out

"""Map geometry: normalization, own-perspective mirror, zone lookup, resampling."""

import bisect
import json
import math
from functools import cache
from pathlib import Path

CONFIG = Path(__file__).resolve().parents[1] / "config"
STEP = 5  # seconds
GAP = 10.0  # samples further apart than this are a gap

DEFAULT_BOUNDS = {"min": {"x": 0.0, "y": -300.0}, "max": {"x": 15000.0, "y": 14700.0}}


@cache
def zones() -> dict:
    return json.loads((CONFIG / "zones.json").read_text())


def normalize(x: float, y: float, bounds: dict | None) -> tuple[float, float]:
    b = bounds or DEFAULT_BOUNDS
    w = b["max"]["x"] - b["min"]["x"]
    h = b["max"]["y"] - b["min"]["y"]
    return (x - b["min"]["x"]) / w, (y - b["min"]["y"]) / h


def own(u: float, v: float, side: str) -> tuple[float, float]:
    """Own-perspective transform: red side is reflected across the anti-diagonal so the own base is
    bottom-left and the top lane stays the top lane (see DECISIONS.md)."""
    return (1 - v, 1 - u) if side == "red" else (u, v)


def _seg_dist(px, py, ax, ay, bx, by) -> float:
    dx, dy = bx - ax, by - ay
    t = max(0.0, min(1.0, ((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy)))
    return math.hypot(px - (ax + t * dx), py - (ay + t * dy))


def lane_dist(u: float, v: float, lane: str) -> float:
    pts = zones()["lanes"][lane]
    return min(_seg_dist(u, v, *pts[i], *pts[i + 1]) for i in range(len(pts) - 1))


def zone(u: float, v: float) -> str:
    """Zone code in OWN perspective (apply own() first).
    OB/EB bases, TL/ML/BL lanes, RT/RB river, JT/JB own jungle top/bot, XT/XB enemy jungle top/bot."""
    z = zones()
    if math.hypot(u, v) < z["baseRadius"]:
        return "OB"
    if math.hypot(1 - u, 1 - v) < z["baseRadius"]:
        return "EB"
    best = min(("top", "mid", "bot"), key=lambda ln: lane_dist(u, v, ln))
    if lane_dist(u, v, best) < z["laneHalfWidth"]:
        return {"top": "TL", "mid": "ML", "bot": "BL"}[best]
    if abs(u + v - 1) / math.sqrt(2) < z["riverHalfWidth"]:
        return "RT" if v > u else "RB"
    top_side = v > u
    if u + v < 1:
        return "JT" if top_side else "JB"
    return "XT" if top_side else "XB"


LANE_OF_ZONE = {"TL": "top", "ML": "mid", "BL": "bot"}


def resample(samples: dict[float, tuple[float, float]], t_max: int) -> list[tuple[float, float, bool]]:
    """Linear interpolation on a STEP grid 0..t_max. Returns (x, y, gap) per step; gap=True when the
    surrounding real samples are more than GAP seconds apart (or the grid point is outside them)."""
    ts = sorted(t for t in samples if t >= -30)
    if not ts:
        return []
    out = []
    for g in range(0, t_max + 1, STEP):
        i = bisect.bisect_left(ts, g)
        if i < len(ts) and ts[i] == g:
            x, y = samples[g]
            out.append((x, y, False))
        elif i == 0:
            x, y = samples[ts[0]]
            out.append((x, y, ts[0] - g > GAP))
        elif i == len(ts):
            x, y = samples[ts[-1]]
            out.append((x, y, g - ts[-1] > GAP))
        else:
            a, b = ts[i - 1], ts[i]
            f = (g - a) / (b - a)
            (ax, ay), (bx, by) = samples[a], samples[b]
            out.append((ax + f * (bx - ax), ay + f * (by - ay), b - a > GAP))
    return out

"""Role inference (GRID's roles[] is empty in LoL feeds).

Per team-game: each player's early (1:30-8:00) zone occupancy (own perspective) and 8:00 net worth are
scored against the five roles; the best of the 120 assignments wins. Across games, a player's modal role
overrides a weak per-game read (pro players rarely change role)."""

import itertools
from collections import Counter, defaultdict

from . import geometry as geo

ROLES = ("TOP", "JGL", "MID", "BOT", "SUP")
WIN = (90 // geo.STEP, 480 // geo.STEP)
JUNGLE = {"JT", "JB", "XT", "XB", "RT", "RB"}


def occupancy(track_own: list[tuple[float | None, float | None, bool]]) -> dict[str, float]:
    """Fraction of real (non-gap) samples per lane/jungle in the role window. track_own is own-perspective."""
    c = Counter()
    n = 0
    for u, v, gap in track_own[WIN[0] : WIN[1] + 1]:
        if gap or u is None:
            continue
        z = geo.zone(u, v)
        n += 1
        if z in JUNGLE:
            c["jungle"] += 1
        elif z in geo.LANE_OF_ZONE:
            c[geo.LANE_OF_ZONE[z]] += 1
    return (
        {k: c[k] / n for k in ("jungle", "top", "mid", "bot")}
        if n
        else {k: 0.0 for k in ("jungle", "top", "mid", "bot")}
    )


def assign_game(players: list[dict]) -> dict[str, tuple[str, float]]:
    """players: [{player_id, occ: occupancy dict, gold: number|None}] (5 of one team).
    Returns {player_id: (role, confidence)}."""
    if not 1 <= len(players) <= len(ROLES):
        raise ValueError(f"expected 1 to {len(ROLES)} players, got {len(players)}")
    golds = [p["gold"] or 0 for p in players]
    lo, hi = min(golds), max(golds)
    g = {p["player_id"]: ((p["gold"] or 0) - lo) / (hi - lo) if hi > lo else 0.5 for p in players}

    def fit(p, role):
        o = p["occ"]
        return {
            "TOP": o["top"],
            "JGL": o["jungle"],
            "MID": o["mid"],
            "BOT": o["bot"] + 0.35 * g[p["player_id"]],
            "SUP": o["bot"] + 0.35 * (1 - g[p["player_id"]]),
        }[role]

    best, best_score = ROLES, -1.0
    for perm in itertools.permutations(ROLES, len(players)):
        s = sum(fit(p, r) for p, r in zip(players, perm))
        if s > best_score:
            best, best_score = perm, s
    return {p["player_id"]: (r, round(min(1.0, fit(p, r)), 3)) for p, r in zip(players, best)}


def finalize(per_game: dict[tuple[str, str], dict[str, tuple[str, float]]]) -> dict[tuple[str, str], dict]:
    """per_game: {(game_id, team_id): {player_id: (role, conf)}} -> same shape, modal-role corrected."""
    votes = defaultdict(Counter)
    for assign in per_game.values():
        for pid, (role, conf) in assign.items():
            votes[pid][role] += 1
    modal = {pid: c.most_common(1)[0] for pid, c in votes.items()}
    out = {}
    for key, assign in per_game.items():
        proposal = {}
        for pid, (role, conf) in assign.items():
            m_role, m_n = modal[pid]
            share = m_n / sum(votes[pid].values())
            proposal[pid] = (m_role, round(share, 3)) if share >= 0.7 and conf < 0.6 else (role, conf)
        if len({r for r, _ in proposal.values()}) == len(proposal):
            out[key] = proposal
        else:
            out[key] = assign
    return out

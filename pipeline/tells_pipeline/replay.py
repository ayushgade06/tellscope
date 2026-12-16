"""Replay a GRID LoL feed into per-game raw facts.

Handles: multiple feed sessions (sequenceNumber restarts at grid-started-feed), rolled-back games
(series-!started-game), reversed purchases (player-!purchased-item), partial seriesState merged by id
(absence never means deletion). Game time comes from one place: GameClock.t().
"""

from datetime import datetime

MAX_T = 1200  # seconds of early game we keep positions for


def _ts(s: str) -> float:
    return datetime.fromisoformat(s).timestamp()


class GameClock:
    """Game seconds from the state's clock.currentSeconds, advanced by wall time between updates
    (capped, and frozen while the game is paused)."""

    CAP = 5.0

    def __init__(self):
        self.value: float | None = None
        self.wall = 0.0
        self.paused = False

    def update(self, game_state: dict, wall: float):
        clk = game_state.get("clock")
        if clk and clk.get("currentSeconds") is not None:
            v = float(clk["currentSeconds"])
            if v != self.value:
                self.value, self.wall = v, wall
        if "paused" in game_state:
            self.paused = bool(game_state["paused"])

    def t(self, wall: float) -> float | None:
        if self.value is None:
            return None
        if self.paused:
            return self.value
        return self.value + min(max(wall - self.wall, 0.0), self.CAP)


def _new_game(gid: str, session: int) -> dict:
    return {
        "game_id": gid,
        "session": session,
        "map_bounds": None,
        "draft": {},
        "positions": {},
        "networth": {},
        "kills": [],
        "objectives": [],
        "towers": [],
        "items": [],
        "first_t": None,
    }


def _tower_meta(tower_id: str):
    # e.g. "red-turret-bot-1" -> owner red, lane bot
    parts = tower_id.split("-")
    owner = parts[0] if parts and parts[0] in ("blue", "red") else None
    lane = next((p for p in parts if p in ("top", "mid", "bot", "nexus", "base")), None)
    return owner, lane


def _player_pos(side_obj: dict):
    st = (side_obj or {}).get("state") or {}
    pos = (st.get("game") or {}).get("position") or st.get("position")
    return (pos["x"], pos["y"]) if pos else (None, None)


def replay_series(envelopes) -> dict:
    """Returns {"sessions": n, "games": {game_id: facts}, "rolled_back": [...], "valid": {session: bool}}."""
    session = 0
    games: dict[str, dict] = {}
    clocks: dict[str, GameClock] = {}
    rolled_back: set[str] = set()
    valid: dict[int, bool] = {}
    current_game: str | None = None

    for env in envelopes:
        wall = _ts(env["occurredAt"])
        for e in env.get("events") or []:
            etype = e.get("type", "")
            if etype == "grid-started-feed":
                session += 1
                current_game = None
            if session == 0:
                session = 1
            ss = e.get("seriesState") or {}
            if "valid" in ss:
                valid[session] = bool(ss["valid"])

            # --- merge partial game states by id
            for g in ss.get("games") or []:
                gid = g.get("id")
                if not gid:
                    continue
                key = f"{session}:{gid}"
                game = games.get(key)
                if game is None:
                    game = games[key] = _new_game(gid, session)
                    clocks[key] = GameClock()
                clk = clocks[key]
                clk.update(g, wall)
                if g.get("map", {}).get("bounds"):
                    game["map_bounds"] = g["map"]["bounds"]
                for da in g.get("draftActions") or []:
                    game["draft"][da["id"]] = da
                t = clk.t(wall)
                if t is None or t > MAX_T:
                    continue
                for tm in g.get("teams") or []:
                    for p in tm.get("players") or []:
                        pid = p.get("id")
                        if not pid:
                            continue
                        if p.get("position"):
                            game["positions"].setdefault(pid, {})[round(t, 1)] = (
                                p["position"]["x"],
                                p["position"]["y"],
                            )
                        if p.get("netWorth") is not None:
                            game["networth"].setdefault(pid, {})[round(t, 1)] = p["netWorth"]

            target = e.get("target") or {}
            actor = e.get("actor") or {}
            if etype == "series-started-game":
                current_game = f"{session}:{target.get('id')}"
            elif etype == "series-!started-game":
                rolled_back.add(f"{session}:{target.get('id')}")
                continue

            if current_game not in games:
                continue
            game = games[current_game]
            t = clocks[current_game].t(wall)
            if t is None:
                continue
            ast = actor.get("state") or {}

            if etype == "player-killed-player":
                delta = (actor.get("stateDelta") or {}).get("game") or {}
                assists = [
                    a["playerId"] for a in delta.get("killAssistsReceivedFromPlayer") or [] if "playerId" in a
                ]
                vx, vy = _player_pos(target)
                if vx is None:
                    vx, vy = _player_pos(actor)
                game["kills"].append(
                    {
                        "t": t,
                        "killer": actor.get("id"),
                        "victim": target.get("id"),
                        "killer_team": ast.get("teamId"),
                        "assists": assists,
                        "x": vx,
                        "y": vy,
                    }
                )
            elif etype.startswith("player-killed-") and etype.endswith("NPC"):
                x, y = _player_pos(actor)
                game["objectives"].append(
                    {
                        "t": t,
                        "kind": target.get("id"),
                        "team": ast.get("teamId"),
                        "player": actor.get("id"),
                        "x": x,
                        "y": y,
                    }
                )
            elif etype.endswith("-destroyed-tower"):
                owner, lane = _tower_meta(target.get("id", ""))
                team = ast.get("teamId") if actor.get("type") == "player" else actor.get("id")
                game["towers"].append(
                    {"t": t, "tower": target.get("id"), "owner": owner, "lane": lane, "team": team}
                )
            elif etype == "player-purchased-item":
                name = (target.get("state") or {}).get("name") or target.get("id")
                game["items"].append({"t": t, "player": actor.get("id"), "item": name})
            elif etype == "player-!purchased-item":
                name = (target.get("state") or {}).get("name") or target.get("id")
                for i in range(len(game["items"]) - 1, -1, -1):
                    it = game["items"][i]
                    if it["player"] == actor.get("id") and it["item"] == name:
                        del game["items"][i]
                        break

    for key in rolled_back:
        games.pop(key, None)
    return {"sessions": max(session, 1), "games": games, "rolled_back": sorted(rolled_back), "valid": valid}

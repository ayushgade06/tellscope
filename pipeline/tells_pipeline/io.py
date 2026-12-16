"""Streaming access to the GRID starter repo (never copies data into the project)."""

import csv
import os
from collections import defaultdict
from compression import zstd
from pathlib import Path

import orjson

# Default: the GRID starter repo cloned next to this repo.
DEFAULT_DATA_DIR = Path(__file__).resolve().parents[2].parent / "stl-hackathon-2026-grid-starter"


def data_dir() -> Path:
    return Path(os.environ.get("STL_DATA_DIR", DEFAULT_DATA_DIR))


def cache_dir() -> Path:
    d = Path(os.environ.get("TELLS_CACHE_DIR", Path(__file__).resolve().parents[1] / ".cache"))
    d.mkdir(parents=True, exist_ok=True)
    return d


def read_envelopes(path: Path):
    with zstd.open(path, "rt", encoding="utf-8") as f:
        for line in f:
            if line.strip():
                yield orjson.loads(line)


def _csv(path: Path, title: str = "lol") -> list[dict]:
    with open(path, newline="", encoding="utf-8") as f:
        return [r for r in csv.DictReader(f) if r.get("title", title) == title]


def load_index(root: Path | None = None) -> dict:
    """series.csv + meta/*.csv, LoL only, keyed for joins."""
    root = root or data_dir()
    series = {r["series_id"]: r for r in _csv(root / "lol" / "series.csv")}
    games = defaultdict(list)
    for r in _csv(root / "meta" / "games.csv"):
        games[r["series_id"]].append(r)
    rosters = defaultdict(list)
    for r in _csv(root / "meta" / "rosters.csv"):
        rosters[r["game_id"]].append(r)
    return {
        "series": series,
        "games": games,
        "rosters": rosters,
        "teams": {r["team_id"]: r for r in _csv(root / "meta" / "teams.csv")},
        "players": {r["player_id"]: r for r in _csv(root / "meta" / "players.csv")},
        "characters": {r["character_id"]: r for r in _csv(root / "meta" / "characters.csv")},
        "tournaments": _csv(root / "meta" / "tournaments.csv"),
    }

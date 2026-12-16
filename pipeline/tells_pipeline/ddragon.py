"""Riot Data Dragon champion keys (external data, disclosed in README/Methodology). Cached in .cache/."""

import json
import re
import urllib.request

from .io import cache_dir

BASE = "https://ddragon.leagueoflegends.com"


def _get(url: str):
    with urllib.request.urlopen(
        urllib.request.Request(url, headers={"User-Agent": "tellscope-pipeline"}), timeout=30
    ) as r:
        return json.loads(r.read())


def _norm(s: str) -> str:
    return re.sub(r"[^a-z0-9]", "", s.lower())


def champion_keys(names: list[str]) -> tuple[str | None, dict[str, str | None]]:
    """Map GRID champion display names -> Data Dragon ids (e.g. Wukong -> MonkeyKing). Unmatched -> None."""
    cache = cache_dir() / "ddragon.json"
    try:
        if cache.exists():
            data = json.loads(cache.read_text())
        else:
            version = _get(f"{BASE}/api/versions.json")[0]
            champs = _get(f"{BASE}/cdn/{version}/data/en_US/champion.json")["data"]
            data = {"version": version, "champions": {c["name"]: c["id"] for c in champs.values()}}
            cache.write_text(json.dumps(data))
    except OSError as exc:  # offline: fall back to initials in the UI
        print("ddragon unavailable:", exc)
        return None, {n: None for n in names}
    by_norm = {_norm(k): v for k, v in data["champions"].items()}
    by_norm.update({_norm(v): v for v in data["champions"].values()})
    return data["version"], {n: by_norm.get(_norm(n)) for n in names}

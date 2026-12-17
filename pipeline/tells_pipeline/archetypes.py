"""Data-derived jungler archetypes: seeded k-means (k=3, k-means++, 50 restarts) on per-champion medians/rates,
named by rules on the centroids."""

import numpy as np

MIN_GAMES = 8
FEATURES = ("gankT", "invade", "scuttle", "kp", "grubsFirst")


def champion_profiles(rows) -> dict[str, np.ndarray]:
    """rows: [(champion_id, features dict)] for junglers -> {champion: vector}, champions with >= MIN_GAMES."""
    by = {}
    for champ, f in rows:
        by.setdefault(champ, []).append(f)
    out = {}
    for champ, fs in by.items():
        if len(fs) < MIN_GAMES:
            continue
        gank = [f["jgFirstGankT"] for f in fs if f.get("jgFirstGankT") is not None]
        out[champ] = np.array(
            [
                np.median(gank) if gank else 420.0,
                np.mean([bool(f.get("lvl1Invade")) for f in fs]),
                np.mean([f.get("firstScuttleSide") not in (None, "none") for f in fs]),
                np.median([f.get("jgKpPre10") or 0 for f in fs]),
                np.mean([f.get("firstEpic") == "grubs" for f in fs]),
            ],
            dtype=float,
        )
    return out


def kmeans(x: np.ndarray, k=3, seed=7, restarts=50, iters=100):
    rng = np.random.default_rng(seed)
    best = (np.inf, None, None)
    for _ in range(restarts):
        c = [x[rng.integers(len(x))]]
        for _ in range(1, k):  # k-means++ init
            d = np.min([((x - ci) ** 2).sum(1) for ci in c], axis=0)
            total = d.sum()  # 0 when every point already sits on a centroid
            c.append(x[rng.choice(len(x), p=d / total if total else None)])
        c = np.array(c)
        for _ in range(iters):
            lab = np.argmin(((x[:, None] - c[None]) ** 2).sum(-1), axis=1)
            new = np.array([x[lab == j].mean(0) if (lab == j).any() else c[j] for j in range(k)])
            if np.allclose(new, c):
                break
            c = new
        inertia = ((x - c[lab]) ** 2).sum()
        if inertia < best[0] - 1e-9:
            best = (inertia, lab, c)
    return best[1], best[2]


def name_clusters(centroids_z: np.ndarray) -> list[str]:
    """Rules on z-scored centroids: lowest gank time + highest KP -> Early Skirmisher; highest objective-first
    rates -> Objective Control; else Farm & Scale."""
    k = len(centroids_z)
    skirm = int(np.argmax(-centroids_z[:, 0] + centroids_z[:, 3]))
    rest = [j for j in range(k) if j != skirm]
    obj = max(rest, key=lambda j: centroids_z[j, 2] + centroids_z[j, 4])
    names = ["Farm & Scale"] * k
    names[skirm] = "Early Skirmisher"
    names[obj] = "Objective Control"
    return names


def archetypes(rows) -> dict[str, dict]:
    prof = champion_profiles(rows)
    champs = sorted(prof)
    if len(champs) < 3:
        return {}
    x = np.array([prof[c] for c in champs])
    mu, sd = x.mean(0), x.std(0)
    sd[sd == 0] = 1
    z = np.clip((x - mu) / sd, -1.5, 1.5)  # outlier champions must not get their own cluster
    lab, cz = kmeans(z)
    names = name_clusters(cz)
    return {
        c: {
            "archetype": names[lab[i]],
            "distance": float(np.linalg.norm(z[i] - cz[lab[i]])),
            "profile": dict(zip(FEATURES, map(float, prof[c]))),
        }
        for i, c in enumerate(champs)
    }

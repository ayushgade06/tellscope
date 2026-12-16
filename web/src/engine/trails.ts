// Trail geometry (pure): decode exported int pairs, medoid "most likely" path.
export type Pt = [number, number];

/** Decode [x0,y0,x1,y1,...] on a 0..1000 scale into points in [0,1]. */
export function decodeTrail(xy: (number | null)[]): Pt[] {
  const out: Pt[] = [];
  for (let i = 0; i + 1 < xy.length; i += 2) {
    const x = xy[i], y = xy[i + 1];
    if (x == null || y == null) break;
    out.push([x / 1000, y / 1000]);
  }
  return out;
}

export function trailDistance(a: Pt[], b: Pt[]): number {
  const n = Math.min(a.length, b.length);
  if (!n) return Infinity;
  let s = 0;
  for (let i = 0; i < n; i++) s += Math.hypot(a[i][0] - b[i][0], a[i][1] - b[i][1]);
  return s / n;
}

/** Medoid: the trail with the smallest mean distance to all others. Ties break on index (deterministic). */
export function medoidIndex(trails: Pt[][]): number {
  if (!trails.length) return -1;
  let best = 0, bv = Infinity;
  for (let i = 0; i < trails.length; i++) {
    let s = 0;
    for (let j = 0; j < trails.length; j++) if (i !== j) s += trailDistance(trails[i], trails[j]);
    if (s < bv - 1e-12) { bv = s; best = i; }
  }
  return best;
}

/** Resample a 5 s trail to a given time (linear). */
export function pointAt(trail: Pt[], t: number, step = 5): Pt | null {
  if (!trail.length) return null;
  const i = t / step;
  const a = Math.floor(i);
  if (a >= trail.length - 1) return trail[trail.length - 1];
  if (a < 0) return trail[0];
  const f = i - a;
  return [trail[a][0] + f * (trail[a + 1][0] - trail[a][0]), trail[a][1] + f * (trail[a + 1][1] - trail[a][1])];
}

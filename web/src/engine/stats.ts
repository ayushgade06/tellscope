import type { Confidence } from './types';

/** Beta-binomial shrinkage toward a prior rate: (k + κ·prior) / (n + κ). */
export function shrinkRate(k: number, n: number, prior: number, kappa: number): number {
  return (k + kappa * prior) / (n + kappa);
}

/** Dirichlet posterior mean: counts shrunk toward a prior distribution with strength κ. */
export function shrinkDist(counts: Record<string, number>, prior: Record<string, number>, kappa: number): Record<string, number> {
  const keys = new Set([...Object.keys(counts), ...Object.keys(prior)]);
  const n = Object.values(counts).reduce((a, b) => a + b, 0);
  const out: Record<string, number> = {};
  for (const k of keys) out[k] = ((counts[k] ?? 0) + kappa * (prior[k] ?? 0)) / (n + kappa);
  return out;
}

/** Laplace-smoothed distribution over known categories (Dirichlet α). */
export function smoothDist(counts: Record<string, number>, categories: string[], alpha = 1): Record<string, number> {
  const n = categories.reduce((a, c) => a + (counts[c] ?? 0), 0);
  const out: Record<string, number> = {};
  for (const c of categories) out[c] = ((counts[c] ?? 0) + alpha) / (n + alpha * categories.length);
  return out;
}

/** One-sample z of a team rate against a league rate. */
export function zScore(pTeam: number, pLeague: number, n: number): number {
  const p0 = Math.min(Math.max(pLeague, 0.01), 0.99);
  return n > 0 ? (pTeam - p0) / Math.sqrt((p0 * (1 - p0)) / n) : 0;
}

export function confidence(n: number, z: number): Confidence {
  const a = Math.abs(z);
  if (n >= 10 && a >= 2.5) return 'high';
  if (n >= 6 && a >= 1.5) return 'medium';
  return 'low';
}

export const HALF_LIFE_DAYS = 120;
export function recencyWeight(ageDays: number, halfLife = HALF_LIFE_DAYS): number {
  return Math.pow(0.5, Math.max(0, ageDays) / halfLife);
}

export function daysBetween(a: string, b: string): number {
  return (Date.parse(b) - Date.parse(a)) / 86_400_000;
}

export function countBy<T>(xs: T[], key: (x: T) => string | null | undefined): Record<string, number> {
  const out: Record<string, number> = {};
  for (const x of xs) {
    const k = key(x);
    if (k != null) out[k] = (out[k] ?? 0) + 1;
  }
  return out;
}

export function entropy(dist: Record<string, number>): number {
  let h = 0;
  for (const p of Object.values(dist)) if (p > 0) h -= p * Math.log(p);
  return h;
}

/** Seeded PRNG (mulberry32) for deterministic bootstrap. */
export function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function argmax(d: Record<string, number>): string | null {
  let best: string | null = null;
  let bv = -Infinity;
  for (const [k, v] of Object.entries(d)) if (v > bv) { bv = v; best = k; }
  return best;
}

export const pct = (x: number) => `${Math.round(x * 100)}%`;

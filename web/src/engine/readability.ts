import type { TeamGame } from './context';
import { PLAN_CATEGORIES, PLAN_FEATURES } from './planRead';
import { countBy, entropy, smoothDist } from './stats';
import type { PlanFeature } from './types';

export interface Readability { feature: PlanFeature; index: number; n: number; team: Record<string, number>; league: Record<string, number> }

/** Readability = 1 − H(p_team) / log K: 1 means the team does the same thing every game. */
export function readability(team: TeamGame[], league: TeamGame[]): { composite: number; features: Readability[] } {
  const features = PLAN_FEATURES.map((f) => {
    const cats = PLAN_CATEGORIES[f];
    const val = (t: TeamGame) => { const v = t.us.features[f]; return v == null ? null : String(v); };
    const tv = team.filter((t) => val(t) != null && cats.includes(val(t)!));
    const lv = league.filter((t) => val(t) != null && cats.includes(val(t)!));
    const pTeam = smoothDist(countBy(tv, val), cats, 0.5);
    return { feature: f, index: 1 - entropy(pTeam) / Math.log(cats.length), n: tv.length, team: pTeam, league: smoothDist(countBy(lv, val), cats, 0.5) };
  });
  return { composite: features.reduce((a, f) => a + f.index, 0) / features.length, features };
}

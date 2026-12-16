import type { TeamGame } from './context';
import { playerOf } from './context';
import { countBy, shrinkDist, smoothDist } from './stats';
import type { EvidenceLevel, PlanFeature, PlanPrediction, TeamGameFeatures } from './types';

export const PLAN_CATEGORIES: Record<PlanFeature, string[]> = {
  jgStartSide: ['top', 'bot'],
  jgFirstGankLane: ['top', 'mid', 'bot', 'none'],
  firstEpic: ['grubs', 'drake', 'herald', 'none'],
  lvl1Shape: ['invade', 'river_cover', 'default'],
  firstScuttleSide: ['top', 'bot', 'none'],
};
export const PLAN_FEATURES = Object.keys(PLAN_CATEGORIES) as PlanFeature[];

export interface Kappas { team: number; archetype: number; champion: number }
export const DEFAULT_KAPPAS: Kappas = { team: 6, archetype: 4, champion: 3 };

export interface PlanContext {
  team: TeamGame[]; // the opponent's games (already filtered: window, side, game number...)
  league: TeamGame[]; // league population in the same window
  jungler?: string | null; // locked jungle champion
  archetypeOf: (championId: string) => string | null;
  kappas?: Kappas;
}

const jgChamp = (t: TeamGame) => playerOf(t.us, 'JGL')?.championId ?? null;
const valueOf = (f: TeamGameFeatures, k: PlanFeature) => (f[k] == null ? null : String(f[k]));

export interface PlanCounts {
  feature: PlanFeature; cats: string[]; jungler: boolean; archetype: boolean;
  league: Record<string, number>; team: Record<string, number>; arch: Record<string, number>; champ: Record<string, number>;
  n: { league: number; team: number; arch: number; champ: number };
  source: { level: EvidenceLevel['level']; ids: string[] };
}

/** Count step: the expensive part (filters games). Separated so the backtest can tune κ on cached counts. */
export function planCounts(feature: PlanFeature, ctx: PlanContext): PlanCounts {
  const cats = PLAN_CATEGORIES[feature];
  const val = (t: TeamGame) => valueOf(t.us.features, feature);
  const has = (xs: TeamGame[]) => xs.filter((t) => val(t) != null && cats.includes(val(t)!));
  const league = has(ctx.league);
  const team = has(ctx.team);
  const arch = ctx.jungler ? ctx.archetypeOf(ctx.jungler) : null;
  const archGames = arch ? team.filter((t) => { const c = jgChamp(t); return c != null && ctx.archetypeOf(c) === arch; }) : [];
  const champGames = ctx.jungler ? team.filter((t) => jgChamp(t) === ctx.jungler) : [];
  const levels: [EvidenceLevel['level'], TeamGame[]][] = [['champion', champGames], ['archetype', archGames], ['team', team]];
  const [level, src] = levels.find(([, g]) => g.length >= 1) ?? ['league', []];
  return {
    feature, cats, jungler: !!ctx.jungler, archetype: !!arch,
    league: countBy(league, val), team: countBy(team, val), arch: countBy(archGames, val), champ: countBy(champGames, val),
    n: { league: league.length, team: team.length, arch: archGames.length, champ: champGames.length },
    source: { level, ids: src.map((t) => t.game.gameId) },
  };
}

/** Hierarchical shrinkage: league -> team (κ_T) -> jungler archetype (κ_A) -> jungler champion (κ_C). */
export function planFromCounts(c: PlanCounts, kap: Kappas = DEFAULT_KAPPAS): PlanPrediction {
  const pL = smoothDist(c.league, c.cats, 1);
  const pT = shrinkDist(c.team, pL, kap.team);
  const pA = c.archetype ? shrinkDist(c.arch, pT, kap.archetype) : pT;
  const pC = c.jungler ? shrinkDist(c.champ, pA, kap.champion) : pA;
  const wC = c.jungler ? c.n.champ / (c.n.champ + kap.champion) : 0;
  const wAraw = c.archetype ? c.n.arch / (c.n.arch + kap.archetype) : 0;
  const wTraw = c.n.team / (c.n.team + kap.team);
  const wA = (1 - wC) * wAraw;
  const wT = (1 - wC) * (1 - wAraw) * wTraw;
  const mix: EvidenceLevel[] = [
    { level: 'champion', n: c.n.champ, weight: wC },
    { level: 'archetype', n: c.n.arch, weight: wA },
    { level: 'team', n: c.n.team, weight: wT },
    { level: 'league', n: c.n.league, weight: Math.max(0, 1 - wC - wA - wT) },
  ];
  const shift = Math.max(...c.cats.map((k) => Math.abs((pC[k] ?? 0) - (pT[k] ?? 0))));
  return {
    feature: c.feature, distribution: Object.fromEntries(c.cats.map((k) => [k, pC[k] ?? 0])), evidenceMix: mix,
    sourceGameIds: c.source.ids, sourceLevel: c.source.level, draftInvariant: c.jungler && shift < 0.05,
    teamDistribution: Object.fromEntries(c.cats.map((k) => [k, pT[k] ?? 0])),
    leagueDistribution: Object.fromEntries(c.cats.map((k) => [k, pL[k] ?? 0])),
  };
}

export function predictPlan(feature: PlanFeature, ctx: PlanContext): PlanPrediction {
  return planFromCounts(planCounts(feature, ctx), ctx.kappas ?? DEFAULT_KAPPAS);
}

export function predictAll(ctx: PlanContext): PlanPrediction[] {
  return PLAN_FEATURES.map((f) => predictPlan(f, ctx));
}

export const FEATURE_LABEL: Record<PlanFeature, string> = {
  jgStartSide: 'Jungle start', jgFirstGankLane: 'First gank', firstEpic: 'First objective', lvl1Shape: 'Level 1', firstScuttleSide: 'First scuttle',
};
export const VALUE_LABEL: Record<string, string> = {
  top: 'Top', bot: 'Bot', mid: 'Mid', none: 'None', grubs: 'Void Grubs', drake: 'Drake', herald: 'Herald',
  invade: 'Invade', river_cover: 'River cover', default: 'Standard',
};

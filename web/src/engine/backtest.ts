// Rolling-origin backtest: every prediction for a target game uses only games dated strictly before it.
import { allTeamSides, playerOf, sideOf, teamGames, type TeamGame } from './context';
import { PLAN_CATEGORIES, planCounts, planFromCounts, type Kappas, type PlanCounts } from './planRead';
import { indexPlayers, type PlayerIndexEntry } from './pools';
import { leagueModel, predictNext, type LeagueModel, type PickWeights } from './predictPick';
import { argmax, rng } from './stats';
import type { GameRow, PlanFeature, Role } from './types';

export const BT_FEATURES: PlanFeature[] = ['jgStartSide', 'jgFirstGankLane', 'firstEpic', 'lvl1Shape'];
const HISTORY_DAYS = 365;

export interface Scored { prob: number; correct: boolean; brier: number }
export interface MetricRow { target: string; model: string; n: number; acc: number; logloss: number; brier: number; ci95: { acc: [number, number]; logloss: [number, number] } }

const histFrom = (date: string) => new Date(Date.parse(date) - HISTORY_DAYS * 86_400_000).toISOString();

function score(dist: Record<string, number>, actual: string, cats: string[]): Scored {
  const p = Math.max(1e-6, dist[actual] ?? 0);
  return { prob: p, correct: argmax(dist) === actual, brier: cats.reduce((a, c) => a + ((dist[c] ?? 0) - (c === actual ? 1 : 0)) ** 2, 0) };
}

export interface PlanCase { feature: PlanFeature; actual: string; counts: PlanCounts }

/** Count step for every plan feature of one target team-game. Pure; uses only games dated before `game.date`. */
export function planCasesFor(games: GameRow[], game: GameRow, teamId: string, archetypeOf: (c: string) => string | null, league?: TeamGame[]): PlanCase[] {
  const s = sideOf(game, teamId);
  if (!s) return [];
  const window = { from: histFrom(game.date), to: game.date };
  const team = teamGames(games, teamId, window);
  const lg = league ?? allTeamSides(games, window);
  const jungler = playerOf(s[0], 'JGL')?.championId ?? null;
  const out: PlanCase[] = [];
  for (const feature of BT_FEATURES) {
    const actual = s[0].features[feature];
    if (actual == null || !PLAN_CATEGORIES[feature].includes(String(actual))) continue;
    out.push({ feature, actual: String(actual), counts: planCounts(feature, { team, league: lg, jungler, archetypeOf }) });
  }
  return out;
}

export function planCases(games: GameRow[], targets: GameRow[], archetypeOf: (c: string) => string | null): PlanCase[] {
  const out: PlanCase[] = [];
  for (const g of targets) {
    const league = allTeamSides(games, { from: histFrom(g.date), to: g.date });
    for (const t of g.teams) out.push(...planCasesFor(games, g, t.teamId, archetypeOf, league));
  }
  return out;
}

/** Score cached cases under the three models: draft-conditioned, team-only (no draft), league-only. */
export function scorePlanCases(cases: PlanCase[], kappas: Kappas) {
  const rows: Record<string, Record<'full' | 'team' | 'league', Scored[]>> = {};
  for (const f of BT_FEATURES) rows[f] = { full: [], team: [], league: [] };
  for (const c of cases) {
    const cats = c.counts.cats;
    const full = planFromCounts(c.counts, kappas);
    rows[c.feature].full.push(score(full.distribution, c.actual, cats));
    rows[c.feature].team.push(score(full.teamDistribution, c.actual, cats));
    rows[c.feature].league.push(score(full.leagueDistribution, c.actual, cats));
  }
  return rows;
}

export interface PickScored { hit1: boolean; hit5: boolean; metaHit1: boolean; metaHit5: boolean }

/** Next-pick predictions for every pick of every target game, against a meta-only baseline. */
export function runPickBacktest(games: GameRow[], targets: GameRow[], weights: PickWeights, players?: Map<string, PlayerIndexEntry[]>): PickScored[] {
  const idx = players ?? indexPlayers(games);
  const lmCache = new Map<string, LeagueModel>();
  const out: PickScored[] = [];
  for (const g of targets) {
    const key = `${g.date.slice(0, 10)}|${g.league}`;
    if (!lmCache.has(key)) lmCache.set(key, leagueModel(games, g.date, histFrom(g.date), [g.league]));
    const lm = lmCache.get(key)!;
    // Fearless: champions picked in earlier games of this series are unavailable.
    const burned = new Set(games.filter((x) => x.seriesId === g.seriesId && x.gameNumber < g.gameNumber && x.fearless).flatMap((x) => x.teams.flatMap((t) => t.roster.map((r) => r.championId))));
    const used = new Set<string>();
    const picked: Record<string, string[]> = { [g.teams[0].teamId]: [], [g.teams[1].teamId]: [] };
    const nth: Record<string, { ban: number; pick: number }> = { [g.teams[0].teamId]: { ban: 0, pick: 0 }, [g.teams[1].teamId]: { ban: 0, pick: 0 } };
    const lineup = (t: (typeof g.teams)[number]) => Object.fromEntries(t.roster.map((r) => [r.role, r.playerId])) as Record<Role, string>;
    for (const a of g.draft) {
      const counter = nth[a.teamId];
      if (!counter) continue;
      counter[a.kind]++;
      if (a.kind === 'pick' && a.championId) {
        const [us, them] = sideOf(g, a.teamId)!;
        const preds = predictNext({
          allGames: games, players: idx, lm, asOf: g.date, from: histFrom(g.date), teamId: a.teamId,
          lineup: lineup(us), enemyLineup: lineup(them), pickedSoFar: picked[a.teamId],
          available: (c) => !used.has(c) && !burned.has(c), kind: 'pick', nth: counter.pick, weights,
        }, 5);
        const meta = Object.entries(lm.presence).filter(([c]) => !used.has(c) && !burned.has(c)).sort((x, y) => y[1] - x[1] || x[0].localeCompare(y[0])).slice(0, 5).map(([c]) => c);
        out.push({ hit1: preds[0]?.championId === a.championId, hit5: preds.some((p) => p.championId === a.championId), metaHit1: meta[0] === a.championId, metaHit5: meta.includes(a.championId) });
        picked[a.teamId].push(a.championId);
      }
      if (a.championId) used.add(a.championId);
    }
  }
  return out;
}

/** Percentile bootstrap CI of the mean (seeded, deterministic). */
export function bootstrapCI(values: number[], resamples = 1000, seed = 42): [number, number] {
  if (!values.length) return [0, 0];
  const r = rng(seed);
  const means: number[] = [];
  for (let b = 0; b < resamples; b++) {
    let s = 0;
    for (let i = 0; i < values.length; i++) s += values[Math.floor(r() * values.length)];
    means.push(s / values.length);
  }
  means.sort((a, b) => a - b);
  return [means[Math.floor(0.025 * resamples)], means[Math.floor(0.975 * resamples) - 1]];
}

const mean = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0);

export function summarize(target: string, model: string, s: Scored[]): MetricRow {
  const acc = s.map((x) => (x.correct ? 1 : 0));
  const ll = s.map((x) => -Math.log(x.prob));
  return { target, model, n: s.length, acc: mean(acc), logloss: mean(ll), brier: mean(s.map((x) => x.brier)), ci95: { acc: bootstrapCI(acc), logloss: bootstrapCI(ll) } };
}

export function summarizePicks(s: PickScored[]) {
  const f = (k: keyof PickScored) => s.map((x) => (x[k] ? 1 : 0));
  return {
    n: s.length,
    model: { top1: mean(f('hit1')), top5: mean(f('hit5')), ci95top5: bootstrapCI(f('hit5')) },
    metaOnly: { top1: mean(f('metaHit1')), top5: mean(f('metaHit5')), ci95top5: bootstrapCI(f('metaHit5')) },
  };
}


import { describe, expect, it } from 'vitest';
import { planCases, runPickBacktest, scorePlanCases, summarize, summarizePicks } from '../../src/engine/backtest';
import { latestLineup, sideOf, teamActions, teamGames, windowGames, allTeamSides } from '../../src/engine/context';
import { denyCandidates, denyText } from '../../src/engine/deny';
import { flexPicks } from '../../src/engine/draftTendencies';
import { indexPlayers } from '../../src/engine/pools';
import { leagueModel, predictNext, DEFAULT_WEIGHTS } from '../../src/engine/predictPick';
import { bansOf, current, newSeries, applyAction, picksOf } from '../../src/engine/rules';
import { computeTells, tellSentence } from '../../src/engine/tells';
import { trailDistance } from '../../src/engine/trails';
import { game } from './fixtures';

const A5 = ['Gnar', 'LeeSin', 'Azir', 'Kalista', 'Rell'];
const B5 = ['Jax', 'Vi', 'Orianna', 'Xayah', 'Rakan'];
const day = (i: number) => `2026-02-${String(i + 1).padStart(2, '0')}`;
const games = Array.from({ length: 12 }, (_, i) => game({ id: `m${i}`, date: day(i), aChamps: A5, bChamps: B5, aWin: i % 3 !== 0, aFeatures: { jgStartSide: i % 4 ? 'bot' : 'top' } }));

describe('backtest pipeline end to end on synthetic games', () => {
  it('scores plan cases and summarizes with CIs', () => {
    const cases = planCases(games, games.slice(6), () => null);
    expect(cases.length).toBeGreaterThan(0);
    const rows = scorePlanCases(cases, { team: 4, archetype: 4, champion: 4 });
    const m = summarize('jgStartSide', 'full', rows.jgStartSide.full);
    expect(m.n).toBe(rows.jgStartSide.full.length);
    expect(m.acc).toBeGreaterThanOrEqual(0);
    expect(m.logloss).toBeGreaterThan(0);
    expect(m.ci95.acc[0]).toBeLessThanOrEqual(m.ci95.acc[1]);
  });
  it('pick backtest hits a team that always drafts the same five', () => {
    const s = runPickBacktest(games, games.slice(8), DEFAULT_WEIGHTS);
    expect(s).toHaveLength(4 * 10);
    const sum = summarizePicks(s);
    expect(sum.model.top5).toBeGreaterThan(0.5);
    expect(sum.n).toBe(40);
  });
});

describe('context helpers', () => {
  it('window, side lookup, actions and latest lineup', () => {
    expect(windowGames(games, { from: day(10) })).toHaveLength(2);
    expect(windowGames(games, { leagues: ['LEC'] })).toHaveLength(0);
    expect(windowGames(games, { patch: '16.1' })).toHaveLength(12);
    expect(sideOf(games[0], 'Z')).toBeNull();
    const acts = teamActions(games[0], 'A');
    expect(acts.filter((a) => a.kind === 'ban').map((a) => a.nth)).toEqual([1, 2, 3, 4, 5]);
    expect(latestLineup(games, 'B')).toMatchObject({ JGL: 'B-JGL' });
    expect(latestLineup(games, 'Z')).toBeNull();
    expect(teamGames(games, 'A', { gameNumbers: [2] })).toHaveLength(0);
  });
});

describe('draft helpers and deny text', () => {
  it('flex picks find a champion in two roles', () => {
    const g2 = [...games, game({ id: 'flex', date: day(20), aChamps: ['Azir', 'LeeSin', 'Gnar', 'Kalista', 'Rell'], bChamps: B5 })];
    const f = flexPicks(teamGames(g2, 'A'));
    expect(f.map((x) => x.championId).sort()).toEqual(['Azir', 'Gnar']);
  });
  it('deny text reads naturally', () => {
    const d = denyCandidates({ TOP: 'A-TOP' }, new Set(), indexPlayers(games), '2026-03-01')[0];
    expect(denyText(d, (c) => c, (p) => p)).toBe('Ban Gnar: A-TOP drops to 0 comfort picks');
  });
});

describe('predictNext for bans and rules helpers', () => {
  it('ban predictions target the enemy pool', () => {
    const lm = leagueModel(games, '2026-03-01');
    const p = predictNext({ allGames: games, players: indexPlayers(games), lm, asOf: '2026-03-01', teamId: 'B', lineup: {}, enemyLineup: { TOP: 'A-TOP', JGL: 'A-JGL' }, pickedSoFar: [], available: () => true, kind: 'ban', nth: 1 });
    expect(p).toHaveLength(5);
    expect(['Gnar', 'LeeSin']).toContain(p[0].championId);
    expect(p[0].term).toBe('target');
  });
  it('picksOf / bansOf split a game by team', () => {
    let st = newSeries(3, 'A', 'B', { blueTeam: 'B', firstPickTeam: 'A' });
    for (const c of ['b1', 'b2', 'b3', 'b4', 'b5', 'b6', 'p1', 'p2']) st = applyAction(st, c);
    expect(bansOf(current(st), 'A')).toEqual(['b1', 'b3', 'b5']);
    expect(picksOf(current(st), 'A')).toEqual(['p1']);
    expect(picksOf(current(st), 'B')).toEqual(['p2']);
  });
});

describe('tells: Fearless family and sentence', () => {
  it('off-comfort late-series picks become a tell with a sentence', () => {
    const base = Array.from({ length: 9 }, (_, i) => game({ id: `c${i}`, date: day(i), aChamps: A5, bChamps: B5 }));
    const late = [3, 4, 5].map((n, i) => game({ id: `late${i}`, series: `S${i}`, gameNumber: n, fearless: true, date: `2026-03-0${i + 1}`, aChamps: A5.map((c) => `${c}X${i}`), bChamps: B5 }));
    const all = [...base, ...late];
    const tells = computeTells(teamGames(all, 'A'), allTeamSides(all), indexPlayers(all), (c) => c);
    const t = tells.find((x) => x.id === 'fearless:offComfortLate')!;
    expect(t).toBeDefined();
    expect(t.k).toBe(15);
    expect(t.n).toBe(15);
    expect(tellSentence(t)).toMatch(/in 15\/15 games \(100%\), league/);
  });
  it('trail distance is symmetric and zero for identical trails', () => {
    const a: [number, number][] = [[0, 0], [0.5, 0.5]];
    const b: [number, number][] = [[0, 0.1], [0.5, 0.6]];
    expect(trailDistance(a, a)).toBe(0);
    expect(trailDistance(a, b)).toBeCloseTo(trailDistance(b, a));
  });
});

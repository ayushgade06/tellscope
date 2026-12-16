import { describe, expect, it } from 'vitest';
import { allTeamSides, teamGames } from '../../src/engine/context';
import { bootstrapCI, planCasesFor, scorePlanCases } from '../../src/engine/backtest';
import { denyCandidates } from '../../src/engine/deny';
import { banPickTable, repeatPatterns, rolePickOrder, targetBanRate } from '../../src/engine/draftTendencies';
import { byGameNumber, poolRunway } from '../../src/engine/fearless';
import { predictPlan } from '../../src/engine/planRead';
import { comfortPool, indexPlayers, playerPool } from '../../src/engine/pools';
import { leagueModel, openRoles, predictNext } from '../../src/engine/predictPick';
import { readability } from '../../src/engine/readability';
import { confidence, entropy, recencyWeight, rng, shrinkDist, shrinkRate, smoothDist, zScore } from '../../src/engine/stats';
import { computeTells } from '../../src/engine/tells';
import { decodeTrail, medoidIndex, pointAt } from '../../src/engine/trails';
import { game } from './fixtures';

const A5 = ['aTop', 'aJg', 'aMid', 'aBot', 'aSup'];
const B5 = ['bTop', 'bJg', 'bMid', 'bBot', 'bSup'];

describe('stats', () => {
  it('shrinkRate matches the hand-computed value', () => {
    expect(shrinkRate(7, 9, 0.5, 6)).toBeCloseTo(10 / 15, 10);
    expect(shrinkRate(0, 0, 0.3, 4)).toBeCloseTo(0.3);
  });
  it('shrinkDist and smoothDist are normalized', () => {
    const d = shrinkDist({ top: 3, bot: 1 }, { top: 0.5, bot: 0.5 }, 4);
    expect(d.top).toBeCloseTo((3 + 2) / 8);
    expect(d.top + d.bot).toBeCloseTo(1);
    const s = smoothDist({ a: 2 }, ['a', 'b'], 1);
    expect(s).toEqual({ a: 3 / 4, b: 1 / 4 });
  });
  it('zScore, confidence, recency, entropy', () => {
    expect(zScore(0.5, 0.5, 10)).toBe(0);
    expect(zScore(0.9, 0.5, 25)).toBeCloseTo(0.4 / Math.sqrt(0.25 / 25));
    expect(confidence(12, 3)).toBe('high');
    expect(confidence(7, 1.6)).toBe('medium');
    expect(confidence(30, 1)).toBe('low');
    expect(recencyWeight(120)).toBeCloseTo(0.5);
    expect(entropy({ a: 0.5, b: 0.5 })).toBeCloseTo(Math.log(2));
  });
  it('rng is deterministic', () => {
    const a = rng(1), b = rng(1);
    expect([a(), a(), a()]).toEqual([b(), b(), b()]);
  });
});

describe('context + draft tendencies', () => {
  const games = [
    game({ id: 'g1', date: '2026-01-01', aChamps: A5, bChamps: B5, aBans: ['Azir', 'k2', 'k3', 'k4', 'k5'] }),
    game({ id: 'g2', date: '2026-01-02', aChamps: A5, bChamps: B5, aBans: ['Azir', 'm2', 'm3', 'm4', 'm5'] }),
    game({ id: 'g3', date: '2026-01-03', aChamps: A5, bChamps: B5, aBans: ['Azir', 'n2', 'n3', 'n4', 'n5'] }),
  ];
  it('filters by side and first pick', () => {
    expect(teamGames(games, 'A', { side: 'blue' })).toHaveLength(3);
    expect(teamGames(games, 'A', { side: 'red' })).toHaveLength(0);
    expect(teamGames(games, 'B', { firstPick: 'sp' })).toHaveLength(3);
    expect(teamGames(games, 'A', { to: '2026-01-02' })).toHaveLength(1);
  });
  it('heat table and repeat patterns count the right games', () => {
    const tg = teamGames(games, 'A');
    const azir = banPickTable(tg).find((r) => r.championId === 'Azir')!;
    expect(azir.counts.ban1).toBe(3);
    const pats = repeatPatterns(tg, allTeamSides(games));
    const p = pats.find((x) => x.id === 'ban1:Azir')!;
    expect([p.k, p.n, p.leagueK, p.leagueN]).toEqual([3, 3, 3, 6]);
    expect(p.sourceGameIds).toEqual(['g1', 'g2', 'g3']);
  });
  it('role pick order', () => {
    const r = rolePickOrder(teamGames(games, 'A'));
    expect(r[0].TOP).toBe(3); // A's first pick is aTop (index 0 -> TOP)
  });
  it('target ban rate uses opposing comfort as of each game', () => {
    const tb = targetBanRate(teamGames(games, 'B'), indexPlayers(games));
    expect(tb.n).toBe(15);
    expect(tb.k).toBe(0);
  });
});

describe('pools, fearless, deny', () => {
  const games = Array.from({ length: 6 }, (_, i) => game({ id: `f${i}`, date: `2026-02-0${i + 1}`, aChamps: [i < 4 ? 'Gnar' : 'Jax', 'aJg', 'aMid', 'aBot', 'aSup'], bChamps: B5, aWin: i % 2 === 0 }));
  const idx = indexPlayers(games);
  it('comfort pool = champions with >= 3 games', () => {
    const pool = playerPool(idx.get('A-TOP'), '2026-03-01');
    expect(comfortPool(pool)).toEqual(['Gnar']);
    expect(playerPool(idx.get('A-TOP'), '2026-02-03')).toHaveLength(1); // only games before asOf
  });
  it('pool runway subtracts burned champions', () => {
    const r = poolRunway({ TOP: 'A-TOP' }, new Set(['Gnar']), idx, '2026-03-01');
    expect(r[0]).toMatchObject({ comfort: ['Gnar'], available: [], burned: ['Gnar'] });
  });
  it('deny candidates flag a thin pool', () => {
    const d = denyCandidates({ TOP: 'A-TOP' }, new Set(), idx, '2026-03-01');
    expect(d[0]).toMatchObject({ championId: 'Gnar', runwayNow: 1, runwayAfter: 0, games: 4, total: 6 });
  });
  it('byGameNumber buckets G4-5 when samples are small', () => {
    const fg = [1, 2, 3, 4, 5].map((n) => game({ id: `s${n}`, series: 'S', gameNumber: n, fearless: true, date: `2026-03-0${n}`, aChamps: A5.map((c) => c + n), bChamps: B5.map((c) => c + n) }));
    const s = byGameNumber(teamGames(fg, 'A'), fg, indexPlayers(fg));
    expect(s.map((x) => x.label)).toEqual(['G1', 'G2', 'G3', 'G4–5']);
    expect(s[3].n).toBe(2);
    expect(s[0].newShare).toBe(1);
  });
});

describe('planRead', () => {
  const mk = (id: string, jg: string, side: 'top' | 'bot') => game({ id, date: `2026-04-${id.padStart(2, '0')}`, aChamps: ['t', jg, 'm', 'b', 's'], bChamps: B5, aFeatures: { jgStartSide: side }, bFeatures: { jgStartSide: 'top' } });
  const games = [mk('1', 'LeeSin', 'bot'), mk('2', 'LeeSin', 'bot'), mk('3', 'LeeSin', 'bot'), mk('4', 'Sejuani', 'top'), mk('5', 'Sejuani', 'top')];
  const ctx = (jungler: string | null) => ({ team: teamGames(games, 'A'), league: allTeamSides(games), jungler, archetypeOf: () => null });
  it('champion level pulls toward that champion’s games', () => {
    const lee = predictPlan('jgStartSide', ctx('LeeSin'));
    const sej = predictPlan('jgStartSide', ctx('Sejuani'));
    expect(lee.distribution.bot).toBeGreaterThan(sej.distribution.bot);
    expect(lee.sourceLevel).toBe('champion');
    expect(lee.sourceGameIds).toEqual(['1', '2', '3']);
    const w = lee.evidenceMix.reduce((a, l) => a + l.weight, 0);
    expect(w).toBeCloseTo(1);
    expect(lee.evidenceMix[0]).toMatchObject({ level: 'champion', n: 3, weight: 3 / 6 });
  });
  it('falls back to team level for an unseen champion and flags draft-invariance', () => {
    const p = predictPlan('jgStartSide', ctx('Ivern'));
    expect(p.sourceLevel).toBe('team');
    expect(p.draftInvariant).toBe(true);
    expect(p.sourceGameIds).toHaveLength(5);
  });
  it('with no team games uses the league', () => {
    const p = predictPlan('jgStartSide', { ...ctx(null), team: [] });
    expect(p.sourceLevel).toBe('league');
    expect(p.evidenceMix[3].weight).toBeCloseTo(1);
  });
});

describe('tells', () => {
  const games = Array.from({ length: 10 }, (_, i) => game({ id: `t${i}`, date: `2026-05-${String(i + 1).padStart(2, '0')}`, aChamps: A5, bChamps: B5, aFeatures: { jgStartSide: 'bot' }, bFeatures: { jgStartSide: 'top' }, aBans: ['Azir', `q${i}`, `r${i}`, `s${i}`, `u${i}`] }));
  it('ranks strong deviations with n and league baseline', () => {
    const tells = computeTells(teamGames(games, 'A'), allTeamSides(games), indexPlayers(games), (c) => c);
    const start = tells.find((t) => t.id === 'macro:jgStartSide:bot')!;
    expect(start).toMatchObject({ k: 10, n: 10, leagueRate: 0.5 });
    expect(start.confidence).toBe('high');
    expect(tells.find((t) => t.id === 'ban1:Azir')?.k).toBe(10);
    expect(tells.length).toBeLessThanOrEqual(12);
    for (const t of tells) expect(t.sourceGameIds.length).toBe(t.k);
  });
});

describe('predictPick', () => {
  const games = Array.from({ length: 8 }, (_, i) => game({ id: `p${i}`, date: `2026-06-0${i + 1}`, aChamps: ['Gnar', 'LeeSin', 'Azir', 'Kalista', 'Rell'], bChamps: B5 }));
  const idx = indexPlayers(games);
  const lm = leagueModel(games, '2026-07-01');
  it('open roles exclude roles already filled', () => {
    expect(openRoles(['LeeSin'], lm)).not.toContain('JGL');
  });
  it('predicts a player’s comfort first and respects availability', () => {
    const base = { allGames: games, players: idx, lm, asOf: '2026-07-01', teamId: 'A', lineup: { TOP: 'A-TOP', JGL: 'A-JGL', MID: 'A-MID', BOT: 'A-BOT', SUP: 'A-SUP' }, enemyLineup: { TOP: 'B-TOP' }, pickedSoFar: [], kind: 'pick' as const, nth: 1 };
    const p = predictNext({ ...base, available: () => true });
    expect(['Gnar', 'LeeSin', 'Azir', 'Kalista', 'Rell']).toContain(p[0].championId);
    const q = predictNext({ ...base, available: (c) => c !== p[0].championId });
    expect(q.map((x) => x.championId)).not.toContain(p[0].championId);
    expect(p.length).toBe(5);
    expect(p[0].reason.length).toBeGreaterThan(5);
  });
});

describe('trails + readability', () => {
  it('decodes and finds a deterministic medoid', () => {
    const t = decodeTrail([0, 0, 100, 100, null, 5]);
    expect(t).toEqual([[0, 0], [0.1, 0.1]]);
    const trails = [[[0, 0], [0.1, 0.1]], [[0, 0], [0.12, 0.1]], [[0.9, 0.9], [1, 1]]] as [number, number][][];
    expect(medoidIndex(trails)).toBe(1); // hand-computed: mean distance 0.0100+1.2665 < 0.0100+1.2728
    expect(pointAt(trails[0], 2.5)).toEqual([0.05, 0.05]);
  });
  it('a team that always starts bot-side is highly readable', () => {
    const g = Array.from({ length: 6 }, (_, i) => game({ id: `r${i}`, date: `2026-08-0${i + 1}`, aChamps: A5, bChamps: B5, aFeatures: { jgStartSide: 'bot' }, bFeatures: { jgStartSide: i % 2 ? 'bot' : 'top' } }));
    const ra = readability(teamGames(g, 'A'), allTeamSides(g)).features.find((f) => f.feature === 'jgStartSide')!;
    const rb = readability(teamGames(g, 'B'), allTeamSides(g)).features.find((f) => f.feature === 'jgStartSide')!;
    expect(ra.index).toBeGreaterThan(rb.index);
    expect(rb.index).toBeCloseTo(0);
  });
});

describe('backtest', () => {
  const games = Array.from({ length: 6 }, (_, i) => game({ id: `b${i}`, date: `2026-09-0${i + 1}`, aChamps: A5, bChamps: B5, aFeatures: { jgStartSide: i % 3 ? 'bot' : 'top' } }));
  it('no leakage: a future game changes nothing for an earlier prediction', () => {
    const target = games[3];
    const k = { team: 6, archetype: 4, champion: 3 };
    const before = planCasesFor(games, target, 'A', () => null);
    expect(before.length).toBeGreaterThan(0);
    const future = game({ id: 'future', date: '2027-01-01', aChamps: A5, bChamps: B5, aFeatures: { jgStartSide: 'top' } });
    expect(planCasesFor([...games, future], target, 'A', () => null)).toEqual(before);
    // same-date games are excluded too (strictly before)
    expect(planCasesFor([...games, { ...future, date: target.date, gameId: 'same' }], target, 'A', () => null)).toEqual(before);
    const rows = scorePlanCases(before, k);
    expect(rows.jgStartSide.full).toHaveLength(1);
  });
  it('bootstrap CI is deterministic and brackets the mean', () => {
    const v = [0, 1, 1, 0, 1, 1, 1, 0];
    const a = bootstrapCI(v), b = bootstrapCI(v);
    expect(a).toEqual(b);
    expect(a[0]).toBeLessThanOrEqual(0.625);
    expect(a[1]).toBeGreaterThanOrEqual(0.625);
  });
});

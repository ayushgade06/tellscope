// Writes tests/fixtures/data: a small, fully synthetic dataset (no GRID data) for e2e tests.
// Deterministic (seeded). Team ids reuse the app's default matchup ids so default routes work; names say "synthetic".
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { rng } from '../src/engine/stats';
import { SCHEMA_VERSION, type Core, type GameRow, type Manifest, type ReplayFile, type Role, type TeamGameFeatures, type TrailFile } from '../src/engine/types';

const OUT = join(import.meta.dirname, '..', 'tests', 'fixtures', 'data');
const r = rng(2026);
const ROLES: Role[] = ['TOP', 'JGL', 'MID', 'BOT', 'SUP'];
const CHAMPS = ['Aatrox', 'Ahri', 'Akali', 'Alistar', 'Ashe', 'Azir', 'Bard', 'Braum', 'Caitlyn', 'Corki', 'Ezreal', 'Gnar', 'Gragas', 'Jax', 'Jayce', 'Kalista', 'Karma', 'LeeSin', 'Leona', 'Lulu', 'Maokai', 'Nautilus', 'Nidalee', 'Orianna', 'Poppy', 'Rakan', 'Renekton', 'Rumble', 'Ryze', 'Sejuani', 'Sylas', 'Taliyah', 'Varus', 'Vi', 'Viego', 'Xayah', 'XinZhao', 'Yone', 'Zeri', 'Ziggs'];
const TEAMS = [
  { id: '47351', name: 'Alpha (synthetic)', start: 'top' as const },
  { id: '54198', name: 'Beta (synthetic)', start: 'bot' as const },
  { id: '90001', name: 'Gamma (synthetic)', start: 'top' as const },
];
const pick = <T,>(xs: T[]) => xs[Math.floor(r() * xs.length)];
const shuffle = <T,>(xs: T[]) => xs.map((x) => [r(), x] as const).sort((a, b) => a[0] - b[0]).map(([, x]) => x);

function features(start: 'top' | 'bot'): TeamGameFeatures {
  return {
    lvl1Invade: false, lvl1Shape: r() < 0.7 ? 'default' : 'river_cover', jgStartSide: r() < 0.85 ? start : start === 'top' ? 'bot' : 'top', jgPathZones: null,
    jgFirstGankLane: pick(['top', 'mid', 'bot', 'none'] as const), jgFirstGankT: 200, jgFirstGankResult: 'no_kill',
    firstScuttleSide: pick(['top', 'bot'] as const), firstScuttleT: 210, laneSwap: false, firstEpic: r() < 0.6 ? 'drake' : 'grubs', tookFirstDrake: r() < 0.5,
    grubsFirstSet: 1, drake1Presence: 3, grubs1Presence: 2, firstBlood: { got: r() < 0.5, lane: 'mid', t: 300 }, firstTower: { got: r() < 0.5, lane: 'bot', t: 800 },
    gd10: Math.round((r() - 0.5) * 2000), gd15: Math.round((r() - 0.5) * 3000), jgKpPre10: 1,
  };
}

const games: GameRow[] = [];
let day = Date.parse('2026-03-01T18:00:00Z');
let sid = 0;
for (let round = 0; round < 4; round++)
  for (const [x, y] of [[0, 1], [1, 2], [0, 2]] as const) {
    sid++;
    const pool = shuffle(CHAMPS);
    let used = 0;
    for (let gn = 1; gn <= 3; gn++) {
      const [blue, red] = gn % 2 ? [TEAMS[x], TEAMS[y]] : [TEAMS[y], TEAMS[x]];
      const picks = pool.slice(used, used + 10);
      used += 10;
      const bans = shuffle(CHAMPS.filter((c) => !picks.includes(c))).slice(0, 10);
      // Beta always bans Azir first when available: a draft tell.
      if (blue.id === '54198' || red.id === '54198') {
        const i = bans.indexOf('Azir');
        if (i >= 0 && !picks.includes('Azir')) [bans[i], bans[blue.id === '54198' ? 0 : 1]] = [bans[blue.id === '54198' ? 0 : 1], bans[i]];
      }
      const order: [0 | 1, 'ban' | 'pick'][] = [[0, 'ban'], [1, 'ban'], [0, 'ban'], [1, 'ban'], [0, 'ban'], [1, 'ban'], [0, 'pick'], [1, 'pick'], [1, 'pick'], [0, 'pick'], [0, 'pick'], [1, 'pick'], [1, 'ban'], [0, 'ban'], [1, 'ban'], [0, 'ban'], [1, 'pick'], [0, 'pick'], [0, 'pick'], [1, 'pick']];
      const cnt = { ban: [0, 0], pick: [0, 0] };
      const teamsArr = [blue, red];
      const draft = order.map(([t, kind], seq) => ({ seq: seq + 1, kind, teamId: teamsArr[t].id, championId: kind === 'ban' ? bans[t * 5 + cnt.ban[t]++] : picks[t * 5 + cnt.pick[t]++] }));
      const roster = (t: 0 | 1) => ROLES.map((role, i) => ({ playerId: `${teamsArr[t].id}-${role}`, role, championId: picks[t * 5 + i], roleConf: 1 }));
      const blueWin = r() < 0.5;
      const date = new Date(day + gn * 3_600_000).toISOString();
      games.push({
        gameId: `syn-${sid}-${gn}`, seriesId: `syn-${sid}`, date, event: 'Synthetic Split', league: 'LCS', stage: 'Regular', bestOf: 3, fearless: true, gameNumber: gn, patch: '16.1', draft,
        teams: [
          { teamId: blue.id, side: 'blue', firstPick: true, win: blueWin, roster: roster(0), features: features(blue.start) },
          { teamId: red.id, side: 'red', firstPick: false, win: !blueWin, roster: roster(1), features: features(red.start) },
        ],
      });
    }
    day += 6 * 86_400_000;
  }

const core: Core = {
  schemaVersion: SCHEMA_VERSION,
  teams: TEAMS.map((t) => ({ id: t.id, name: t.name, league: 'LCS', games: games.filter((g) => g.teams.some((x) => x.teamId === t.id)).length, lastPlayed: games.at(-1)!.date })),
  players: TEAMS.flatMap((t) => ROLES.map((role) => ({ id: `${t.id}-${role}`, name: `${t.name.split(' ')[0]} ${role[0]}${role.slice(1).toLowerCase()}`, teamIds: [t.id] }))),
  champions: CHAMPS.map((c) => ({ id: c, name: c.replace(/([a-z])([A-Z])/g, '$1 $2'), ddragon: null, archetype: ['LeeSin', 'Vi', 'XinZhao'].includes(c) ? 'Early Skirmisher' : null, archetypeGames: 0 })),
  archetypes: { members: { 'Early Skirmisher': ['LeeSin', 'Vi', 'XinZhao'] }, profiles: {}, backtest: { cutoff: '2026-01-01', members: {} } },
  events: [{ name: 'Synthetic Split', league: 'LCS', series: sid, games: games.length, from: games[0].date.slice(0, 10), to: games.at(-1)!.date.slice(0, 10) }],
  games,
};
const manifest: Manifest = {
  schemaVersion: SCHEMA_VERSION, builtAt: '2026-12-01T00:00:00Z', gridRepoCommit: null, ddragonVersion: null, synthetic: true,
  coverage: { series: sid, games: games.length, gamesInFeeds: games.length, byEvent: core.events }, excluded: { invalid: 0, incomplete: 0 },
  attribution: 'Synthetic test data generated by scripts/make-fixtures.ts. Not real match data.',
};

// Jungle paths (own perspective, 0..360 s at 5 s) and short replays (0..300 s).
const path = (start: 'top' | 'bot', n: number) => {
  const pts: number[] = [];
  for (let i = 0; i < n; i++) {
    const f = i / (n - 1);
    const u = start === 'top' ? 0.1 + 0.25 * f : 0.25 + 0.4 * f;
    const v = start === 'top' ? 0.25 + 0.4 * f : 0.1 + 0.25 * f;
    pts.push(Math.round((u + (r() - 0.5) * 0.04) * 1000), Math.round((v + (r() - 0.5) * 0.04) * 1000));
  }
  return pts;
};
mkdirSync(join(OUT, 'trails'), { recursive: true });
mkdirSync(join(OUT, 'replays'), { recursive: true });
for (const t of TEAMS) {
  const trails: TrailFile = { schemaVersion: SCHEMA_VERSION, teamId: t.id, step: 5, trails: {} };
  for (const g of games) {
    const s = g.teams.find((x) => x.teamId === t.id);
    if (s) trails.trails[g.gameId] = { xy: path(s.features.jgStartSide ?? 'top', 73), gap: '0'.repeat(73) };
  }
  writeFileSync(join(OUT, 'trails', `${t.id}.json`), JSON.stringify(trails));
}
for (const g of games) {
  const rep: ReplayFile = {
    schemaVersion: SCHEMA_VERSION, gameId: g.gameId, step: 5,
    players: g.teams.flatMap((t) => t.roster.map((p) => ({ playerId: p.playerId, name: core.players.find((x) => x.id === p.playerId)!.name, role: p.role, championId: p.championId, side: t.side, teamId: t.teamId, xy: path('top', 61).map((x) => (t.side === 'red' ? 1000 - x : x)), gap: '0'.repeat(61) }))),
    events: [{ t: 180, kind: 'kill', x: 500, y: 500, team: g.teams[0].teamId }],
  };
  writeFileSync(join(OUT, 'replays', `${g.gameId}.json`), JSON.stringify(rep));
}
writeFileSync(join(OUT, 'core.json'), JSON.stringify(core));
writeFileSync(join(OUT, 'manifest.json'), JSON.stringify(manifest, null, 1));
console.log(`fixtures: ${games.length} games -> ${OUT}`);

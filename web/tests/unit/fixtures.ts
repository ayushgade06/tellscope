// Synthetic, hand-written test data (no GRID data).
import type { GameRow, Role, TeamGameFeatures } from '../../src/engine/types';

export const FEATURES: TeamGameFeatures = {
  lvl1Invade: false, lvl1Shape: 'default', jgStartSide: 'bot', jgPathZones: null, jgFirstGankLane: 'top',
  jgFirstGankT: 200, jgFirstGankResult: 'no_kill', firstScuttleSide: 'top', firstScuttleT: 210, laneSwap: false,
  firstEpic: 'grubs', tookFirstDrake: true, grubsFirstSet: 2, drake1Presence: 3, grubs1Presence: 2,
  firstBlood: { got: true, lane: 'top', t: 300 }, firstTower: { got: true, lane: 'bot', t: 700 }, gd10: 500, gd15: 900, jgKpPre10: 2,
};

const ROLES: Role[] = ['TOP', 'JGL', 'MID', 'BOT', 'SUP'];

export interface GameSpec {
  id: string; date: string; a?: string; b?: string; aChamps: string[]; bChamps: string[];
  aFeatures?: Partial<TeamGameFeatures>; bFeatures?: Partial<TeamGameFeatures>;
  aWin?: boolean; series?: string; gameNumber?: number; fearless?: boolean; aBans?: string[]; bBans?: string[];
  league?: string;
}

/** Builds a full 20-action draft in tournament order with A as blue/first pick. */
export function game(s: GameSpec): GameRow {
  const a = s.a ?? 'A', b = s.b ?? 'B';
  const aB = s.aBans ?? ['xa1', 'xa2', 'xa3', 'xa4', 'xa5'].map((x) => `${x}${s.id}`);
  const bB = s.bBans ?? ['xb1', 'xb2', 'xb3', 'xb4', 'xb5'].map((x) => `${x}${s.id}`);
  const order: [string, 'ban' | 'pick', number][] = [
    [a, 'ban', 0], [b, 'ban', 0], [a, 'ban', 1], [b, 'ban', 1], [a, 'ban', 2], [b, 'ban', 2],
    [a, 'pick', 0], [b, 'pick', 0], [b, 'pick', 1], [a, 'pick', 1], [a, 'pick', 2], [b, 'pick', 2],
    [b, 'ban', 3], [a, 'ban', 3], [b, 'ban', 4], [a, 'ban', 4],
    [b, 'pick', 3], [a, 'pick', 3], [a, 'pick', 4], [b, 'pick', 4],
  ];
  const draft = order.map(([team, kind, i], seq) => ({
    seq: seq + 1, kind, teamId: team,
    championId: kind === 'ban' ? (team === a ? aB : bB)[i] : (team === a ? s.aChamps : s.bChamps)[i],
  }));
  const roster = (team: string, champs: string[]) => champs.map((c, i) => ({ playerId: `${team}-${ROLES[i]}`, role: ROLES[i], championId: c, roleConf: 1 }));
  return {
    gameId: s.id, seriesId: s.series ?? `s-${s.id}`, date: s.date, event: 'Synthetic Split', league: s.league ?? 'LCS', stage: 'Regular',
    bestOf: 3, fearless: s.fearless ?? false, gameNumber: s.gameNumber ?? 1, patch: '16.1', draft,
    teams: [
      { teamId: a, side: 'blue', firstPick: true, win: s.aWin ?? true, roster: roster(a, s.aChamps), features: { ...FEATURES, ...s.aFeatures } },
      { teamId: b, side: 'red', firstPick: false, win: !(s.aWin ?? true), roster: roster(b, s.bChamps), features: { ...FEATURES, ...s.bFeatures } },
    ],
  };
}

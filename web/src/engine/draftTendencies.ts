import { teamActions, type TeamGame } from './context';
import { playerPool, topComfort, type PlayerIndexEntry } from './pools';
import type { Role } from './types';

export type Phase = 'ban1' | 'ban2' | 'pick1' | 'pick2';
export const PHASES: Phase[] = ['ban1', 'ban2', 'pick1', 'pick2'];
export const PHASE_LABEL: Record<Phase, string> = { ban1: 'Bans 1–3', ban2: 'Bans 4–5', pick1: 'Picks 1–3', pick2: 'Picks 4–5' };

export function phaseOf(kind: 'ban' | 'pick', nth: number): Phase {
  return kind === 'ban' ? (nth <= 3 ? 'ban1' : 'ban2') : nth <= 3 ? 'pick1' : 'pick2';
}

export interface PhaseRow { championId: string; counts: Record<Phase, number>; total: number; gameIds: Record<Phase, string[]> }

/** Champion x draft-phase heat table for one team's games. */
export function banPickTable(tg: TeamGame[]): PhaseRow[] {
  const m = new Map<string, PhaseRow>();
  for (const { game, us } of tg)
    for (const a of teamActions(game, us.teamId)) {
      if (!a.championId) continue;
      let r = m.get(a.championId);
      if (!r) m.set(a.championId, (r = { championId: a.championId, counts: { ban1: 0, ban2: 0, pick1: 0, pick2: 0 }, total: 0, gameIds: { ban1: [], ban2: [], pick1: [], pick2: [] } }));
      const ph = phaseOf(a.kind, a.nth);
      r.counts[ph]++;
      r.gameIds[ph].push(game.gameId);
      r.total++;
    }
  return [...m.values()].sort((a, b) => b.total - a.total);
}

export interface Pattern {
  id: string; kind: 'ban1' | 'pick1' | 'firstPickRole' | 'g1Spend';
  subject: string; // championId or role
  k: number; n: number; leagueK: number; leagueN: number;
  sourceGameIds: string[]; sampleGameIds: string[];
}

function champPatterns(tg: TeamGame[], kind: 'ban1' | 'pick1'): Map<string, string[]> {
  const out = new Map<string, string[]>();
  for (const { game, us } of tg)
    for (const a of teamActions(game, us.teamId))
      if (a.championId && a.kind === (kind === 'ban1' ? 'ban' : 'pick') && a.nth <= 3) {
        const l = out.get(a.championId) ?? [];
        l.push(game.gameId);
        out.set(a.championId, l);
      }
  return out;
}

function firstPickRoles(tg: TeamGame[]): Map<string, string[]> {
  const out = new Map<string, string[]>();
  for (const { game, us } of tg) {
    const first = teamActions(game, us.teamId).find((a) => a.kind === 'pick');
    const role = first && us.roster.find((r) => r.championId === first.championId)?.role;
    if (!role) continue;
    const l = out.get(role) ?? [];
    l.push(game.gameId);
    out.set(role, l);
  }
  return out;
}

/** Repeated pick/ban behaviours of a team, each with its league baseline. Answers
 *  "What pick/ban tendencies repeat most often?" */
export function repeatPatterns(tg: TeamGame[], league: TeamGame[], minK = 3): Pattern[] {
  const out: Pattern[] = [];
  const sample = tg.map((t) => t.game.gameId);
  const push = (kind: Pattern['kind'], team: Map<string, string[]>, lg: Map<string, string[]>, n: number, ln: number, samp: string[]) => {
    for (const [subject, ids] of team)
      if (ids.length >= minK)
        out.push({ id: `${kind}:${subject}`, kind, subject, k: ids.length, n, leagueK: lg.get(subject)?.length ?? 0, leagueN: ln, sourceGameIds: ids, sampleGameIds: samp });
  };
  push('ban1', champPatterns(tg, 'ban1'), champPatterns(league, 'ban1'), tg.length, league.length, sample);
  push('pick1', champPatterns(tg, 'pick1'), champPatterns(league, 'pick1'), tg.length, league.length, sample);
  push('firstPickRole', firstPickRoles(tg), firstPickRoles(league), tg.length, league.length, sample);
  const g1 = tg.filter((t) => t.game.fearless && t.game.gameNumber === 1);
  const lg1 = league.filter((t) => t.game.fearless && t.game.gameNumber === 1);
  const spend = (x: TeamGame[]) => {
    const m = new Map<string, string[]>();
    for (const { game, us } of x) for (const r of us.roster) m.set(r.championId, [...(m.get(r.championId) ?? []), game.gameId]);
    return m;
  };
  push('g1Spend', spend(g1), spend(lg1), g1.length, lg1.length, g1.map((t) => t.game.gameId));
  return out.sort((a, b) => b.k / b.n - a.k / a.n || b.k - a.k);
}

/** Distribution of the role taken with each of the team's five picks. */
export function rolePickOrder(tg: TeamGame[]): Record<Role, number>[] {
  const out = Array.from({ length: 5 }, () => ({ TOP: 0, JGL: 0, MID: 0, BOT: 0, SUP: 0 }) as Record<Role, number>);
  for (const { game, us } of tg)
    for (const a of teamActions(game, us.teamId))
      if (a.kind === 'pick' && a.nth <= 5) {
        const role = us.roster.find((r) => r.championId === a.championId)?.role;
        if (role) out[a.nth - 1][role]++;
      }
  return out;
}

/** Champions the team has played in more than one role. */
export function flexPicks(tg: TeamGame[]): { championId: string; roles: Partial<Record<Role, number>> }[] {
  const m = new Map<string, Partial<Record<Role, number>>>();
  for (const { us } of tg)
    for (const r of us.roster) {
      const e = m.get(r.championId) ?? {};
      e[r.role] = (e[r.role] ?? 0) + 1;
      m.set(r.championId, e);
    }
  return [...m.entries()].filter(([, roles]) => Object.keys(roles).length > 1).map(([championId, roles]) => ({ championId, roles }));
}

/** Share of the team's bans that hit a top-3 comfort champion of the opposing player, as of that game. */
export function targetBanRate(tg: TeamGame[], players: Map<string, PlayerIndexEntry[]>, from?: string) {
  let k = 0;
  let n = 0;
  const hits: string[] = [];
  for (const { game, us, them } of tg) {
    const comfort = new Set(them.roster.flatMap((r) => topComfort(playerPool(players.get(r.playerId), game.date, from))));
    for (const a of teamActions(game, us.teamId))
      if (a.kind === 'ban' && a.championId) {
        n++;
        if (comfort.has(a.championId)) { k++; hits.push(game.gameId); }
      }
  }
  return { k, n, rate: n ? k / n : 0, gameIds: [...new Set(hits)] };
}

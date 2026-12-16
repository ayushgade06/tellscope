import { comfortPool, playerPool, topComfort, type PlayerIndexEntry } from './pools';
import { shrinkRate } from './stats';
import type { Role } from './types';

export interface DenyCandidate {
  playerId: string; role: Role; championId: string;
  share: number; games: number; total: number;
  runwayNow: number; runwayAfter: number;
  onComfort: { w: number; l: number }; offComfort: { w: number; l: number };
  gameIds: string[];
}

/** Ban/deny candidates: comfort champions still available whose removal shrinks a player's pool the most. */
export function denyCandidates(lineup: Partial<Record<Role, string>>, burned: Set<string>, players: Map<string, PlayerIndexEntry[]>, asOf: string, from?: string, max = 6): DenyCandidate[] {
  const out: DenyCandidate[] = [];
  for (const [role, pid] of Object.entries(lineup) as [Role, string][]) {
    const apps = players.get(pid) ?? [];
    const pool = playerPool(apps, asOf, from);
    const comfort = comfortPool(pool).filter((c) => !burned.has(c));
    const total = pool.reduce((a, p) => a + p.games, 0);
    const W = pool.reduce((a, p) => a + p.weight, 0);
    // Team results with this player on vs off their top-3 comfort (as of each game).
    const on = { w: 0, l: 0 }, off = { w: 0, l: 0 };
    for (const a of apps) {
      if (a.game.date >= asOf || (from && a.game.date < from)) continue;
      const isC = topComfort(playerPool(apps, a.game.date, from)).includes(a.championId);
      const bucket = isC ? on : off;
      if (a.win) bucket.w++; else bucket.l++;
    }
    for (const c of comfort) {
      const e = pool.find((p) => p.championId === c)!;
      const share = shrinkRate(e.weight, W, 0, 1);
      const runwayAfter = comfort.length - 1;
      if (share >= 0.12 && total >= 5) {
        out.push({
          playerId: pid, role, championId: c, share, games: e.games, total, runwayNow: comfort.length, runwayAfter,
          onComfort: on, offComfort: off,
          gameIds: apps.filter((a) => a.championId === c && a.game.date < asOf).map((a) => a.game.gameId),
        });
      }
    }
  }
  return out.sort((a, b) => a.runwayAfter - b.runwayAfter || b.share - a.share).slice(0, max);
}

export function denyText(d: DenyCandidate, name: (id: string) => string, player: (id: string) => string): string {
  return `Ban ${name(d.championId)}: ${player(d.playerId)} drops to ${d.runwayAfter} comfort pick${d.runwayAfter === 1 ? '' : 's'}`;
}


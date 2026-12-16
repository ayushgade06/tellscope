import { daysBetween, recencyWeight } from './stats';
import type { GameRow, Role } from './types';

export interface PoolEntry { championId: string; games: number; wins: number; weight: number; lastPlayed: string; roles: Partial<Record<Role, number>> }
export interface PlayerIndexEntry { game: GameRow; championId: string; role: Role; win: boolean; teamId: string }

/** playerId -> chronological appearances. Build once per data load. */
export function indexPlayers(games: GameRow[]): Map<string, PlayerIndexEntry[]> {
  const idx = new Map<string, PlayerIndexEntry[]>();
  for (const g of games)
    for (const t of g.teams)
      for (const r of t.roster) {
        let a = idx.get(r.playerId);
        if (!a) idx.set(r.playerId, (a = []));
        a.push({ game: g, championId: r.championId, role: r.role, win: t.win, teamId: t.teamId });
      }
  for (const a of idx.values()) a.sort((x, y) => x.game.date.localeCompare(y.game.date));
  return idx;
}

/** Champion pool of a player from appearances with from <= date < asOf. */
export function playerPool(appearances: PlayerIndexEntry[] | undefined, asOf: string, from?: string): PoolEntry[] {
  const m = new Map<string, PoolEntry>();
  for (const a of appearances ?? []) {
    if (a.game.date >= asOf) break;
    if (from && a.game.date < from) continue;
    let e = m.get(a.championId);
    if (!e) m.set(a.championId, (e = { championId: a.championId, games: 0, wins: 0, weight: 0, lastPlayed: a.game.date, roles: {} }));
    e.games++;
    if (a.win) e.wins++;
    e.weight += recencyWeight(daysBetween(a.game.date, asOf));
    e.lastPlayed = a.game.date;
    e.roles[a.role] = (e.roles[a.role] ?? 0) + 1;
  }
  return [...m.values()].sort((a, b) => b.weight - a.weight || b.games - a.games);
}

/** Comfort pool: champions with >= 3 games in the window, else the top 5 by recency-weighted games. */
export function comfortPool(pool: PoolEntry[]): string[] {
  const c = pool.filter((p) => p.games >= 3).map((p) => p.championId);
  return c.length ? c : pool.slice(0, 5).map((p) => p.championId);
}

export const topComfort = (pool: PoolEntry[], n = 3) => pool.slice(0, n).map((p) => p.championId);

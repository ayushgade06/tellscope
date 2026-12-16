import { teamActions, type TeamGame } from './context';
import { comfortPool, playerPool, topComfort, type PlayerIndexEntry } from './pools';
import { countBy } from './stats';
import type { GameRow, Role } from './types';

export interface GameNumberStats {
  label: string; gameNumbers: number[]; n: number; picks: number;
  comfortShare: number; newShare: number; metaShare: number;
  topBans: { championId: string; k: number }[];
  gameIds: string[];
}

/** League top-N presence (picks + bans) in the `days` before `asOf`. */
export function metaSet(games: GameRow[], league: string, asOf: string, days = 60, top = 20): Set<string> {
  const from = new Date(Date.parse(asOf) - days * 86_400_000).toISOString();
  const c: Record<string, number> = {};
  for (const g of games) {
    if (g.league !== league || g.date < from || g.date >= asOf) continue;
    for (const d of g.draft) if (d.championId) c[d.championId] = (c[d.championId] ?? 0) + 1;
  }
  return new Set(Object.entries(c).sort((a, b) => b[1] - a[1]).slice(0, top).map(([k]) => k));
}

/** How a team's drafting shifts by game number inside Fearless series. Answers
 *  "How does the opponent's draft strategy shift in a Fearless Game 3, 4 or 5?" */
export function byGameNumber(tg: TeamGame[], allGames: GameRow[], players: Map<string, PlayerIndexEntry[]>): GameNumberStats[] {
  const fearless = tg.filter((t) => t.game.fearless);
  const at = (nums: number[]) => fearless.filter((t) => nums.includes(t.game.gameNumber));
  const buckets: number[][] = [[1], [2], [3]];
  if (at([4]).length >= 6 && at([5]).length >= 6) buckets.push([4], [5]);
  else buckets.push([4, 5]);
  const metaCache = new Map<string, Set<string>>();
  return buckets.map((nums) => {
    const games = at(nums);
    let picks = 0, comfort = 0, fresh = 0, meta = 0;
    const bans: string[] = [];
    for (const { game, us } of games) {
      const key = `${game.league}|${game.date.slice(0, 10)}`;
      if (!metaCache.has(key)) metaCache.set(key, metaSet(allGames, game.league, game.date));
      const ms = metaCache.get(key)!;
      for (const r of us.roster) {
        picks++;
        const hist = players.get(r.playerId) ?? [];
        if (topComfort(playerPool(hist, game.date)).includes(r.championId)) comfort++;
        if (!hist.some((h) => h.game.date < game.date && h.championId === r.championId)) fresh++;
        if (ms.has(r.championId)) meta++;
      }
      for (const a of teamActions(game, us.teamId)) if (a.kind === 'ban' && a.nth <= 3 && a.championId) bans.push(a.championId);
    }
    const topBans = Object.entries(countBy(bans, (b) => b)).sort((a, b) => b[1] - a[1]).slice(0, 5).map(([championId, k]) => ({ championId, k }));
    return {
      label: nums.length > 1 ? `G${nums[0]}–${nums.at(-1)}` : `G${nums[0]}`, gameNumbers: nums, n: games.length, picks,
      comfortShare: picks ? comfort / picks : 0, newShare: picks ? fresh / picks : 0, metaShare: picks ? meta / picks : 0,
      topBans, gameIds: games.map((g) => g.game.gameId),
    };
  });
}

export interface Runway { playerId: string; role: Role; comfort: string[]; available: string[]; burned: string[] }

/** Pool runway: |Comfort_p \ burned| for each player of a lineup. */
export function poolRunway(lineup: Partial<Record<Role, string>>, burned: Set<string>, players: Map<string, PlayerIndexEntry[]>, asOf: string, from?: string): Runway[] {
  return (Object.entries(lineup) as [Role, string][]).map(([role, playerId]) => {
    const comfort = comfortPool(playerPool(players.get(playerId), asOf, from));
    return { playerId, role, comfort, available: comfort.filter((c) => !burned.has(c)), burned: comfort.filter((c) => burned.has(c)) };
  });
}

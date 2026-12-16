import type { GameRow, Role, Side, TeamSideOfGame } from './types';

export interface Filters {
  from?: string; // ISO date inclusive
  to?: string; // ISO date exclusive (also the "as of" date for no-leakage)
  leagues?: string[];
  events?: string[];
  side?: Side | 'any';
  firstPick?: 'any' | 'fp' | 'sp';
  gameNumbers?: number[];
  patch?: string;
}

export interface TeamGame { game: GameRow; us: TeamSideOfGame; them: TeamSideOfGame }

export function inWindow(g: GameRow, f: Filters): boolean {
  if (f.from && g.date < f.from) return false;
  if (f.to && g.date >= f.to) return false;
  if (f.leagues?.length && !f.leagues.includes(g.league)) return false;
  if (f.events?.length && !f.events.includes(g.event)) return false;
  if (f.patch && g.patch !== f.patch) return false;
  return true;
}

/** Window-only filter: used for league baselines (side/first-pick/game-number filters apply to the team view). */
export function windowGames(games: GameRow[], f: Filters): GameRow[] {
  return games.filter((g) => inWindow(g, f));
}

export function sideOf(g: GameRow, teamId: string): [TeamSideOfGame, TeamSideOfGame] | null {
  const [a, b] = g.teams;
  if (a.teamId === teamId) return [a, b];
  if (b.teamId === teamId) return [b, a];
  return null;
}

export function teamGames(games: GameRow[], teamId: string, f: Filters = {}): TeamGame[] {
  const out: TeamGame[] = [];
  for (const g of games) {
    if (!inWindow(g, f)) continue;
    const s = sideOf(g, teamId);
    if (!s) continue;
    const [us, them] = s;
    if (f.side && f.side !== 'any' && us.side !== f.side) continue;
    if (f.firstPick === 'fp' && !us.firstPick) continue;
    if (f.firstPick === 'sp' && us.firstPick) continue;
    if (f.gameNumbers?.length && !f.gameNumbers.includes(g.gameNumber)) continue;
    out.push({ game: g, us, them });
  }
  return out;
}

/** Every team-side of every game in the window: the league population for baselines. */
export function allTeamSides(games: GameRow[], f: Filters = {}): TeamGame[] {
  const out: TeamGame[] = [];
  for (const g of games) {
    if (!inWindow(g, f)) continue;
    out.push({ game: g, us: g.teams[0], them: g.teams[1] }, { game: g, us: g.teams[1], them: g.teams[0] });
  }
  return out;
}

export const playerOf = (t: TeamSideOfGame, role: Role) => t.roster.find((r) => r.role === role);

/** Team's draft actions in order, with the per-team index (ban #1..5, pick #1..5). */
export function teamActions(g: GameRow, teamId: string) {
  let b = 0;
  let p = 0;
  return g.draft
    .filter((d) => d.teamId === teamId)
    .map((d) => ({ ...d, nth: d.kind === 'ban' ? ++b : ++p }));
}

/** Latest lineup of a team (most recent game's roster by role). */
export function latestLineup(games: GameRow[], teamId: string): Record<Role, string> | null {
  for (let i = games.length - 1; i >= 0; i--) {
    const s = sideOf(games[i], teamId);
    if (s) return Object.fromEntries(s[0].roster.map((r) => [r.role, r.playerId])) as Record<Role, string>;
  }
  return null;
}

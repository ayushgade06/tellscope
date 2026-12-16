// Fearless draft rules engine (pure). Tournament order verified on 1,721 of 1,735 real games (DECISIONS.md).
export type Who = 'F' | 'S'; // first-pick team / second-pick team
export interface Slot { kind: 'ban' | 'pick'; who: Who }

const s = (kind: 'ban' | 'pick', who: Who): Slot => ({ kind, who });
export const TOURNAMENT_ORDER: Slot[] = [
  s('ban', 'F'), s('ban', 'S'), s('ban', 'F'), s('ban', 'S'), s('ban', 'F'), s('ban', 'S'),
  s('pick', 'F'), s('pick', 'S'), s('pick', 'S'), s('pick', 'F'), s('pick', 'F'), s('pick', 'S'),
  s('ban', 'S'), s('ban', 'F'), s('ban', 'S'), s('ban', 'F'),
  s('pick', 'S'), s('pick', 'F'), s('pick', 'F'), s('pick', 'S'),
];

export class RuleError extends Error {}

export interface GameDraft {
  blueTeam: string; redTeam: string; firstPickTeam: string;
  actions: (string | null)[]; // champion ids in TOURNAMENT_ORDER; null = skipped ban
  winner: string | null;
}

export interface SeriesState {
  bestOf: 1 | 3 | 5;
  fearless: 'hard' | 'off';
  teamA: string; teamB: string; // A = us, B = opponent
  games: GameDraft[];
}

export function newSeries(bestOf: 1 | 3 | 5, teamA: string, teamB: string, setup: { blueTeam: string; firstPickTeam: string }, fearless: 'hard' | 'off' = 'hard'): SeriesState {
  return { bestOf, fearless, teamA, teamB, games: [newGame(teamA, teamB, setup)] };
}

function newGame(teamA: string, teamB: string, setup: { blueTeam: string; firstPickTeam: string }): GameDraft {
  for (const t of [setup.blueTeam, setup.firstPickTeam]) if (t !== teamA && t !== teamB) throw new RuleError(`Unknown team ${t}`);
  return { blueTeam: setup.blueTeam, redTeam: setup.blueTeam === teamA ? teamB : teamA, firstPickTeam: setup.firstPickTeam, actions: [], winner: null };
}

export const current = (st: SeriesState) => st.games[st.games.length - 1];
export const gameNumber = (st: SeriesState) => st.games.length;

export function slotTeam(g: GameDraft, slot: Slot): string {
  const second = g.firstPickTeam === g.blueTeam ? g.redTeam : g.blueTeam;
  return slot.who === 'F' ? g.firstPickTeam : second;
}

/** Next action of the current game, or null when its draft is complete. */
export function nextSlot(st: SeriesState): (Slot & { index: number; teamId: string }) | null {
  const g = current(st);
  if (g.actions.length >= TOURNAMENT_ORDER.length) return null;
  const slot = TOURNAMENT_ORDER[g.actions.length];
  return { ...slot, index: g.actions.length, teamId: slotTeam(g, slot) };
}

/** Champion -> game number it was picked in, for champions burned by hard Fearless. */
export function burned(st: SeriesState): Map<string, number> {
  const out = new Map<string, number>();
  if (st.fearless !== 'hard') return out;
  st.games.slice(0, -1).forEach((g, i) => {
    g.actions.forEach((c, j) => { if (c && TOURNAMENT_ORDER[j].kind === 'pick') out.set(c, i + 1); });
  });
  return out;
}

export function unavailable(st: SeriesState): Set<string> {
  const u = new Set(burned(st).keys());
  for (const c of current(st).actions) if (c) u.add(c);
  return u;
}

export function isAvailable(st: SeriesState, championId: string): boolean {
  return !unavailable(st).has(championId);
}

export function applyAction(st: SeriesState, championId: string | null): SeriesState {
  const slot = nextSlot(st);
  if (!slot) throw new RuleError('Draft is complete');
  if (current(st).winner) throw new RuleError('Game already finished');
  if (championId == null && slot.kind === 'pick') throw new RuleError('A pick cannot be skipped');
  if (championId != null && !isAvailable(st, championId)) throw new RuleError(`${championId} is unavailable`);
  const g = current(st);
  return { ...st, games: [...st.games.slice(0, -1), { ...g, actions: [...g.actions, championId] }] };
}

export function undo(st: SeriesState): SeriesState {
  const g = current(st);
  if (g.actions.length === 0) {
    if (st.games.length === 1) return st;
    const prev = st.games[st.games.length - 2];
    return { ...st, games: [...st.games.slice(0, -2), { ...prev, winner: null }] };
  }
  return { ...st, games: [...st.games.slice(0, -1), { ...g, actions: g.actions.slice(0, -1) }] };
}

export function wins(st: SeriesState): Record<string, number> {
  const w: Record<string, number> = { [st.teamA]: 0, [st.teamB]: 0 };
  for (const g of st.games) if (g.winner) w[g.winner]++;
  return w;
}

export function seriesOver(st: SeriesState): boolean {
  const w = wins(st);
  return Math.max(w[st.teamA], w[st.teamB]) > st.bestOf / 2;
}

/** Record the current game's winner and open the next game (unless the series is decided). */
export function finishGame(st: SeriesState, winner: string, next?: { blueTeam: string; firstPickTeam: string }): SeriesState {
  const g = current(st);
  if (nextSlot(st)) throw new RuleError('Finish the draft first');
  if (winner !== st.teamA && winner !== st.teamB) throw new RuleError('Unknown winner');
  const done: SeriesState = { ...st, games: [...st.games.slice(0, -1), { ...g, winner }] };
  if (seriesOver(done)) return done;
  // Default (2026 rules): the loser of the previous game chooses; we default to loser on blue with first pick.
  const loser = winner === st.teamA ? st.teamB : st.teamA;
  return { ...done, games: [...done.games, newGame(st.teamA, st.teamB, next ?? { blueTeam: loser, firstPickTeam: loser })] };
}

export function picksOf(g: GameDraft, teamId: string): string[] {
  return g.actions.filter((c, j): c is string => !!c && TOURNAMENT_ORDER[j].kind === 'pick' && slotTeam(g, TOURNAMENT_ORDER[j]) === teamId);
}

export function bansOf(g: GameDraft, teamId: string): (string | null)[] {
  return g.actions.filter((_, j) => TOURNAMENT_ORDER[j].kind === 'ban' && slotTeam(g, TOURNAMENT_ORDER[j]) === teamId);
}

// --- compact URL state (base64url JSON)
export function encodeState(st: SeriesState): string {
  const compact = [st.bestOf, st.fearless === 'hard' ? 1 : 0, st.teamA, st.teamB, st.games.map((g) => [g.blueTeam, g.firstPickTeam, g.actions, g.winner])];
  const bytes = new TextEncoder().encode(JSON.stringify(compact));
  let bin = '';
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export function decodeState(s: string): SeriesState {
  const bin = atob(s.replace(/-/g, '+').replace(/_/g, '/'));
  const c = JSON.parse(new TextDecoder().decode(Uint8Array.from(bin, (ch) => ch.charCodeAt(0))));
  const [bestOf, f, teamA, teamB, games] = c;
  let st: SeriesState = { bestOf, fearless: f ? 'hard' : 'off', teamA, teamB, games: [] };
  // Re-validate every action through the rules, so a crafted URL cannot produce an illegal state.
  (games as [string, string, (string | null)[], string | null][]).forEach(([blue, fp, actions, winner], i) => {
    if (i === 0) st = newSeries(bestOf, teamA, teamB, { blueTeam: blue, firstPickTeam: fp }, st.fearless);
    else st = { ...st, games: [...st.games.slice(0, -1), { ...current(st), blueTeam: blue, redTeam: blue === teamA ? teamB : teamA, firstPickTeam: fp }] };
    for (const a of actions) st = applyAction(st, a);
    if (winner) st = finishGame(st, winner, games[i + 1] ? { blueTeam: games[i + 1][0], firstPickTeam: games[i + 1][1] } : undefined);
  });
  return st;
}

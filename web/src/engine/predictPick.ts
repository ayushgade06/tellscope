import { phaseOf } from './draftTendencies';
import { teamActions, teamGames } from './context';
import { playerPool, type PlayerIndexEntry, type PoolEntry } from './pools';
import { shrinkRate } from './stats';
import { ROLES, type GameRow, type Role } from './types';

export interface LeagueModel {
  games: number;
  presence: Record<string, number>; // share of drafts where champion was picked or banned
  roleDist: Record<string, Record<Role, number>>; // P(role | champion), smoothed
  rolePrior: Record<Role, Record<string, number>>; // P(champion | role)
  phaseRate: Record<string, number>; // `${phase}|${champ}` -> share of team-games
}

/** League statistics over games in [from, asOf) and the given leagues. */
export function leagueModel(games: GameRow[], asOf: string, from?: string, leagues?: string[]): LeagueModel {
  const pres: Record<string, number> = {};
  const role: Record<string, Record<Role, number>> = {};
  const roleTot: Record<Role, number> = { TOP: 0, JGL: 0, MID: 0, BOT: 0, SUP: 0 };
  const phase: Record<string, number> = {};
  let n = 0;
  for (const g of games) {
    if (g.date >= asOf || (from && g.date < from) || (leagues?.length && !leagues.includes(g.league))) continue;
    n++;
    for (const d of g.draft) if (d.championId) pres[d.championId] = (pres[d.championId] ?? 0) + 1;
    for (const t of g.teams) {
      for (const r of t.roster) {
        role[r.championId] ??= { TOP: 0, JGL: 0, MID: 0, BOT: 0, SUP: 0 };
        role[r.championId][r.role]++;
        roleTot[r.role]++;
      }
      for (const a of teamActions(g, t.teamId)) if (a.championId) {
        const key = `${phaseOf(a.kind, a.nth)}|${a.championId}`;
        phase[key] = (phase[key] ?? 0) + 1;
      }
    }
  }
  const presence: Record<string, number> = {};
  for (const [c, k] of Object.entries(pres)) presence[c] = k / Math.max(1, n);
  const roleDist: LeagueModel['roleDist'] = {};
  const rolePrior = Object.fromEntries(ROLES.map((r) => [r, {} as Record<string, number>])) as LeagueModel['rolePrior'];
  for (const [c, rs] of Object.entries(role)) {
    const tot = ROLES.reduce((a, r) => a + rs[r], 0);
    roleDist[c] = Object.fromEntries(ROLES.map((r) => [r, (rs[r] + 0.05) / (tot + 0.25)])) as Record<Role, number>;
    for (const r of ROLES) rolePrior[r][c] = rs[r] / Math.max(1, roleTot[r]);
  }
  const phaseRate: Record<string, number> = {};
  for (const [k, v] of Object.entries(phase)) phaseRate[k] = v / Math.max(1, 2 * n);
  return { games: n, presence, roleDist, rolePrior, phaseRate };
}

export interface PickWeights { affinity: number; teamPhase: number; meta: number; roleFit: number; kappaPlayer: number; kappaTeam: number }
export const DEFAULT_WEIGHTS: PickWeights = { affinity: 1.0, teamPhase: 0.5, meta: 0.5, roleFit: 0.3, kappaPlayer: 3, kappaTeam: 6 };

export interface Prediction { championId: string; score: number; prob: number; reason: string; term: 'affinity' | 'teamPhase' | 'meta' | 'target'; evidenceN: number; playerId?: string; role?: Role }

export interface PredictInput {
  allGames: GameRow[];
  players: Map<string, PlayerIndexEntry[]>;
  lm: LeagueModel;
  asOf: string;
  from?: string;
  teamId: string; // the team whose next action we predict
  lineup: Partial<Record<Role, string>>; // that team's players by role
  enemyLineup: Partial<Record<Role, string>>; // the team they draft against (for bans)
  pickedSoFar: string[]; // this team's picks in the current game
  available: (c: string) => boolean;
  kind: 'ban' | 'pick';
  nth: number; // this team's nth ban/pick (1-based)
  weights?: PickWeights;
  name?: (id: string) => string;
  playerName?: (id: string) => string;
}

const EPS = 1e-4;

/** Assign already-locked champions to roles (greedy on role fit) to find the open roles. */
export function openRoles(picked: string[], lm: LeagueModel): Role[] {
  const open = new Set<Role>(ROLES);
  const scored = picked.map((c) => ({ c, d: lm.roleDist[c] })).sort((a, b) => Math.max(...Object.values(b.d ?? { x: 0 })) - Math.max(...Object.values(a.d ?? { x: 0 })));
  for (const { d } of scored) {
    let best: Role | null = null;
    for (const r of open) if (!best || (d?.[r] ?? 0) > (d?.[best] ?? 0)) best = r;
    if (best) open.delete(best);
  }
  return [...open];
}

function share(pool: PoolEntry[], c: string, prior: number, kappa: number) {
  const W = pool.reduce((a, p) => a + p.weight, 0);
  const e = pool.find((p) => p.championId === c);
  return { p: shrinkRate(e?.weight ?? 0, W, prior, kappa), games: e?.games ?? 0, total: pool.reduce((a, p) => a + p.games, 0) };
}

/** Top-5 next pick or ban for a team, each with the term that drove it. */
export function predictNext(inp: PredictInput, top = 5): Prediction[] {
  const w = inp.weights ?? DEFAULT_WEIGHTS;
  const nm = inp.name ?? ((x: string) => x);
  const pn = inp.playerName ?? ((x: string) => x);
  const tg = teamGames(inp.allGames, inp.teamId, { from: inp.from, to: inp.asOf });
  const phase = phaseOf(inp.kind, inp.nth);
  const teamCount: Record<string, number> = {};
  for (const { game, us } of tg) for (const a of teamActions(game, us.teamId)) if (a.championId && phaseOf(a.kind, a.nth) === phase) teamCount[a.championId] = (teamCount[a.championId] ?? 0) + 1;
  const roles = inp.kind === 'pick' ? openRoles(inp.pickedSoFar, inp.lm) : [];
  const pools = new Map<string, PoolEntry[]>();
  const poolOf = (pid: string) => {
    if (!pools.has(pid)) pools.set(pid, playerPool(inp.players.get(pid), inp.asOf, inp.from));
    return pools.get(pid)!;
  };
  const cands = new Set<string>(Object.keys(inp.lm.presence));
  for (const pid of [...Object.values(inp.lineup), ...Object.values(inp.enemyLineup)]) if (pid) for (const p of poolOf(pid)) cands.add(p.championId);
  const out: Prediction[] = [];
  for (const c of cands) {
    if (!inp.available(c)) continue;
    const meta = (inp.lm.presence[c] ?? 0) * 0.9 + 0.005;
    const tp = shrinkRate(teamCount[c] ?? 0, tg.length, inp.lm.phaseRate[`${phase}|${c}`] ?? 0, w.kappaTeam) + EPS;
    if (inp.kind === 'pick') {
      let best = { a: EPS, role: roles[0], pid: undefined as string | undefined, games: 0, total: 0 };
      for (const r of roles) {
        const pid = inp.lineup[r];
        const prior = inp.lm.rolePrior[r][c] ?? 0;
        const s = pid ? share(poolOf(pid), c, prior, w.kappaPlayer) : { p: prior, games: 0, total: 0 };
        if (s.p > best.a) best = { a: s.p + EPS, role: r, pid, games: s.games, total: s.total };
      }
      const fit = Math.max(EPS, ...roles.map((r) => inp.lm.roleDist[c]?.[r] ?? EPS));
      const terms = { affinity: w.affinity * Math.log(best.a), teamPhase: w.teamPhase * Math.log(tp), meta: w.meta * Math.log(meta) };
      const score = terms.affinity + terms.teamPhase + terms.meta + w.roleFit * Math.log(fit);
      const term = dominant(terms, { affinity: w.affinity * Math.log(0.05), teamPhase: w.teamPhase * Math.log(0.02), meta: w.meta * Math.log(0.15) });
      const reason = term === 'affinity' && best.pid ? `${pn(best.pid)} (${best.role}) played it in ${best.games} of ${best.total} games` :
        term === 'teamPhase' ? `Team took it in this phase in ${teamCount[c] ?? 0} of ${tg.length} games` :
        `Meta: in ${Math.round((inp.lm.presence[c] ?? 0) * 100)}% of league drafts`;
      out.push({ championId: c, score, prob: 0, reason, term, evidenceN: term === 'affinity' ? best.total : term === 'teamPhase' ? tg.length : inp.lm.games, playerId: best.pid, role: best.role });
    } else {
      let target = { p: EPS, pid: undefined as string | undefined, role: undefined as Role | undefined, games: 0, total: 0 };
      for (const [r, pid] of Object.entries(inp.enemyLineup) as [Role, string][]) {
        const s = share(poolOf(pid), c, inp.lm.rolePrior[r][c] ?? 0, w.kappaPlayer);
        if (s.p > target.p) target = { p: s.p + EPS, pid, role: r, games: s.games, total: s.total };
      }
      const terms = { target: Math.log(target.p), teamPhase: w.teamPhase * Math.log(tp), meta: w.meta * Math.log(meta) };
      const score = terms.target + terms.teamPhase + terms.meta;
      const term = dominant(terms, { target: Math.log(0.05), teamPhase: w.teamPhase * Math.log(0.02), meta: w.meta * Math.log(0.15) }) as Prediction['term'];
      const reason = term === 'target' && target.pid ? `Targets ${pn(target.pid)}: ${target.games} of ${target.total} games on ${nm(c)}` :
        term === 'teamPhase' ? `Team banned it in this phase in ${teamCount[c] ?? 0} of ${tg.length} games` :
        `Meta: in ${Math.round((inp.lm.presence[c] ?? 0) * 100)}% of league drafts`;
      out.push({ championId: c, score, prob: 0, reason, term, evidenceN: term === 'target' ? target.total : term === 'teamPhase' ? tg.length : inp.lm.games, playerId: target.pid, role: target.role });
    }
  }
  out.sort((a, b) => b.score - a.score || a.championId.localeCompare(b.championId));
  const z = out.reduce((a, p) => a + Math.exp(p.score), 0) || 1;
  for (const p of out) p.prob = Math.exp(p.score) / z;
  return out.slice(0, top);
}

function dominant<T extends string>(terms: Record<T, number>, base: Record<T, number>): T {
  let best: T | null = null;
  let bv = -Infinity;
  for (const k of Object.keys(terms) as T[]) {
    const lift = terms[k] - base[k];
    if (lift > bv) { bv = lift; best = k; }
  }
  return best!;
}

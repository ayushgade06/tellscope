import type { TeamGame } from './context';
import { repeatPatterns, type Pattern } from './draftTendencies';
import { playerPool, topComfort, type PlayerIndexEntry } from './pools';
import { confidence, pct, zScore } from './stats';
import type { Tell, TeamGameFeatures } from './types';

type Namer = (championId: string) => string;

const ROLE_WORD: Record<string, string> = { TOP: 'top', JGL: 'jungle', MID: 'mid', BOT: 'bot lane', SUP: 'support' };

function patternText(p: Pattern, name: Namer): string {
  switch (p.kind) {
    case 'ban1': return `Bans ${name(p.subject)} in the first rotation`;
    case 'pick1': return `Takes ${name(p.subject)} with one of their first three picks`;
    case 'firstPickRole': return `Spends their first pick on ${ROLE_WORD[p.subject] ?? p.subject}`;
    case 'g1Spend': return `Plays ${name(p.subject)} in Game 1 of Fearless series`;
  }
}

interface MacroSpec { feature: keyof TeamGameFeatures; value: string; text: string; rare: string }
export const MACRO_SPECS: MacroSpec[] = [
  { feature: 'jgStartSide', value: 'bot', text: 'Jungler starts bot-side', rare: 'Jungler rarely starts bot-side' },
  { feature: 'jgStartSide', value: 'top', text: 'Jungler starts top-side', rare: 'Jungler rarely starts top-side' },
  { feature: 'jgFirstGankLane', value: 'top', text: 'First jungle gank goes top', rare: 'First gank rarely goes top' },
  { feature: 'jgFirstGankLane', value: 'mid', text: 'First jungle gank goes mid', rare: 'First gank rarely goes mid' },
  { feature: 'jgFirstGankLane', value: 'bot', text: 'First jungle gank goes bot', rare: 'First gank rarely goes bot' },
  { feature: 'jgFirstGankLane', value: 'none', text: 'No jungle gank before 7:00', rare: 'Almost always ganks before 7:00' },
  { feature: 'firstEpic', value: 'grubs', text: 'First objective is Void Grubs', rare: 'Rarely opens on Void Grubs' },
  { feature: 'firstEpic', value: 'drake', text: 'First objective is a drake', rare: 'Rarely opens on a drake' },
  { feature: 'lvl1Shape', value: 'invade', text: 'Invades at level 1', rare: 'Never invades at level 1' },
  { feature: 'lvl1Shape', value: 'river_cover', text: 'Covers river with 3+ at level 1', rare: 'Rarely covers river at level 1' },
  { feature: 'firstScuttleSide', value: 'top', text: 'First scuttle is the top one', rare: 'Rarely takes top scuttle first' },
  { feature: 'firstScuttleSide', value: 'bot', text: 'First scuttle is the bot one', rare: 'Rarely takes bot scuttle first' },
  { feature: 'laneSwap', value: 'true', text: 'Lane-swaps in the first 4 minutes', rare: 'Never lane-swaps' },
  { feature: 'tookFirstDrake', value: 'true', text: 'Secures the game’s first drake', rare: 'Concedes the first drake' },
];

export function featureValue(f: TeamGameFeatures, key: keyof TeamGameFeatures): string | null {
  const v = f[key];
  return v == null ? null : typeof v === 'object' ? null : String(v);
}

interface Candidate { id: string; family: Tell['family']; text: string; k: number; n: number; leagueRate: number; source: string[]; sample: string[]; championId?: string; positiveOnly: boolean }

function finalize(c: Candidate): Tell {
  const rate = c.n ? c.k / c.n : 0;
  const z = zScore(rate, c.leagueRate, c.n);
  return { id: c.id, family: c.family, text: c.text, k: c.k, n: c.n, rate, leagueRate: c.leagueRate, z, confidence: confidence(c.n, z), sourceGameIds: c.source, sampleGameIds: c.sample, championId: c.championId };
}

export const tellScore = (t: Tell) => Math.abs(t.z) * Math.log(1 + t.n);

/** Ranked tells for a team: draft, Fearless and macro families, |z|·log(1+n), max 4 per family. */
export function computeTells(tg: TeamGame[], league: TeamGame[], players: Map<string, PlayerIndexEntry[]>, name: Namer, limit = 12): Tell[] {
  const cands: Candidate[] = [];
  for (const p of repeatPatterns(tg, league)) {
    cands.push({
      id: p.id, family: p.kind === 'g1Spend' ? 'fearless' : 'draft', text: patternText(p, name), k: p.k, n: p.n,
      leagueRate: p.leagueN ? p.leagueK / p.leagueN : 0, source: p.sourceGameIds, sample: p.sampleGameIds,
      championId: p.kind === 'firstPickRole' ? undefined : p.subject, positiveOnly: true,
    });
  }
  // Fearless: off-comfort picks late in series.
  const late = (x: TeamGame[]) => x.filter((t) => t.game.fearless && t.game.gameNumber >= 3);
  const offComfort = (x: TeamGame[]) => {
    let k = 0, n = 0;
    const ids = new Set<string>();
    for (const { game, us } of x)
      for (const r of us.roster) {
        n++;
        if (!topComfort(playerPool(players.get(r.playerId), game.date)).includes(r.championId)) { k++; ids.add(game.gameId); }
      }
    return { k, n, ids: [...ids] };
  };
  const tl = late(tg);
  if (tl.length >= 3) {
    const t = offComfort(tl);
    const l = offComfort(late(league));
    cands.push({ id: 'fearless:offComfortLate', family: 'fearless', text: 'Plays off-comfort champions in Games 3–5', k: t.k, n: t.n, leagueRate: l.n ? l.k / l.n : 0, source: t.ids, sample: tl.map((x) => x.game.gameId), positiveOnly: false });
  }
  // Macro plan signature.
  for (const s of MACRO_SPECS) {
    const has = tg.filter((t) => featureValue(t.us.features, s.feature) != null);
    const hit = has.filter((t) => featureValue(t.us.features, s.feature) === s.value);
    const lh = league.filter((t) => featureValue(t.us.features, s.feature) != null);
    const lk = lh.filter((t) => featureValue(t.us.features, s.feature) === s.value).length;
    if (has.length < 4) continue;
    const lr = lh.length ? lk / lh.length : 0;
    const rate = hit.length / has.length;
    cands.push({ id: `macro:${s.feature}:${s.value}`, family: 'macro', text: rate >= lr ? s.text : s.rare, k: hit.length, n: has.length, leagueRate: lr, source: hit.map((t) => t.game.gameId), sample: has.map((t) => t.game.gameId), positiveOnly: false });
  }
  const tells = cands.map((c) => ({ t: finalize(c), c })).filter(({ t, c }) => (c.positiveOnly ? t.z > 0 : true) && t.n >= 3).map(({ t }) => t);
  tells.sort((a, b) => tellScore(b) - tellScore(a));
  const perFamily: Record<string, number> = {};
  const out: Tell[] = [];
  const seen = new Set<string>();
  for (const t of tells) {
    const dedupe = t.id.replace(/:(top|bot|mid|none|grubs|drake|invade|river_cover|true)$/, '');
    if (t.family === 'macro' && seen.has(dedupe)) continue; // one value per macro feature
    if ((perFamily[t.family] ?? 0) >= 4) continue;
    perFamily[t.family] = (perFamily[t.family] ?? 0) + 1;
    seen.add(dedupe);
    out.push(t);
    if (out.length >= limit) break;
  }
  return out;
}

export function tellSentence(t: Tell): string {
  return `${t.text} in ${t.k}/${t.n} games (${pct(t.rate)}), league ${pct(t.leagueRate)}`;
}

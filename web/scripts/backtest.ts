// Node runner: rolling-origin backtest over the real artifacts -> public/data/backtest.json.
// Tunes κ and pick weights on the earliest 50% of target games, reports the latest 50% (holdout).
import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { BT_FEATURES, planCases, runPickBacktest, scorePlanCases, summarize, summarizePicks } from '../src/engine/backtest';
import { DEFAULT_KAPPAS, type Kappas } from '../src/engine/planRead';
import { indexPlayers } from '../src/engine/pools';
import { DEFAULT_WEIGHTS, type PickWeights } from '../src/engine/predictPick';
import type { Core } from '../src/engine/types';

const dir = resolve(process.argv[2] ?? 'public/data');
const core: Core = JSON.parse(readFileSync(resolve(dir, 'core.json'), 'utf8'));
const games = core.games;
const cutoff = core.archetypes.backtest.cutoff;
const btArch = new Map<string, string>();
for (const [a, cs] of Object.entries(core.archetypes.backtest.members)) for (const c of cs) btArch.set(c, a);
const archetypeOf = (c: string) => btArch.get(c) ?? null;

const targets = games.filter((g) => g.date >= cutoff);
const half = Math.floor(targets.length / 2);
const tune = targets.slice(0, half);
const holdout = targets.slice(half);
const t0 = Date.now();
const log = (m: string) => console.log(`[${((Date.now() - t0) / 1000).toFixed(0)}s] ${m}`);
log(`${targets.length} target games from ${cutoff}: tune ${tune.length}, holdout ${holdout.length}`);

// --- tune κ on the tune half (mean log-loss over plan features)
const tuneCases = planCases(games, tune, archetypeOf);
log(`cached ${tuneCases.length} tune cases`);
const grid = [4, 8, 16, 32, 64, 128];
let best: { k: Kappas; ll: number } = { k: DEFAULT_KAPPAS, ll: Infinity };
for (const team of grid) for (const archetype of grid) for (const champion of grid) {
  const k = { team, archetype, champion };
  const rows = scorePlanCases(tuneCases, k);
  const ll = BT_FEATURES.reduce((a, f) => a + summarize(f, 'full', rows[f].full).logloss, 0) / BT_FEATURES.length;
  if (ll < best.ll - 1e-9) best = { k, ll };
}
log(`chosen kappas ${JSON.stringify(best.k)} (tune log-loss ${best.ll.toFixed(4)})`);

// --- tune pick weights on a sample of the tune half
const players = indexPlayers(games);
const tuneSample = tune.filter((_, i) => i % 3 === 0);
let bestW: { w: PickWeights; top5: number } = { w: DEFAULT_WEIGHTS, top5: -1 };
for (const teamPhase of [0.25, 0.5, 1]) for (const meta of [0.25, 0.5, 1]) {
  const w = { ...DEFAULT_WEIGHTS, teamPhase, meta };
  const s = summarizePicks(runPickBacktest(games, tuneSample, w, players));
  if (s.model.top5 > bestW.top5 + 1e-9) bestW = { w, top5: s.model.top5 };
}
log(`chosen pick weights ${JSON.stringify(bestW.w)} (tune top-5 ${bestW.top5.toFixed(3)})`);

// --- holdout report
const rows = scorePlanCases(planCases(games, holdout, archetypeOf), best.k);
const metrics = BT_FEATURES.flatMap((f) => [
  summarize(f, 'Tellscope (draft-conditioned)', rows[f].full),
  summarize(f, 'Team baseline (no draft)', rows[f].team),
  summarize(f, 'League baseline', rows[f].league),
]);
const picks = summarizePicks(runPickBacktest(games, holdout, bestW.w, players));
log(`holdout picks n=${picks.n} top1 ${picks.model.top1.toFixed(3)} top5 ${picks.model.top5.toFixed(3)} (meta top5 ${picks.metaOnly.top5.toFixed(3)})`);
for (const m of metrics) log(`${m.target.padEnd(16)} ${m.model.padEnd(30)} n=${m.n} acc=${m.acc.toFixed(3)} ll=${m.logloss.toFixed(3)} brier=${m.brier.toFixed(3)}`);

const out = {
  schemaVersion: 1, generatedAt: new Date().toISOString(),
  window: { cutoff, from: holdout[0]?.date, to: holdout.at(-1)?.date, tuneGames: tune.length, holdoutGames: holdout.length, historyDays: 365 },
  chosen: { kappas: best.k, pickWeights: bestW.w },
  metrics, picks,
  notes: 'Rolling origin: each prediction uses only games dated before the target game. Archetypes for the backtest are computed only from games before the cutoff. Tuned on the earliest 50% of target games, reported on the latest 50%. 95% CIs: percentile bootstrap, 1,000 resamples, seed 42.',
};
writeFileSync(resolve(dir, 'backtest.json'), JSON.stringify(out, null, 1));
log('wrote backtest.json');

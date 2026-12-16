import { motion } from 'motion/react';
import { useData } from '../data/store';
import { FEATURE_LABEL, VALUE_LABEL } from '../engine/planRead';
import type { PlanPrediction } from '../engine/types';
import { useEvidence } from './Evidence';
import { EvidenceChip, pctx, Tip } from './kit';

const LEVEL_LABEL = { champion: 'this jungler', archetype: 'jungler style', team: 'team habit', league: 'league' } as const;

/** One plan feature: distribution bars against the league tick, plus the evidence mix strip. */
export function PlanRow({ p, teamId, jungler }: { p: PlanPrediction; teamId: string; jungler?: string | null }) {
  const d = useData();
  const ev = useEvidence();
  const entries = Object.entries(p.distribution).sort((a, b) => b[1] - a[1]);
  const top = entries[0];
  const nSrc = p.sourceGameIds.length;
  const hits = p.sourceGameIds.filter((id) => {
    const g = d.gameById.get(id);
    const us = g?.teams.find((t) => t.teamId === teamId);
    return us && String(us.features[p.feature]) === top[0];
  });
  return (
    <div className="grid gap-3 border-b border-line py-4 last:border-0 sm:grid-cols-[160px_minmax(0,1fr)_auto] sm:items-start">
      <div>
        <h4 className="text-lg font-semibold">{FEATURE_LABEL[p.feature]}</h4>
        {p.draftInvariant && jungler && <p className="text-[12px] text-muted">Same read with any jungler</p>}
      </div>
      <div className="flex flex-col gap-1.5">
        {entries.map(([k, v], i) => (
          <div key={k} className="grid grid-cols-[96px_minmax(0,1fr)_44px] items-center gap-3 text-[14px]">
            <span className={i === 0 ? 'font-semibold text-ink' : 'text-muted'}>{VALUE_LABEL[k] ?? k}</span>
            <span className="relative h-2.5 rounded-sm bg-line/70">
              <motion.span className="absolute inset-y-0 left-0 rounded-sm" style={{ background: i === 0 ? 'var(--color-chalk)' : 'var(--color-muted)', opacity: i === 0 ? 1 : 0.45 }} initial={false} animate={{ width: `${v * 100}%` }} transition={{ type: 'spring', stiffness: 260, damping: 30 }} />
              <Tip content={`League: ${pctx(p.leagueDistribution[k] ?? 0)}`}>
                <span className="absolute -top-1 h-[18px] w-0.5 bg-ink/80" style={{ left: `calc(${(p.leagueDistribution[k] ?? 0) * 100}% - 1px)` }} />
              </Tip>
            </span>
            <span className="num text-right text-[17px]">{pctx(v)}</span>
          </div>
        ))}
        <div className="mt-1 flex h-1.5 overflow-hidden rounded-full" aria-label={`Evidence: ${p.evidenceMix.map((l) => `${LEVEL_LABEL[l.level]} ${pctx(l.weight)}`).join(', ')}`}>
          {p.evidenceMix.filter((l) => l.weight > 0.005).map((l) => (
            <Tip key={l.level} content={`${pctx(l.weight)} from ${LEVEL_LABEL[l.level]} (${l.n} games)`}>
              <span style={{ width: `${l.weight * 100}%`, background: { champion: 'var(--color-chalk)', archetype: '#c9b04a', team: 'var(--color-blue-side)', league: 'var(--color-line-strong)' }[l.level] }} />
            </Tip>
          ))}
        </div>
        <p className="text-[12px] text-faint">Evidence: {p.evidenceMix.filter((l) => l.weight > 0.005).map((l) => `${LEVEL_LABEL[l.level]} ${pctx(l.weight)}`).join(', ')}</p>
      </div>
      <div className="sm:pt-0.5">
        {nSrc > 0 && (
          <EvidenceChip
            k={hits.length} n={nSrc} label={FEATURE_LABEL[p.feature]}
            confidence={nSrc >= 8 ? 'high' : nSrc >= 4 ? 'medium' : 'low'}
            onClick={() => ev({ title: `${FEATURE_LABEL[p.feature]}: ${VALUE_LABEL[top[0]] ?? top[0]}`, detail: p.sourceLevel === 'champion' && jungler ? `${d.teamName(teamId)} games with ${d.champName(jungler)} in the jungle` : p.sourceLevel === 'archetype' && jungler ? `${d.teamName(teamId)} games with a ${d.archetypeOf(jungler)} style jungler` : `All ${d.teamName(teamId)} games in view`, gameIds: p.sourceGameIds, hitIds: hits, teamId })}
          />
        )}
      </div>
    </div>
  );
}

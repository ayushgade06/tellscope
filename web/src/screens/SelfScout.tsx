import { useMemo } from 'react';
import { useNavigate, useParams } from 'react-router';
import { useData } from '../data/store';
import { allTeamSides, teamGames } from '../engine/context';
import { FEATURE_LABEL, VALUE_LABEL } from '../engine/planRead';
import { readability } from '../engine/readability';
import { computeTells } from '../engine/tells';
import { FilterBar } from '../ui/FilterBar';
import { DEFAULT_US, useFilters } from '../ui/filters';
import { EmptyState, pctx } from '../ui/kit';
import { TeamSelect } from '../ui/TeamSelect';
import { TellRow } from './Dossier';

/** The same lens pointed at your own team: what an opponent's analyst can read from your games. */
export function SelfScout() {
  const d = useData();
  const nav = useNavigate();
  const team = useParams().team ?? DEFAULT_US;
  const f = useFilters();
  const tg = useMemo(() => teamGames(d.games, team, f.team), [d.games, team, f.key]); // eslint-disable-line react-hooks/exhaustive-deps
  const league = useMemo(() => allTeamSides(d.games, f.window), [d.games, f.key]); // eslint-disable-line react-hooks/exhaustive-deps
  const tells = useMemo(() => computeTells(tg, league, d.players, d.champName), [tg, league, d]);
  const read = useMemo(() => readability(tg, league), [tg, league]);
  const leaks = [...read.features].sort((a, b) => b.index - a.index);
  return (
    <div className="mx-auto flex max-w-[1240px] flex-col gap-6">
      <header className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center gap-3">
          <h1 className="text-[44px] leading-none font-bold">Self-scout</h1>
          <TeamSelect label="Team" value={team} onChange={(t) => nav(`/self/${t}?${new URLSearchParams(location.search)}`)} />
        </div>
        <p className="max-w-[62ch] text-muted">What another team’s analyst can read from {d.teamName(team)}’s last {tg.length} games. The most readable habits are the ones worth breaking.</p>
      </header>
      <FilterBar />
      {tg.length === 0 ? <EmptyState title="No games match these filters">Widen the time window.</EmptyState> : (
        <div className="grid gap-10 lg:grid-cols-[minmax(0,1fr)_340px]">
          <section aria-labelledby="st-h">
            <h2 id="st-h" className="mb-3 text-2xl font-semibold">Your tells</h2>
            <ol className="flex flex-col">{tells.map((t) => <TellRow key={t.id} t={t} teamId={team} />)}</ol>
          </section>
          <section aria-labelledby="leak-h" className="flex flex-col gap-3">
            <h2 id="leak-h" className="text-2xl font-semibold">Most predictable early game</h2>
            {leaks.map((l) => {
              const top = Object.entries(l.team).sort((a, b) => b[1] - a[1])[0];
              return (
                <div key={l.feature} className="flex flex-col gap-0.5 border-b border-line pb-2">
                  <div className="flex items-baseline justify-between"><span className="font-medium">{FEATURE_LABEL[l.feature]}</span><span className="num text-2xl text-chalk">{Math.round(l.index * 100)}</span></div>
                  <span className="text-[13px] text-muted">{VALUE_LABEL[top[0]] ?? top[0]} in {pctx(top[1])} of {l.n} games (league {pctx(l.league[top[0]] ?? 0)})</span>
                </div>
              );
            })}
          </section>
        </div>
      )}
    </div>
  );
}

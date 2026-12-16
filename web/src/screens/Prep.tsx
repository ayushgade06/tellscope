import { Printer } from 'lucide-react';
import { useMemo } from 'react';
import { useData } from '../data/store';
import { denyCandidates, denyText } from '../engine/deny';
import { byGameNumber, poolRunway } from '../engine/fearless';
import { FEATURE_LABEL, predictAll, VALUE_LABEL } from '../engine/planRead';
import { computeTells } from '../engine/tells';
import { FilterBar } from '../ui/FilterBar';
import { useMatchup } from '../ui/filters';
import { Button, ChampIcon, EmptyState, fmtDate, pctx } from '../ui/kit';
import { ROLE_LABEL, useOpponent } from './Dossier';

/** One printable page for the pre-match meeting. */
export function Prep() {
  const d = useData();
  const { us, them } = useMatchup();
  const o = useOpponent(them);
  const tells = useMemo(() => computeTells(o.tg, o.league, d.players, d.champName, 8), [o, d]);
  const plan = useMemo(() => predictAll({ team: o.tg, league: o.league, jungler: null, archetypeOf: d.archetypeOf, kappas: d.kappas }), [o, d]);
  const deny = useMemo(() => (o.lineup ? denyCandidates(o.lineup, new Set(), d.players, o.asOf, o.from, 5) : []), [o, d]);
  const runway = useMemo(() => (o.lineup ? poolRunway(o.lineup, new Set(), d.players, o.asOf, o.from) : []), [o, d]);
  const gn = useMemo(() => byGameNumber(o.tg, d.games, d.players), [o, d]);
  if (!o.tg.length) return <EmptyState title="No games match these filters">Widen the time window.</EmptyState>;
  return (
    <div className="mx-auto flex max-w-[980px] flex-col gap-5 print:max-w-none print:gap-3 print:text-[11px]">
      <div className="no-print flex flex-wrap items-center justify-between gap-3">
        <FilterBar showGameNumber={false} />
        <Button variant="primary" onClick={() => window.print()}><Printer size={15} />Print or save as PDF</Button>
      </div>
      <article className="flex flex-col gap-5 rounded-md border border-line bg-surface/60 p-6 print:border-0 print:p-0">
        <header className="flex flex-wrap items-end justify-between gap-2 border-b border-line-strong pb-3 print:border-black">
          <h1 className="text-[38px] leading-none font-bold print:text-[26px]">{d.teamName(us)} vs {d.teamName(them)}</h1>
          <p className="text-[13px] text-muted print:text-black">{o.tg.length} {d.teamName(them)} games from {fmtDate(o.from!)} to {fmtDate(o.tg.at(-1)!.game.date)}. Tellscope prep sheet.</p>
        </header>
        <div className="grid gap-6 md:grid-cols-2 print:grid-cols-2">
          <section>
            <h2 className="mb-2 text-xl font-semibold">Their tells</h2>
            <ol className="flex flex-col gap-1.5 text-[14px] print:text-[11px]">
              {tells.map((t) => <li key={t.id} className="flex gap-2"><span className="w-12 shrink-0 font-mono text-[12px] text-muted print:text-black">{t.k}/{t.n}</span><span>{t.text} <span className="text-muted print:text-black">(league {pctx(t.leagueRate)})</span></span></li>)}
            </ol>
          </section>
          <section>
            <h2 className="mb-2 text-xl font-semibold">Early game</h2>
            <ul className="flex flex-col gap-1.5 text-[14px] print:text-[11px]">
              {plan.map((p) => {
                const [k, v] = Object.entries(p.distribution).sort((a, b) => b[1] - a[1])[0];
                return <li key={p.feature} className="flex gap-2"><span className="w-28 shrink-0 text-muted print:text-black">{FEATURE_LABEL[p.feature]}</span><span><b>{VALUE_LABEL[k] ?? k}</b> {pctx(v)} <span className="text-muted print:text-black">(league {pctx(p.leagueDistribution[k] ?? 0)}, {p.evidenceMix[2].n} games)</span></span></li>;
              })}
            </ul>
          </section>
          <section>
            <h2 className="mb-2 text-xl font-semibold">Ban targets</h2>
            <ul className="flex flex-col gap-1.5 text-[14px] print:text-[11px]">
              {deny.map((x) => <li key={x.playerId + x.championId} className="flex items-center gap-2"><ChampIcon id={x.championId} size={22} /><span>{denyText(x, d.champName, d.playerName)} <span className="text-muted print:text-black">({x.games}/{x.total} games)</span></span></li>)}
              {!deny.length && <li className="text-muted">No single ban thins a pool much.</li>}
            </ul>
          </section>
          <section>
            <h2 className="mb-2 text-xl font-semibold">Fearless</h2>
            <table className="w-full text-[13px] print:text-[11px]">
              <thead><tr className="text-left text-muted print:text-black"><th className="font-medium">Game</th><th className="font-medium">n</th><th className="font-medium">Comfort</th><th className="font-medium">New</th><th className="font-medium">Meta</th></tr></thead>
              <tbody>{gn.map((s) => <tr key={s.label} className="border-t border-line"><td>{s.label}</td><td className="font-mono">{s.n}</td><td>{s.n ? pctx(s.comfortShare) : '–'}</td><td>{s.n ? pctx(s.newShare) : '–'}</td><td>{s.n ? pctx(s.metaShare) : '–'}</td></tr>)}</tbody>
            </table>
          </section>
          <section className="md:col-span-2 print:col-span-2">
            <h2 className="mb-2 text-xl font-semibold">Comfort pools</h2>
            <div className="grid gap-2 sm:grid-cols-5">
              {runway.map((r) => (
                <div key={r.playerId}>
                  <div className="text-[13px]"><span className="text-muted print:text-black">{ROLE_LABEL[r.role]}</span> <b>{d.playerName(r.playerId)}</b></div>
                  <div className="mt-1 flex flex-wrap gap-0.5">{r.comfort.slice(0, 8).map((c) => <ChampIcon key={c} id={c} size={24} />)}</div>
                </div>
              ))}
            </div>
          </section>
        </div>
        <footer className="border-t border-line pt-2 text-[11px] text-faint print:text-black">{d.manifest.attribution}</footer>
      </article>
    </div>
  );
}

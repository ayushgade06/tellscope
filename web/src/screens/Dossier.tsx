import { Tabs } from 'radix-ui';
import { useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { loadTrails } from '../data/load';
import { useData } from '../data/store';
import { allTeamSides, latestLineup, teamGames, type TeamGame } from '../engine/context';
import { banPickTable, flexPicks, PHASE_LABEL, PHASES, rolePickOrder, targetBanRate } from '../engine/draftTendencies';
import { byGameNumber, poolRunway } from '../engine/fearless';
import { FEATURE_LABEL, predictAll } from '../engine/planRead';
import { playerPool } from '../engine/pools';
import { readability } from '../engine/readability';
import { computeTells } from '../engine/tells';
import { ROLES, type Role, type Tell, type TrailFile } from '../engine/types';
import { useEvidence } from '../ui/Evidence';
import { FilterBar } from '../ui/FilterBar';
import { useFilters, useMatchup } from '../ui/filters';
import { ChampIcon, ConfidenceMark, cx, EmptyState, EvidenceChip, fmtDate, LeagueTickBar, pctx, Tip } from '../ui/kit';
import { GhostMap, trailPts } from '../ui/map/GhostMap';
import { PlanRow } from '../ui/PlanPanel';

const TABS = [
  { value: 'tells', label: 'Tells' },
  { value: 'draft', label: 'Draft' },
  { value: 'fearless', label: 'Fearless' },
  { value: 'players', label: 'Players' },
  { value: 'plan', label: 'Early game' },
];
export const ROLE_LABEL: Record<Role, string> = { TOP: 'Top', JGL: 'Jungle', MID: 'Mid', BOT: 'Bot', SUP: 'Support' };

/** Shared view model for the opponent under the current filters. */
export function useOpponent(them: string) {
  const d = useData();
  const f = useFilters();
  return useMemo(() => {
    const tg = teamGames(d.games, them, f.team);
    const league = allTeamSides(d.games, f.window);
    const asOf = new Date(Date.parse(d.latestDate) + 86_400_000).toISOString();
    const lineup = latestLineup(d.games, them);
    return { tg, league, asOf, lineup, from: f.window.from };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [d, them, f.key]);
}

export function Dossier() {
  const d = useData();
  const { us, them } = useMatchup();
  const [sp, setSp] = useSearchParams();
  const tab = sp.get('tab') ?? 'tells';
  const o = useOpponent(them);
  const wins = o.tg.filter((t) => t.us.win).length;
  const read = useMemo(() => readability(o.tg, o.league), [o]);
  const info = d.team(them);

  return (
    <div className="mx-auto flex max-w-[1240px] flex-col gap-6">
      <header className="flex flex-wrap items-end justify-between gap-x-8 gap-y-4">
        <div>
          <h1 className="text-[44px] leading-none font-bold">{d.teamName(them)}</h1>
          <p className="mt-2 text-muted">
            {info?.league}. <span className="font-mono text-ink">{o.tg.length}</span> games in view, {wins}–{o.tg.length - wins}.
            {o.tg.length > 0 && <> Latest {fmtDate(o.tg.at(-1)!.game.date)}.</>}
          </p>
        </div>
        <Tip content="How predictable their early game is: 100% means they do the same thing every game. Average of the five early-game reads.">
          <div className="flex items-baseline gap-2">
            <span className="num text-[44px] leading-none font-semibold text-chalk">{Math.round(read.composite * 100)}</span>
            <span className="text-muted">readability</span>
          </div>
        </Tip>
      </header>
      <FilterBar />
      <Tabs.Root value={tab} onValueChange={(v) => { const n = new URLSearchParams(sp); if (v === 'tells') n.delete('tab'); else n.set('tab', v); setSp(n, { replace: true }); }}>
        <Tabs.List aria-label="Dossier sections" className="no-print flex gap-1 overflow-x-auto overflow-y-hidden border-b border-line">
          {TABS.map((t) => (
            <Tabs.Trigger key={t.value} value={t.value} className="relative h-11 shrink-0 px-4 font-display text-[19px] font-semibold text-muted transition-colors hover:text-ink data-[state=active]:text-ink data-[state=active]:after:absolute data-[state=active]:after:inset-x-3 data-[state=active]:after:bottom-0 data-[state=active]:after:h-0.5 data-[state=active]:after:bg-chalk">
              {t.label}
            </Tabs.Trigger>
          ))}
        </Tabs.List>
        {o.tg.length === 0 ? (
          <div className="pt-6"><EmptyState title="No games match these filters">Widen the time window or reset the side, pick-order and game filters.</EmptyState></div>
        ) : (
          <div className="pt-6">
            <Tabs.Content value="tells"><TellsTab them={them} o={o} us={us} /></Tabs.Content>
            <Tabs.Content value="draft"><DraftTab them={them} o={o} /></Tabs.Content>
            <Tabs.Content value="fearless"><FearlessTab them={them} o={o} /></Tabs.Content>
            <Tabs.Content value="players"><PlayersTab them={them} o={o} /></Tabs.Content>
            <Tabs.Content value="plan"><PlanTab them={them} o={o} /></Tabs.Content>
          </div>
        )}
      </Tabs.Root>
    </div>
  );
}

type O = ReturnType<typeof useOpponent>;

const FAMILY = { draft: { label: 'Draft', color: 'var(--color-blue-side)' }, fearless: { label: 'Fearless', color: 'var(--color-red-side)' }, macro: { label: 'Early game', color: 'var(--color-chalk)' } };

function TellsTab({ them, o, us }: { them: string; o: O; us: string }) {
  const d = useData();
  const tells = useMemo(() => computeTells(o.tg, o.league, d.players, d.champName), [o, d]);
  if (!tells.length) return <EmptyState title="Nothing stands out yet">With {o.tg.length} games in view no habit clears the bar. Widen the time window to read more games.</EmptyState>;
  return (
    <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_300px]">
      <ol className="flex flex-col" aria-label="Tells ranked by strength">
        {tells.map((t) => <TellRow key={t.id} t={t} teamId={them} />)}
      </ol>
      <aside className="flex flex-col gap-4 text-[14px] text-muted">
        <p>A tell is something {d.teamName(them)} does more often than the league, in the games in view. Ranked by how far it is from the league and how many games back it.</p>
        <p>The bar is their rate; the white tick is the league. Click a count to see every game behind it, and replay any of them.</p>
        <Link to={`/series/${us}/${them}`} className="font-medium text-chalk hover:underline">Use these in a Fearless series simulation</Link>
      </aside>
    </div>
  );
}

export function TellRow({ t, teamId }: { t: Tell; teamId: string }) {
  const ev = useEvidence();
  const fam = FAMILY[t.family];
  const pickCount = t.id === 'fearless:offComfortLate';
  return (
    <li className="grid grid-cols-[34px_minmax(0,1fr)] gap-x-3 gap-y-2 border-b border-line py-4 first:pt-0 sm:grid-cols-[34px_minmax(0,1fr)_auto]">
      <span className="pt-0.5">{t.championId ? <ChampIcon id={t.championId} size={34} /> : <span className="grid size-[34px] place-items-center rounded-sm ring-1 ring-line-strong" style={{ color: fam.color }}><span className="size-2 rounded-full bg-current" /></span>}</span>
      <div className="flex min-w-0 flex-col gap-1.5">
        <p className="text-[17px] leading-snug font-medium">{t.text}</p>
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[13px] text-muted">
          <span style={{ color: fam.color }}>{fam.label}</span>
          <LeagueTickBar rate={t.rate} league={t.leagueRate} label={`${pctx(t.rate)} of ${pickCount ? 'picks' : 'games'}, league ${pctx(t.leagueRate)}`} />
          <span><span className="text-ink">{pctx(t.rate)}</span> vs league {pctx(t.leagueRate)}</span>
          <ConfidenceMark c={t.confidence} />
        </div>
      </div>
      <div className="col-start-2 sm:col-start-3 sm:row-start-1">
        <EvidenceChip k={t.k} n={t.n} confidence={t.confidence} label={t.text} onClick={() => ev({ title: t.text, detail: pickCount ? `${t.k} of ${t.n} picks in Games 3–5` : `${t.k} of ${t.n} games`, gameIds: t.sampleGameIds, hitIds: t.sourceGameIds, teamId })} />
      </div>
    </li>
  );
}

function DraftTab({ them, o }: { them: string; o: O }) {
  const d = useData();
  const ev = useEvidence();
  const rows = useMemo(() => banPickTable(o.tg).slice(0, 20), [o]);
  const order = useMemo(() => rolePickOrder(o.tg), [o]);
  const flex = useMemo(() => flexPicks(o.tg).slice(0, 8), [o]);
  const tb = useMemo(() => targetBanRate(o.tg, d.players, o.from), [o, d]);
  const n = o.tg.length;
  return (
    <div className="grid gap-10 xl:grid-cols-[minmax(0,1fr)_380px]">
      <section aria-labelledby="heat-h">
        <h2 id="heat-h" className="text-2xl font-semibold">Bans and picks by phase</h2>
        <p className="mb-3 text-[14px] text-muted">Share of their {n} games where they banned or picked the champion in that phase. Click a cell for the games.</p>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[520px] border-separate border-spacing-0.5 text-[14px]">
            <thead>
              <tr className="text-left text-[13px] text-muted">
                <th className="py-1 font-medium">Champion</th>
                {PHASES.map((p) => <th key={p} className="w-[18%] px-2 py-1 text-center font-medium">{PHASE_LABEL[p]}</th>)}
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.championId}>
                  <th scope="row" className="py-0.5 pr-3 text-left font-normal"><span className="flex items-center gap-2"><ChampIcon id={r.championId} size={24} /><span className="truncate">{d.champName(r.championId)}</span></span></th>
                  {PHASES.map((p) => {
                    const k = r.counts[p];
                    const isBan = p.startsWith('ban');
                    return (
                      <td key={p} className="p-0">
                        {k > 0 ? (
                          <button
                            onClick={() => ev({ title: `${d.champName(r.championId)}, ${PHASE_LABEL[p].toLowerCase()}`, detail: `${k} of ${n} games`, gameIds: r.gameIds[p], teamId: them })}
                            className="flex h-8 w-full items-center justify-center rounded-sm font-mono text-[12.5px] hover:ring-1 hover:ring-chalk"
                            style={{ background: `color-mix(in srgb, ${isBan ? 'var(--color-red-side)' : 'var(--color-blue-side)'} ${Math.round(12 + 70 * Math.min(1, k / n))}%, transparent)` }}
                            aria-label={`${d.champName(r.championId)} ${PHASE_LABEL[p]}: ${k} of ${n} games`}
                          >{k}</button>
                        ) : <span className="block h-8 rounded-sm bg-line/30" />}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
      <div className="flex flex-col gap-10">
        <section aria-labelledby="order-h">
          <h2 id="order-h" className="text-2xl font-semibold">Which role each pick goes to</h2>
          <table className="mt-3 w-full text-[14px]">
            <thead><tr className="text-[13px] text-muted"><th className="text-left font-medium">Pick</th>{ROLES.map((r) => <th key={r} className="font-medium">{ROLE_LABEL[r]}</th>)}</tr></thead>
            <tbody>
              {order.map((row, i) => {
                const tot = Object.values(row).reduce((a, b) => a + b, 0) || 1;
                const max = Math.max(...Object.values(row));
                return (
                  <tr key={i} className="border-t border-line">
                    <td className="py-1.5 font-display text-[16px]">{i + 1}</td>
                    {ROLES.map((r) => <td key={r} className={cx('text-center font-mono text-[12.5px]', row[r] === max && row[r] > 0 ? 'text-chalk' : 'text-muted')}>{row[r] ? pctx(row[r] / tot) : '–'}</td>)}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </section>
        <section aria-labelledby="tb-h" className="flex flex-col gap-2">
          <h2 id="tb-h" className="text-2xl font-semibold">Target bans</h2>
          <p className="text-[14px] text-muted">How often their bans hit one of the opposing player’s three most-played champions at the time.</p>
          <div className="flex items-center gap-3">
            <span className="num text-3xl text-chalk">{pctx(tb.rate)}</span>
            <EvidenceChip k={tb.k} n={tb.n} label="Target bans" onClick={() => ev({ title: 'Bans aimed at a player’s comfort pick', detail: `${tb.k} of ${tb.n} bans`, gameIds: o.tg.map((t) => t.game.gameId), hitIds: tb.gameIds, teamId: them })} />
          </div>
        </section>
        {flex.length > 0 && (
          <section aria-labelledby="flex-h">
            <h2 id="flex-h" className="text-2xl font-semibold">Flex picks</h2>
            <ul className="mt-2 flex flex-col gap-1.5">
              {flex.map((f) => (
                <li key={f.championId} className="flex items-center gap-2 text-[14px]">
                  <ChampIcon id={f.championId} size={24} /><span className="w-28 truncate">{d.champName(f.championId)}</span>
                  <span className="text-muted">{Object.entries(f.roles).map(([r, k]) => `${ROLE_LABEL[r as Role]} ${k}`).join(', ')}</span>
                </li>
              ))}
            </ul>
          </section>
        )}
      </div>
    </div>
  );
}

function FearlessTab({ them, o }: { them: string; o: O }) {
  const d = useData();
  const ev = useEvidence();
  const stats = useMemo(() => byGameNumber(o.tg, d.games, d.players), [o, d]);
  const runway = useMemo(() => (o.lineup ? poolRunway(o.lineup, new Set(), d.players, o.asOf, o.from) : []), [o, d]);
  const fearlessN = o.tg.filter((t) => t.game.fearless).length;
  if (!fearlessN) return <EmptyState title="No Fearless games in view">{d.teamName(them)} has no Fearless series under these filters.</EmptyState>;
  return (
    <div className="grid gap-10 xl:grid-cols-[minmax(0,1fr)_420px]">
      <section aria-labelledby="gn-h">
        <h2 id="gn-h" className="text-2xl font-semibold">How their drafts change through a series</h2>
        <p className="mb-4 text-[14px] text-muted">Share of their picks in each game that were a player’s top-3 comfort champion, a champion that player had never played in this data, or a top-20 league pick of the last 60 days.</p>
        <div className="flex flex-col">
          {stats.map((s) => (
            <div key={s.label} className="grid grid-cols-[56px_minmax(0,1fr)] gap-x-4 gap-y-2 border-b border-line py-4 sm:grid-cols-[56px_minmax(0,1fr)_minmax(0,220px)]">
              <div>
                <span className="num block text-[32px] leading-none font-semibold">{s.label}</span>
                <button className="mt-1 font-mono text-[12px] text-muted hover:text-chalk" onClick={() => ev({ title: `${d.teamName(them)} in ${s.label}`, gameIds: s.gameIds, teamId: them })} disabled={!s.n}>n={s.n}</button>
              </div>
              {s.n ? (
                <>
                  <div className="flex flex-col gap-1.5 text-[13.5px]">
                    {([['Comfort', s.comfortShare, 'var(--color-blue-side)'], ['Never played before', s.newShare, 'var(--color-red-side)'], ['League meta', s.metaShare, 'var(--color-muted)']] as const).map(([l, v, c]) => (
                      <div key={l} className="grid grid-cols-[130px_minmax(0,1fr)_40px] items-center gap-3">
                        <span className="text-muted">{l}</span><LeagueTickBar rate={v} color={c} width={220} label={`${l} ${pctx(v)}`} /><span className="num text-right text-[16px]">{pctx(v)}</span>
                      </div>
                    ))}
                  </div>
                  <div className="col-start-2 sm:col-start-3">
                    <span className="text-[12px] text-muted">Most common early bans</span>
                    <div className="mt-1 flex flex-wrap gap-1">
                      {s.topBans.map((b) => <ChampIcon key={b.championId} id={b.championId} size={30} title={`${d.champName(b.championId)}: banned in ${b.k} of ${s.n}`} badge={<span className="absolute right-0 bottom-0 bg-slate/85 px-0.5 font-mono text-[9px] text-ink">{b.k}</span>} />)}
                    </div>
                  </div>
                </>
              ) : <span className="text-[14px] text-faint">No games at this point of a series.</span>}
            </div>
          ))}
        </div>
      </section>
      <section aria-labelledby="rw-h">
        <h2 id="rw-h" className="text-2xl font-semibold">Pool runway</h2>
        <p className="mb-4 text-[14px] text-muted">Each player’s comfort champions (3+ games in the window). In Fearless, every pick burns one; this is how many they start a series with.</p>
        <ul className="flex flex-col gap-3">
          {runway.map((r) => (
            <li key={r.playerId} className="flex flex-col gap-1.5">
              <div className="flex items-baseline gap-2"><span className="w-16 text-[13px] text-muted">{ROLE_LABEL[r.role]}</span><span className="font-medium">{d.playerName(r.playerId)}</span><span className="num ml-auto text-xl text-chalk">{r.available.length}</span></div>
              <div className="flex flex-wrap gap-1 pl-[72px]">{r.comfort.slice(0, 12).map((c) => <ChampIcon key={c} id={c} size={26} />)}</div>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}

function PlayersTab({ them, o }: { them: string; o: O }) {
  const d = useData();
  const ev = useEvidence();
  if (!o.lineup) return null;
  return (
    <div className="grid gap-x-10 gap-y-8 md:grid-cols-2 xl:grid-cols-3">
      {ROLES.map((role) => {
        const pid = o.lineup![role];
        const pool = playerPool(d.players.get(pid), o.asOf, o.from);
        const total = pool.reduce((a, p) => a + p.games, 0);
        return (
          <section key={role} aria-label={`${ROLE_LABEL[role]}: ${d.playerName(pid)}`}>
            <div className="mb-2 flex items-baseline gap-2 border-b border-line pb-1">
              <h2 className="text-2xl font-semibold">{d.playerName(pid)}</h2>
              <span className="text-muted">{ROLE_LABEL[role]}</span>
              <span className="ml-auto font-mono text-[12px] text-muted">{total} games</span>
            </div>
            <ul className="flex flex-col">
              {pool.slice(0, 8).map((p) => {
                const ids = (d.players.get(pid) ?? []).filter((a) => a.championId === p.championId && a.game.date >= o.from! && a.game.date < o.asOf).map((a) => a.game.gameId);
                return (
                  <li key={p.championId}>
                    <button className="grid w-full grid-cols-[28px_minmax(0,1fr)_52px_64px] items-center gap-2 rounded-sm px-1 py-1 text-left text-[14px] hover:bg-raised" onClick={() => ev({ title: `${d.playerName(pid)} on ${d.champName(p.championId)}`, detail: `${p.wins}–${p.games - p.wins}`, gameIds: ids, teamId: them })}>
                      <ChampIcon id={p.championId} size={28} />
                      <span className="truncate">{d.champName(p.championId)}{p.games >= 3 && <span className="ml-1.5 text-[12px] text-chalk">comfort</span>}</span>
                      <span className="text-right font-mono text-[12.5px]">{p.games}</span>
                      <span className={cx('text-right text-[13px]', p.wins / p.games >= 0.5 ? 'text-good' : 'text-bad')}>{p.wins}–{p.games - p.wins}</span>
                    </button>
                  </li>
                );
              })}
            </ul>
          </section>
        );
      })}
    </div>
  );
}

function PlanTab({ them, o }: { them: string; o: O }) {
  const d = useData();
  const [trails, setTrails] = useState<TrailFile | null>(null);
  const [jungler, setJungler] = useState<string>('');
  useEffect(() => { loadTrails(them).then(setTrails, () => setTrails(null)); }, [them]);
  const jgPool = useMemo(() => {
    const c: Record<string, number> = {};
    for (const t of o.tg) { const j = t.us.roster.find((r) => r.role === 'JGL')?.championId; if (j) c[j] = (c[j] ?? 0) + 1; }
    return Object.entries(c).sort((a, b) => b[1] - a[1]);
  }, [o]);
  const preds = useMemo(() => predictAll({ team: o.tg, league: o.league, jungler: jungler || null, archetypeOf: d.archetypeOf, kappas: d.kappas }), [o, d, jungler]);
  const read = useMemo(() => readability(o.tg, o.league), [o]);
  const sel = (t: TeamGame) => !jungler || t.us.roster.find((r) => r.role === 'JGL')?.championId === jungler;
  const ghosts = useMemo(() => (trails ? o.tg.filter((t) => sel(t) && trails.trails[t.game.gameId]).slice(-40).map((t) => ({ gameId: t.game.gameId, side: t.us.side, pts: trailPts(trails.trails[t.game.gameId].xy) })) : []), [trails, o, jungler]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div className="grid gap-10 lg:grid-cols-[minmax(0,1fr)_minmax(0,520px)]">
      <section aria-labelledby="plan-h">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <h2 id="plan-h" className="text-2xl font-semibold">What their early game looks like</h2>
          <label className="flex items-center gap-2 text-[14px] text-muted">
            If their jungler is
            <select value={jungler} onChange={(e) => setJungler(e.target.value)} className="h-8 rounded-sm border border-line-strong bg-surface px-2 text-ink">
              <option value="">any champion</option>
              {jgPool.map(([c, n]) => <option key={c} value={c}>{d.champName(c)} ({n})</option>)}
            </select>
          </label>
        </div>
        <p className="mt-1 mb-2 text-[14px] text-muted">Probabilities blend this jungler’s games, the style of jungler, the team’s habit and the league, weighted by how many games each has. White tick: league rate.</p>
        {preds.map((p) => <PlanRow key={p.feature} p={p} teamId={them} jungler={jungler || null} />)}
      </section>
      <section aria-labelledby="ghost-h" className="flex flex-col gap-3">
        <h2 id="ghost-h" className="text-2xl font-semibold">Jungle paths, 1:15 to 6:00</h2>
        <GhostMap trails={ghosts} redrawKey={`${them}|${jungler}|${o.tg.length}`} label={`${ghosts.length} jungle paths for ${d.teamName(them)}`} />
        <p className="text-[13px] text-muted">{ghosts.length} games, drawn from their own base (bottom-left). Blue and orange: the side they played. Chalk: the most typical path, with times.</p>
        <div className="mt-2 grid grid-cols-2 gap-x-6 gap-y-1 text-[14px] sm:grid-cols-3">
          {read.features.map((f) => (
            <Tip key={f.feature} content={`${f.n} games. 100% = same choice every game.`}>
              <span className="flex items-baseline justify-between gap-2 border-b border-line py-1"><span className="text-muted">{FEATURE_LABEL[f.feature]}</span><span className="num text-[17px]">{Math.round(f.index * 100)}</span></span>
            </Tip>
          ))}
        </div>
      </section>
    </div>
  );
}

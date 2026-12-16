import { Download, RotateCcw, Search, Undo2 } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router';
import { loadTrails } from '../data/load';
import { useData } from '../data/store';
import { allTeamSides, latestLineup, sideOf, teamGames } from '../engine/context';
import { denyCandidates, denyText } from '../engine/deny';
import { predictAll } from '../engine/planRead';
import { leagueModel, predictNext, type Prediction } from '../engine/predictPick';
import { applyAction, bansOf, burned, current, decodeState, encodeState, finishGame, gameNumber, newSeries, nextSlot, picksOf, RuleError, seriesOver, TOURNAMENT_ORDER, undo, unavailable, wins, type SeriesState } from '../engine/rules';
import type { GameRow, TrailFile } from '../engine/types';
import { useEvidence } from '../ui/Evidence';
import { useFilters, useMatchup } from '../ui/filters';
import { Button, ChampIcon, cx, EmptyState, fmtDate, pctx, Segmented } from '../ui/kit';
import { GhostMap, trailPts } from '../ui/map/GhostMap';
import { PlanRow } from '../ui/PlanPanel';

const sideColor = (s: 'blue' | 'red') => (s === 'blue' ? 'var(--color-blue-side)' : 'var(--color-red-side)');

type Parsed = { st: SeriesState | null; error: string | null };
const parse = (raw: string | null): Parsed => {
  if (!raw) return { st: null, error: null };
  try { return { st: decodeState(raw), error: null }; } catch (e) { return { st: null, error: e instanceof Error ? e.message : 'Invalid series link' }; }
};

/** Series state lives in React state (updates are synchronous, so fast typing never drafts from a stale board)
 *  and is mirrored to ?s= for sharing. A URL change from outside (import, back button) replaces it. */
function useSeriesState() {
  const [sp, setSp] = useSearchParams();
  const raw = sp.get('s');
  const [parsed, setParsed] = useState<Parsed>(() => parse(raw));
  // Every ?s= this hook wrote. Router updates can arrive late and out of step with React state, so only a
  // URL we never wrote (an import link, a pasted link) replaces the board.
  const mine = useRef(new Set<string | null>([raw]));
  const seen = useRef(raw);
  if (raw !== seen.current) {
    seen.current = raw;
    if (!mine.current.has(raw)) {
      mine.current.add(raw);
      setParsed(parse(raw));
    }
  }
  useEffect(() => {
    const enc = parsed.st ? encodeState(parsed.st) : null;
    if (enc === seen.current) return;
    mine.current.add(enc);
    const n = new URLSearchParams(location.search);
    if (enc) n.set('s', enc); else n.delete('s');
    setSp(n, { replace: true });
  }, [parsed.st]); // eslint-disable-line react-hooks/exhaustive-deps
  const set = (st: SeriesState | null) => setParsed({ st, error: null });
  return { ...parsed, set };
}

export function Series() {
  const { us, them } = useMatchup();
  const { st, error, set } = useSeriesState();
  const valid = st && st.teamA === us && st.teamB === them;
  if (!valid) return <Setup us={us} them={them} error={error ?? (st ? 'This series link is for a different matchup.' : null)} onStart={set} />;
  return <Board st={st} set={set} />;
}

function Setup({ us, them, error, onStart }: { us: string; them: string; error: string | null; onStart: (s: SeriesState) => void }) {
  const d = useData();
  const nav = useNavigate();
  const [bo, setBo] = useState<'3' | '5'>('5');
  const [fearless, setFearless] = useState<'hard' | 'off'>('hard');
  const [blue, setBlue] = useState<'us' | 'them'>('us');
  const [fp, setFp] = useState<'us' | 'them'>('us');
  const id = (x: 'us' | 'them') => (x === 'us' ? us : them);
  const real = useMemo(() => {
    const m = new Map<string, GameRow[]>();
    for (const g of d.games) if (sideOf(g, them) && g.bestOf >= 3) { const l = m.get(g.seriesId) ?? []; l.push(g); m.set(g.seriesId, l); }
    return [...m.values()].map((gs) => gs.sort((a, b) => a.gameNumber - b.gameNumber)).sort((a, b) => b[0].date.localeCompare(a[0].date)).slice(0, 12);
  }, [d.games, them]);

  const importSeries = (gs: GameRow[]) => {
    const other = sideOf(gs[0], them)![1].teamId;
    let st = newSeries(gs[0].bestOf >= 5 ? 5 : 3, other, them, setupOf(gs[0]), gs[0].fearless ? 'hard' : 'off');
    try {
      gs.forEach((g, i) => {
        if (i > 0) st = { ...st, games: [...st.games.slice(0, -1), { ...current(st), ...setupOf(g), redTeam: setupOf(g).blueTeam === other ? them : other }] };
        for (const a of [...g.draft].sort((x, y) => x.seq - y.seq)) st = applyAction(st, a.championId);
        const w = g.teams.find((t) => t.win)!.teamId;
        st = finishGame(st, w);
      });
    } catch (e) {
      if (!(e instanceof RuleError)) throw e;
    }
    nav(`/series/${other}/${them}?s=${encodeState(st)}`);
  };

  return (
    <div className="mx-auto flex max-w-[1100px] flex-col gap-8">
      <div>
        <h1 className="text-[44px] leading-none font-bold">Series Board</h1>
        <p className="mt-2 max-w-[62ch] text-muted">Draft a {fearless === 'hard' ? 'Fearless ' : ''}series against {d.teamName(them)} pick by pick. Tellscope predicts their next pick or ban from their history and tracks every champion the series burns.</p>
      </div>
      {error && <p role="alert" className="rounded-md border border-bad/40 px-4 py-3 text-bad">{error} Start a new series below.</p>}
      <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,440px)]">
        <section aria-labelledby="new-h" className="flex flex-col gap-5 rounded-md border border-line bg-surface/70 p-5">
          <h2 id="new-h" className="text-2xl font-semibold">New series</h2>
          <Row label="Format"><Segmented label="Best of" value={bo} onChange={setBo} options={[{ value: '3', label: 'Best of 3' }, { value: '5', label: 'Best of 5' }]} /></Row>
          <Row label="Fearless"><Segmented label="Fearless" value={fearless} onChange={setFearless} options={[{ value: 'hard', label: 'Hard Fearless' }, { value: 'off', label: 'Off' }]} /></Row>
          <Row label="Blue side"><Segmented label="Blue side" value={blue} onChange={setBlue} options={[{ value: 'us', label: d.teamName(us) }, { value: 'them', label: d.teamName(them) }]} /></Row>
          <Row label="First pick"><Segmented label="First pick" value={fp} onChange={setFp} options={[{ value: 'us', label: d.teamName(us) }, { value: 'them', label: d.teamName(them) }]} /></Row>
          <p className="text-[13px] text-faint">First Selection (2026): the team with the choice takes either a side or first pick, so first pick can be on red. Later games default to the previous loser on blue with first pick; you can change that between games.</p>
          <div><Button variant="primary" onClick={() => onStart(newSeries(Number(bo) as 3 | 5, us, them, { blueTeam: id(blue), firstPickTeam: id(fp) }, fearless))}>Start Game 1</Button></div>
        </section>
        <section aria-labelledby="real-h" className="flex flex-col gap-3">
          <h2 id="real-h" className="text-2xl font-semibold">Or replay a real series</h2>
          <p className="text-[14px] text-muted">Loads the actual drafts, so you can step back with Undo and try a different line.</p>
          <ul className="flex flex-col divide-y divide-line rounded-md border border-line">
            {real.map((gs) => {
              const opp = sideOf(gs[0], them)![1].teamId;
              const w = gs.filter((g) => sideOf(g, them)![0].win).length;
              return (
                <li key={gs[0].seriesId}>
                  <button onClick={() => importSeries(gs)} className="flex w-full items-center gap-3 px-3 py-2 text-left text-[14px] hover:bg-raised">
                    <Download size={14} className="text-muted" />
                    <span className="w-24 text-muted">{fmtDate(gs[0].date)}</span>
                    <span className="flex-1 truncate">vs {d.teamName(opp)}</span>
                    <span className="font-mono text-[12.5px]">{w}–{gs.length - w}</span>
                    {gs[0].fearless && <span className="text-[12px] text-red-side">Fearless</span>}
                  </button>
                </li>
              );
            })}
          </ul>
        </section>
      </div>
    </div>
  );
}

const setupOf = (g: GameRow) => ({ blueTeam: g.teams.find((t) => t.side === 'blue')!.teamId, firstPickTeam: g.teams.find((t) => t.firstPick)!.teamId });

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return <div className="flex flex-wrap items-center gap-3"><span className="w-24 text-[14px] text-muted">{label}</span>{children}</div>;
}

function Board({ st, set }: { st: SeriesState; set: (s: SeriesState | null) => void }) {
  const d = useData();
  const ev = useEvidence();
  const f = useFilters();
  const { teamA: us, teamB: them } = st;
  const g = current(st);
  const slot = nextSlot(st);
  const gone = useMemo(() => unavailable(st), [st]);
  const burnedMap = useMemo(() => burned(st), [st]);
  const [msg, setMsg] = useState<string | null>(null);
  const asOf = useMemo(() => new Date(Date.parse(d.latestDate) + 86_400_000).toISOString(), [d.latestDate]);
  const lm = useMemo(() => leagueModel(d.games, asOf, f.window.from), [d.games, asOf, f.window.from]);
  const lineups = useMemo(() => ({ [us]: latestLineup(d.games, us) ?? {}, [them]: latestLineup(d.games, them) ?? {} }), [d.games, us, them]);

  const act = (c: string | null) => {
    try { set(applyAction(st, c)); setMsg(null); } catch (e) { setMsg(e instanceof Error ? e.message : String(e)); }
  };

  const nth = slot ? g.actions.filter((_, j) => TOURNAMENT_ORDER[j].kind === slot.kind && j < slot.index && actingTeam(g, j) === slot.teamId).length + 1 : 0;
  const preds = useMemo<Prediction[]>(() => {
    if (!slot) return [];
    const other = slot.teamId === us ? them : us;
    return predictNext({
      allGames: d.games, players: d.players, lm, asOf, from: f.window.from, teamId: slot.teamId,
      lineup: lineups[slot.teamId], enemyLineup: lineups[other], pickedSoFar: picksOf(g, slot.teamId),
      available: (c) => !gone.has(c), kind: slot.kind, nth, weights: d.pickWeights, name: d.champName, playerName: d.playerName,
    });
  }, [st]); // eslint-disable-line react-hooks/exhaustive-deps
  const deny = useMemo(() => (slot?.kind === 'ban' && slot.teamId === us ? denyCandidates(lineups[them], gone, d.players, asOf, f.window.from, 4) : []), [st]); // eslint-disable-line react-hooks/exhaustive-deps

  // Opponent jungler: the locked opponent pick most often played in the jungle.
  const oppJungler = useMemo(() => {
    let best: string | null = null, bv = 0.5;
    for (const c of picksOf(g, them)) { const v = lm.roleDist[c]?.JGL ?? 0; if (v > bv) { bv = v; best = c; } }
    return best;
  }, [g, them, lm]);

  const w = wins(st);
  const over = seriesOver(st);
  const blueTeam = g.blueTeam, redTeam = g.redTeam;

  return (
    <div className="mx-auto flex max-w-[1320px] flex-col gap-6">
      <header className="flex flex-wrap items-center gap-x-6 gap-y-3">
        <h1 className="text-[34px] leading-none font-bold">Game {gameNumber(st)} <span className="text-muted">of {st.bestOf}</span></h1>
        <span className="num text-[30px] leading-none"><span className="text-ink">{d.teamName(us)} {w[us]}</span><span className="px-2 text-faint">–</span><span className="text-chalk">{w[them]} {d.teamName(them)}</span></span>
        <span className="text-[13px] text-muted">{st.fearless === 'hard' ? 'Hard Fearless' : 'Fearless off'}</span>
        <div className="ml-auto flex gap-2">
          <Button size="sm" onClick={() => set(undo(st))} disabled={gameNumber(st) === 1 && g.actions.length === 0} aria-keyshortcuts="Control+Z"><Undo2 size={14} />Undo</Button>
          <Button size="sm" variant="ghost" onClick={() => set(null)}><RotateCcw size={14} />New series</Button>
        </div>
      </header>

      <div className="grid gap-5 xl:grid-cols-[230px_minmax(0,1fr)_230px]">
        <TeamColumn st={st} teamId={blueTeam} side="blue" activeIndex={slot?.index} />
        <div className="order-first flex min-w-0 flex-col gap-4 xl:order-none">
          {slot ? (
            <>
              <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                <span className="font-display text-[26px] font-semibold" style={{ color: sideColor(slot.teamId === blueTeam ? 'blue' : 'red') }}>{d.teamName(slot.teamId)}</span>
                <span className="font-display text-[26px] font-semibold">{slot.kind === 'ban' ? 'ban' : 'pick'} {nth}</span>
                <span className="text-[13px] text-muted">Action {slot.index + 1} of 20</span>
              </div>
              <Predictions preds={preds} kind={slot.kind} who={slot.teamId === them ? `${d.teamName(them)} likely` : `${d.teamName(us)}’s usual`} onPick={act} />
              {deny.length > 0 && (
                <section aria-labelledby="deny-h" className="rounded-md border border-chalk/30 bg-chalk/[0.04] p-3">
                  <h3 id="deny-h" className="text-lg font-semibold">Bans that thin their pools most</h3>
                  <ul className="mt-1 flex flex-col">
                    {deny.map((x) => (
                      <li key={x.playerId + x.championId} className="flex items-center gap-2 py-1 text-[14px]">
                        <button onClick={() => act(x.championId)} className="flex min-w-0 flex-1 items-center gap-2 text-left hover:text-chalk" aria-label={`Ban ${d.champName(x.championId)}`}>
                          <ChampIcon id={x.championId} size={26} /><span className="truncate">{denyText(x, d.champName, d.playerName)}</span>
                        </button>
                        <button className="font-mono text-[12px] text-muted hover:text-chalk" onClick={() => ev({ title: `${d.playerName(x.playerId)} on ${d.champName(x.championId)}`, detail: `${x.games} of ${x.total} games. With a top-3 comfort pick: ${x.onComfort.w}–${x.onComfort.l}; otherwise ${x.offComfort.w}–${x.offComfort.l}`, gameIds: x.gameIds, teamId: them })}>{x.games}/{x.total}</button>
                      </li>
                    ))}
                  </ul>
                </section>
              )}
              <ChampionPicker gone={gone} burnedMap={burnedMap} onPick={act} canSkip={slot.kind === 'ban'} />
              {msg && <p role="alert" className="text-[14px] text-bad">{msg}</p>}
            </>
          ) : over ? (
            <EmptyState title={`${d.teamName(g.winner!)} win the series ${Math.max(w[us], w[them])}–${Math.min(w[us], w[them])}`} action={<Button variant="primary" onClick={() => set(null)}>Start a new series</Button>}>
              Step back with Undo to try a different draft.
            </EmptyState>
          ) : (
            <FinishGame st={st} set={set} />
          )}
        </div>
        <TeamColumn st={st} teamId={redTeam} side="red" activeIndex={slot?.index} />
      </div>

      <PlanRead st={st} jungler={oppJungler} />
      <BurnedShelf st={st} />
    </div>
  );
}

const actingTeam = (g: ReturnType<typeof current>, j: number) => {
  const s = TOURNAMENT_ORDER[j];
  const second = g.firstPickTeam === g.blueTeam ? g.redTeam : g.blueTeam;
  return s.who === 'F' ? g.firstPickTeam : second;
};

function TeamColumn({ st, teamId, side, activeIndex }: { st: SeriesState; teamId: string; side: 'blue' | 'red'; activeIndex?: number }) {
  const d = useData();
  const g = current(st);
  const bans = bansOf(g, teamId);
  const picks = picksOf(g, teamId);
  const banSlots = TOURNAMENT_ORDER.map((s, j) => ({ s, j })).filter(({ s, j }) => s.kind === 'ban' && actingTeam(g, j) === teamId);
  const pickSlots = TOURNAMENT_ORDER.map((s, j) => ({ s, j })).filter(({ s, j }) => s.kind === 'pick' && actingTeam(g, j) === teamId);
  return (
    <section aria-label={`${d.teamName(teamId)}, ${side} side`} className="flex flex-col gap-3 rounded-md border-t-2 bg-surface/60 p-3" style={{ borderColor: sideColor(side) }}>
      <div className="flex items-baseline justify-between">
        <h2 className="truncate text-[22px] font-semibold">{d.teamName(teamId)}</h2>
        <span className="text-[12px]" style={{ color: sideColor(side) }}>{side === 'blue' ? 'Blue' : 'Red'}{g.firstPickTeam === teamId ? ', first pick' : ''}</span>
      </div>
      <div className="flex gap-1" aria-label="Bans">
        {banSlots.map(({ j }, i) => (
          <span key={j} className={cx('rounded-sm', activeIndex === j && 'ring-2 ring-chalk ring-offset-2 ring-offset-surface')}>
            {i < bans.length ? <ChampIcon id={bans[i]} size={36} dim /> : <span className="block size-9 rounded-sm border border-dashed border-line-strong" />}
          </span>
        ))}
      </div>
      <ol className="flex flex-col gap-1.5" aria-label="Picks">
        {pickSlots.map(({ j }, i) => (
          <li key={j} className={cx('flex h-12 items-center gap-2.5 rounded-sm pr-2', activeIndex === j ? 'bg-chalk/10 ring-1 ring-chalk' : 'bg-raised/60')}>
            <AnimatePresence mode="popLayout">
              {i < picks.length ? (
                <motion.span key={picks[i]} className="flex items-center gap-2.5" initial={{ opacity: 0, x: side === 'blue' ? -8 : 8 }} animate={{ opacity: 1, x: 0 }}>
                  <ChampIcon id={picks[i]} size={48} /><span className="truncate font-display text-[18px] font-semibold">{d.champName(picks[i])}</span>
                </motion.span>
              ) : <span className="pl-3 text-[13px] text-faint">{activeIndex === j ? 'Picking…' : `Pick ${i + 1}`}</span>}
            </AnimatePresence>
          </li>
        ))}
      </ol>
    </section>
  );
}

function Predictions({ preds, kind, who, onPick }: { preds: Prediction[]; kind: 'ban' | 'pick'; who: string; onPick: (c: string) => void }) {
  const d = useData();
  if (!preds.length) return null;
  return (
    <section aria-labelledby="pred-h" className="rounded-md border border-line bg-surface/70 p-3">
      <h3 id="pred-h" className="mb-1 text-lg font-semibold">{who} {kind === 'ban' ? 'bans' : 'picks'}</h3>
      <ol className="flex flex-col">
        {preds.map((p, i) => (
          <li key={p.championId}>
            <button onClick={() => onPick(p.championId)} className="grid w-full grid-cols-[32px_minmax(0,1fr)_48px] items-center gap-3 rounded-sm px-1 py-1.5 text-left hover:bg-raised" aria-label={`${kind === 'ban' ? 'Ban' : 'Pick'} ${d.champName(p.championId)}, ${pctx(p.prob)}`}>
              <ChampIcon id={p.championId} size={32} />
              <span className="min-w-0">
                <span className={cx('block truncate font-medium', i === 0 && 'text-chalk')}>{d.champName(p.championId)}</span>
                <span className="block truncate text-[12.5px] text-muted">{p.reason}</span>
              </span>
              <span className="num text-right text-[18px]">{pctx(p.prob)}</span>
            </button>
          </li>
        ))}
      </ol>
    </section>
  );
}

function ChampionPicker({ gone, burnedMap, onPick, canSkip }: { gone: Set<string>; burnedMap: Map<string, number>; onPick: (c: string | null) => void; canSkip: boolean }) {
  const d = useData();
  const [q, setQ] = useState('');
  const input = useRef<HTMLInputElement>(null);
  const champs = useMemo(() => [...d.core.champions].sort((a, b) => a.name.localeCompare(b.name)), [d.core.champions]);
  const norm = (s: string) => s.toLowerCase().replace(/[^a-z]/g, '');
  const nq = norm(q);
  // Names starting with the query rank first, so 'vi' finds Vi before Anivia.
  const list = !nq ? champs : [...champs.filter((c) => norm(c.name).startsWith(nq)), ...champs.filter((c) => !norm(c.name).startsWith(nq) && norm(c.name).includes(nq))];
  const first = list.find((c) => !gone.has(c.id));
  const mounted = useRef(false);
  useEffect(() => { if (mounted.current) input.current?.focus({ preventScroll: true }); mounted.current = true; }, [gone]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === '/' && document.activeElement !== input.current) { e.preventDefault(); input.current?.focus(); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
  return (
    <section aria-label="Champions" className="flex flex-col gap-2">
      <div className="flex gap-2">
        <label className="relative flex-1">
          <span className="sr-only">Search champions</span>
          <Search size={15} className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-muted" />
          <input
            ref={input} value={q} onChange={(e) => setQ(e.target.value)} placeholder="Press / to search, Enter to lock in" aria-keyshortcuts="/"
            onKeyDown={(e) => { if (e.key === 'Enter' && first) { onPick(first.id); setQ(''); } if (e.key === 'Escape') setQ(''); }}
            className="h-10 w-full rounded-md border border-line-strong bg-surface pr-3 pl-9 text-[15px] placeholder:text-faint focus:border-chalk/60"
          />
        </label>
        {canSkip && <Button onClick={() => onPick(null)}>Skip ban</Button>}
      </div>
      <div className="grid max-h-[300px] grid-cols-[repeat(auto-fill,minmax(52px,1fr))] gap-1.5 overflow-y-auto rounded-md border border-line bg-slate/50 p-2">
        {list.map((c) => {
          const b = burnedMap.get(c.id);
          const off = gone.has(c.id);
          return (
            <button key={c.id} disabled={off} onClick={() => { onPick(c.id); setQ(''); }} className={cx('group flex flex-col items-center gap-0.5 rounded-sm p-0.5 text-[10.5px] leading-tight', off ? 'cursor-not-allowed' : 'hover:bg-raised', first?.id === c.id && q && 'ring-1 ring-chalk')} aria-label={`${d.champName(c.id)}${b ? `, burned in Game ${b}` : off ? ', unavailable' : ''}`} title={b ? `Burned in Game ${b}` : c.name}>
              <ChampIcon id={c.id} size={42} dim={off} badge={b ? <span className="absolute inset-x-0 bottom-0 bg-slate/80 text-center font-mono text-[9px] text-red-side">G{b}</span> : undefined} />
              <span className={cx('w-full truncate text-center', off ? 'text-faint' : 'text-muted group-hover:text-ink')}>{c.name}</span>
            </button>
          );
        })}
      </div>
    </section>
  );
}

function FinishGame({ st, set }: { st: SeriesState; set: (s: SeriesState) => void }) {
  const d = useData();
  const [winner, setWinner] = useState<string | null>(null);
  const loser = winner ? (winner === st.teamA ? st.teamB : st.teamA) : null;
  const [blue, setBlue] = useState<string>('');
  const [fp, setFp] = useState<string>('');
  useEffect(() => { if (loser) { setBlue(loser); setFp(loser); } }, [loser]);
  const opts = [{ value: st.teamA, label: d.teamName(st.teamA) }, { value: st.teamB, label: d.teamName(st.teamB) }];
  const decided = winner && seriesOver({ ...st, games: [...st.games.slice(0, -1), { ...current(st), winner }] });
  return (
    <section aria-labelledby="fin-h" className="flex flex-col gap-4 rounded-md border border-line bg-surface/70 p-5">
      <h2 id="fin-h" className="text-2xl font-semibold">Draft complete. Who won Game {gameNumber(st)}?</h2>
      <div className="flex gap-2">{opts.map((o) => <Button key={o.value} variant={winner === o.value ? 'primary' : 'secondary'} onClick={() => setWinner(o.value)}>{o.label}</Button>)}</div>
      {winner && !decided && (
        <>
          <p className="text-[14px] text-muted">{d.teamName(loser!)} lost, so they choose for Game {gameNumber(st) + 1}.</p>
          <div className="flex flex-wrap items-center gap-3"><span className="w-24 text-[14px] text-muted">Blue side</span><Segmented label="Blue side next game" value={blue} onChange={setBlue} options={opts} /></div>
          <div className="flex flex-wrap items-center gap-3"><span className="w-24 text-[14px] text-muted">First pick</span><Segmented label="First pick next game" value={fp} onChange={setFp} options={opts} /></div>
        </>
      )}
      {winner && <div><Button variant="primary" onClick={() => set(finishGame(st, winner, decided ? undefined : { blueTeam: blue, firstPickTeam: fp }))}>{decided ? 'End series' : `Start Game ${gameNumber(st) + 1}`}</Button></div>}
    </section>
  );
}

function PlanRead({ st, jungler }: { st: SeriesState; jungler: string | null }) {
  const d = useData();
  const f = useFilters();
  const them = st.teamB;
  const [trails, setTrails] = useState<TrailFile | null>(null);
  useEffect(() => { loadTrails(them).then(setTrails, () => setTrails(null)); }, [them]);
  const tg = useMemo(() => teamGames(d.games, them, f.window), [d.games, them, f.window]);
  const league = useMemo(() => allTeamSides(d.games, f.window), [d.games, f.window]);
  const preds = useMemo(() => predictAll({ team: tg, league, jungler, archetypeOf: d.archetypeOf, kappas: d.kappas }), [tg, league, jungler, d]);
  const ghosts = useMemo(() => {
    if (!trails) return [];
    const withJ = jungler ? tg.filter((t) => t.us.roster.find((r) => r.role === 'JGL')?.championId === jungler) : [];
    const src = withJ.length >= 3 ? withJ : tg;
    return src.filter((t) => trails.trails[t.game.gameId]).slice(-40).map((t) => ({ gameId: t.game.gameId, side: t.us.side, pts: trailPts(trails.trails[t.game.gameId].xy) }));
  }, [trails, tg, jungler]);
  const arch = jungler ? d.archetypeOf(jungler) : null;
  return (
    <section aria-labelledby="pr-h" className="grid gap-8 border-t border-line pt-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,460px)]">
      <div>
        <h2 id="pr-h" className="text-[28px] font-semibold">Plan Read: {d.teamName(them)}’s first six minutes</h2>
        <p className="mt-1 text-[14px] text-muted">
          {jungler ? <>Locked jungler: <span className="text-chalk">{d.champName(jungler)}</span>{arch && <> ({arch} style)</>}. Updated from their games on it.</> : 'Their jungler isn’t locked yet, so this is their team habit. It updates when they lock one in.'}
        </p>
        <div className="mt-2">{preds.filter((p) => p.feature !== 'firstScuttleSide').map((p) => <PlanRow key={p.feature} p={p} teamId={them} jungler={jungler} />)}</div>
      </div>
      <figure className="flex flex-col gap-2">
        <GhostMap trails={ghosts} redrawKey={`${them}|${jungler ?? ''}`} maxSize={460} label={`Jungle paths for ${d.teamName(them)}${jungler ? ` on ${d.champName(jungler)}` : ''}`} />
        <figcaption className="text-[13px] text-muted">{ghosts.length} recent jungle paths{jungler && ghosts.length && tg.filter((t) => t.us.roster.find((r) => r.role === 'JGL')?.championId === jungler).length >= 3 ? ` on ${d.champName(jungler)}` : ''}, from their own base.</figcaption>
      </figure>
    </section>
  );
}

function BurnedShelf({ st }: { st: SeriesState }) {
  const d = useData();
  if (st.fearless !== 'hard' || st.games.length < 2) return null;
  return (
    <section aria-labelledby="burn-h" className="flex flex-col gap-3 border-t border-line pt-6">
      <h2 id="burn-h" className="text-2xl font-semibold">Burned this series</h2>
      <div className="flex flex-col gap-2">
        {st.games.slice(0, -1).map((g, i) => (
          <div key={i} className="flex flex-wrap items-center gap-3">
            <span className="num w-10 text-xl">G{i + 1}</span>
            {[st.teamA, st.teamB].map((t) => (
              <span key={t} className="flex items-center gap-1">
                <span className="w-24 truncate text-[13px] text-muted">{d.teamName(t)}</span>
                {picksOf(g, t).map((c) => <ChampIcon key={c} id={c} size={28} />)}
              </span>
            ))}
            {g.winner && <span className="text-[13px] text-muted">won by {d.teamName(g.winner)}</span>}
          </div>
        ))}
      </div>
    </section>
  );
}

import { ArrowLeft, Play, X } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { Dialog } from 'radix-ui';
import { createContext, use, useState, type ReactNode } from 'react';
import { useData } from '../data/store';
import { sideOf } from '../engine/context';
import { Button, ChampIcon, cx, fmtDate, SideDot } from './kit';
import { ReplayPlayer } from './map/ReplayPlayer';

export interface EvidenceRequest {
  title: string;
  detail?: string;
  gameIds: string[]; // the sample (n)
  hitIds?: string[]; // the games where the tell happened (k), highlighted
  teamId?: string; // whose perspective
  replay?: string; // open straight into a replay
}

const Ctx = createContext<(r: EvidenceRequest) => void>(() => {});
export const useEvidence = () => use(Ctx);

export function EvidenceProvider({ children }: { children: ReactNode }) {
  const [req, setReq] = useState<EvidenceRequest | null>(null);
  const [replay, setReplay] = useState<string | null>(null);
  const [onlyHits, setOnlyHits] = useState(false);
  const open = (r: EvidenceRequest) => { setReq(r); setReplay(r.replay ?? null); setOnlyHits(false); };
  return (
    <Ctx value={open}>
      {children}
      <Dialog.Root open={!!req} onOpenChange={(o) => !o && setReq(null)}>
        <AnimatePresence>
          {req && (
            <Dialog.Portal forceMount>
              <Dialog.Overlay asChild forceMount>
                <motion.div className="fixed inset-0 z-40 bg-black/50" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} />
              </Dialog.Overlay>
              <Dialog.Content asChild forceMount aria-describedby={undefined}>
                <motion.aside
                  className="fixed inset-y-0 right-0 z-50 flex w-full max-w-[600px] flex-col border-l border-line-strong bg-surface shadow-2xl shadow-black/60"
                  initial={{ x: 40, opacity: 0 }} animate={{ x: 0, opacity: 1 }} exit={{ x: 40, opacity: 0 }} transition={{ type: 'spring', stiffness: 420, damping: 38 }}
                >
                  <header className="flex items-start gap-3 border-b border-line px-5 py-4">
                    {replay && <Button size="sm" variant="ghost" onClick={() => setReplay(null)} aria-label="Back to game list"><ArrowLeft size={15} /></Button>}
                    <div className="min-w-0 flex-1">
                      <Dialog.Title className="font-display text-2xl leading-tight font-semibold">{req.title}</Dialog.Title>
                      {req.detail && <p className="mt-0.5 text-[13px] text-muted">{req.detail}</p>}
                    </div>
                    <Dialog.Close asChild><Button size="sm" variant="ghost" aria-label="Close evidence"><X size={16} /></Button></Dialog.Close>
                  </header>
                  <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4">
                    {replay ? <ReplayPlayer gameId={replay} focusTeamId={req.teamId} size={540} /> : <GameList req={req} onlyHits={onlyHits} setOnlyHits={setOnlyHits} onReplay={setReplay} />}
                  </div>
                </motion.aside>
              </Dialog.Content>
            </Dialog.Portal>
          )}
        </AnimatePresence>
      </Dialog.Root>
    </Ctx>
  );
}

function GameList({ req, onlyHits, setOnlyHits, onReplay }: { req: EvidenceRequest; onlyHits: boolean; setOnlyHits: (v: boolean) => void; onReplay: (id: string) => void }) {
  const d = useData();
  const hits = new Set(req.hitIds ?? req.gameIds);
  const ids = (onlyHits ? req.gameIds.filter((g) => hits.has(g)) : req.gameIds).filter((id) => d.gameById.has(id));
  const games = ids.map((id) => d.gameById.get(id)!).sort((a, b) => b.date.localeCompare(a.date));
  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center justify-between gap-2 text-[13px] text-muted">
        <span><span className="font-mono text-ink">{req.hitIds ? `${req.hitIds.length}/${req.gameIds.length}` : req.gameIds.length}</span> games counted</span>
        {req.hitIds && req.hitIds.length !== req.gameIds.length && (
          <label className="inline-flex cursor-pointer items-center gap-2">
            <input type="checkbox" checked={onlyHits} onChange={(e) => setOnlyHits(e.target.checked)} className="accent-[var(--color-chalk)]" />
            Only games where it happened
          </label>
        )}
      </div>
      <ul className="flex flex-col divide-y divide-line rounded-md border border-line">
        {games.map((g) => {
          const pair = req.teamId ? sideOf(g, req.teamId) : null;
          const [us, them] = pair ?? [g.teams[0], g.teams[1]];
          return (
            <li key={g.gameId} className={cx('flex flex-col gap-2 px-3 py-2.5', hits.has(g.gameId) && req.hitIds && 'bg-chalk/[0.04]')}>
              <div className="flex items-center gap-2 text-[13px]">
                {req.hitIds && <span className={cx('size-1.5 shrink-0 rounded-full', hits.has(g.gameId) ? 'bg-chalk' : 'bg-line-strong')} aria-label={hits.has(g.gameId) ? 'Counted as a hit' : 'In sample, not a hit'} />}
                <span className="text-muted">{fmtDate(g.date)}</span>
                <span className="truncate text-muted">{g.event.replace(/^[A-Z ]+ - /, '')}{g.fearless ? `, G${g.gameNumber}` : ''}</span>
                <span className="ml-auto flex shrink-0 items-center gap-2">
                  <SideDot side={us.side} />
                  <span className={cx('font-display text-[15px] font-semibold', us.win ? 'text-good' : 'text-bad')}>{us.win ? 'W' : 'L'}</span>
                </span>
              </div>
              <div className="flex items-center gap-2">
                <span className="w-24 truncate text-sm font-medium">{d.teamName(us.teamId)}</span>
                <span className="flex gap-0.5">{us.roster.map((r) => <ChampIcon key={r.playerId} id={r.championId} size={24} />)}</span>
                <span className="px-1 text-[12px] text-faint">vs</span>
                <span className="flex gap-0.5">{them.roster.map((r) => <ChampIcon key={r.playerId} id={r.championId} size={24} />)}</span>
                <Button size="sm" variant="ghost" className="ml-auto" onClick={() => onReplay(g.gameId)} aria-label={`Replay ${fmtDate(g.date)} vs ${d.teamName(them.teamId)}`}><Play size={13} />Replay</Button>
              </div>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

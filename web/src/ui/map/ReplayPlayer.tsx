import { Pause, Play } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { loadReplay } from '../../data/load';
import { useData } from '../../data/store';
import type { ReplayFile } from '../../engine/types';
import { Button, ChampIcon, fmtTime, Segmented, Skeleton } from '../kit';
import { COLORS, drawBoard, setupCanvas, toCanvas, type Pt } from './board';

const T_MAX = 900;
const OBJ = /Drake|voidGrub|riftHerald|baron|Atakhan|riftScuttler/;

function posAt(xy: (number | null)[], t: number, step: number): Pt | null {
  const i = t / step, a = Math.floor(i), f = i - a;
  const get = (k: number): Pt | null => (xy[2 * k] == null || xy[2 * k + 1] == null ? null : [xy[2 * k]! / 1000, xy[2 * k + 1]! / 1000]);
  const p = get(a), q = get(a + 1);
  if (!p) return null;
  if (!q) return p;
  return [p[0] + f * (q[0] - p[0]), p[1] + f * (q[1] - p[1])];
}

/** 2D replay of the first 15 minutes on the chalk board. Global view: blue base bottom-left. */
export function ReplayPlayer({ gameId, focusTeamId, size = 520 }: { gameId: string; focusTeamId?: string; size?: number }) {
  const d = useData();
  const [rep, setRep] = useState<ReplayFile | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [t, setT] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState<'4' | '1' | '8'>('4');
  const canvas = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    setRep(null); setErr(null); setT(0); setPlaying(false);
    loadReplay(gameId).then(setRep, (e: Error) => setErr(e.message));
  }, [gameId]);

  // playback clock
  useEffect(() => {
    if (!playing) return;
    let raf = 0, last = performance.now();
    const tick = (now: number) => {
      const dt = ((now - last) / 1000) * Number(speed); // read before the lazy updater runs
      last = now;
      setT((x) => Math.min(T_MAX, x + dt));
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [playing, speed]);

  useEffect(() => { if (t >= T_MAX) setPlaying(false); }, [t]);

  const events = useMemo(() => rep?.events.filter((e) => e.x != null && (e.kind === 'kill' || OBJ.test(e.kind))) ?? [], [rep]);

  useEffect(() => {
    if (!rep || !canvas.current) return;
    const ctx = setupCanvas(canvas.current, size);
    drawBoard(ctx, size, { ownSide: 'blue' });
    // events in the last 45 s fade out
    for (const e of events) {
      if (e.t > t || e.t < t - 45) continue;
      const [x, y] = toCanvas([e.x! / 1000, e.y! / 1000], size);
      const a = 1 - (t - e.t) / 45;
      const side = rep.players.find((p) => p.teamId === e.team)?.side;
      ctx.globalAlpha = a;
      ctx.strokeStyle = side === 'red' ? COLORS.red : side === 'blue' ? COLORS.blue : COLORS.ink;
      ctx.fillStyle = ctx.strokeStyle;
      ctx.lineWidth = 2;
      if (e.kind === 'kill') {
        ctx.beginPath(); ctx.moveTo(x - 5, y - 5); ctx.lineTo(x + 5, y + 5); ctx.moveTo(x + 5, y - 5); ctx.lineTo(x - 5, y + 5); ctx.stroke();
      } else {
        ctx.beginPath(); ctx.moveTo(x, y - 7); ctx.lineTo(x + 7, y); ctx.lineTo(x, y + 7); ctx.lineTo(x - 7, y); ctx.closePath(); ctx.stroke();
      }
      ctx.globalAlpha = 1;
    }
    for (const p of rep.players) {
      const pos = posAt(p.xy, t, rep.step);
      if (!pos) continue;
      const [x, y] = toCanvas(pos, size);
      const gapNow = p.gap[Math.floor(t / rep.step)] === '1';
      const focus = !focusTeamId || p.teamId === focusTeamId;
      ctx.beginPath();
      ctx.arc(x, y, p.role === 'JGL' ? 11 : 9, 0, Math.PI * 2);
      ctx.fillStyle = p.side === 'blue' ? COLORS.blue : COLORS.red;
      ctx.globalAlpha = focus ? 0.95 : 0.55;
      ctx.fill();
      if (gapNow) { ctx.setLineDash([2, 2]); ctx.strokeStyle = COLORS.ink; ctx.lineWidth = 1.2; ctx.stroke(); ctx.setLineDash([]); }
      if (p.role === 'JGL') { ctx.strokeStyle = COLORS.chalk; ctx.lineWidth = 2; ctx.stroke(); }
      ctx.globalAlpha = 1;
      ctx.fillStyle = COLORS.slate;
      ctx.font = '700 10px "Barlow Condensed", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(p.role === 'JGL' ? 'J' : p.role[0], x, y + 0.5);
    }
    ctx.textBaseline = 'alphabetic';
  }, [rep, t, size, events, focusTeamId]);

  if (err) return <p className="text-bad">Replay unavailable: {err}</p>;
  if (!rep) return <Skeleton className="aspect-square w-full" />;
  const g = d.gameById.get(gameId);
  return (
    <div className="flex flex-col gap-3">
      <canvas ref={canvas} role="img" aria-label={`Replay of ${g ? `${d.teamName(g.teams[0].teamId)} vs ${d.teamName(g.teams[1].teamId)}` : 'game'} at ${fmtTime(t)}`} className="block rounded-md ring-1 ring-line" />
      <div className="flex flex-wrap items-center gap-3">
        <Button size="sm" variant="primary" onClick={() => { if (t >= T_MAX) setT(0); setPlaying((p) => !p); }} aria-label={playing ? 'Pause replay' : 'Play replay'}>
          {playing ? <Pause size={14} /> : <Play size={14} />}{playing ? 'Pause' : 'Play'}
        </Button>
        <Segmented label="Replay speed" value={speed} onChange={setSpeed} options={[{ value: '1', label: '×1' }, { value: '4', label: '×4' }, { value: '8', label: '×8' }]} />
        <span className="num w-12 text-lg text-chalk" aria-live="off">{fmtTime(t)}</span>
      </div>
      <input type="range" min={0} max={T_MAX} step={1} value={Math.round(t)} onChange={(e) => { setT(Number(e.target.value)); setPlaying(false); }} aria-label="Replay time" className="w-full accent-[var(--color-chalk)]" />
      <div className="grid grid-cols-2 gap-x-4 gap-y-1 text-[13px]">
        {(['blue', 'red'] as const).map((side) => (
          <div key={side} className="flex flex-col gap-1">
            {rep.players.filter((p) => p.side === side).map((p) => (
              <span key={p.playerId} className="flex items-center gap-2">
                <ChampIcon id={p.championId} size={20} />
                <span className="w-7 font-display text-muted">{p.role}</span>
                <span className="truncate" style={{ color: side === 'blue' ? COLORS.blue : COLORS.red }}>{p.name}</span>
              </span>
            ))}
          </div>
        ))}
      </div>
      <p className="text-[12px] text-faint">Positions are GRID event samples (about every 2 s), resampled to 5 s. A dashed ring means no sample within 10 s. ✕ kill, ◇ objective.</p>
    </div>
  );
}

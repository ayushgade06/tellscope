import { useEffect, useRef, useState } from 'react';
import { medoidIndex } from '../../engine/trails';
import { COLORS, drawBoard, prefersReducedMotion, setupCanvas, toCanvas, type Pt } from './board';

export interface GhostTrail { gameId: string; side: 'blue' | 'red'; pts: Pt[] }

const TICKS = [90, 120, 150, 180, 210, 240]; // 1:30 .. 4:00
const STEP = 5;
/** Paths start at 1:15: before that position samples are sparse and the line is mostly interpolation out of the fountain. */
export const T0 = 75;

/** Trail ints (0..1000, nulls for missing) -> points from T0 on. Index i is time T0 + i*STEP. */
export function trailPts(xy: (number | null)[]): Pt[] {
  const out: Pt[] = [];
  for (let i = (T0 / STEP) * 2; i + 1 < xy.length; i += 2) {
    const x = xy[i], y = xy[i + 1];
    if (x == null || y == null) { if (out.length) out.push(out[out.length - 1]); continue; }
    out.push([x / 1000, y / 1000]);
  }
  return out;
}

function useSize(ref: React.RefObject<HTMLElement | null>, max: number) {
  const [size, setSize] = useState(max);
  useEffect(() => {
    if (!ref.current) return;
    const ro = new ResizeObserver(([e]) => setSize(Math.max(260, Math.min(max, Math.floor(e.contentRect.width)))));
    ro.observe(ref.current);
    return () => ro.disconnect();
  }, [ref, max]);
  return size;
}

/** Ghost paths: every source game's jungler trail (0–6:00, own perspective) faint, the medoid trail in chalk.
 *  Redraws progressively when `redrawKey` changes (the Lock-In). */
export function GhostMap({ trails, redrawKey, highlight, maxSize = 620, label, ownSide = 'blue' }: { trails: GhostTrail[]; redrawKey: string; highlight?: Set<string> | null; maxSize?: number; label: string; ownSide?: 'blue' | 'red' }) {
  const wrap = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const size = useSize(wrap, maxSize);
  const progress = useRef(1);
  const lastKey = useRef<string | null>(null);
  const medoid = trails.length ? medoidIndex(trails.map((t) => t.pts)) : -1;

  useEffect(() => {
    const cv = canvas.current;
    if (!cv) return;
    const ctx = setupCanvas(cv, size);
    let raf = 0;
    const animate = lastKey.current !== redrawKey && !prefersReducedMotion();
    lastKey.current = redrawKey;
    const start = performance.now();
    const DURATION = 1200;

    const frame = (now: number) => {
      const p = animate ? Math.min(1, (now - start) / DURATION) : 1;
      progress.current = p;
      const ease = 1 - Math.pow(1 - p, 3);
      drawBoard(ctx, size, { ownSide });
      trails.forEach((t, i) => {
        if (i === medoid) return;
        const hl = highlight?.has(t.gameId);
        drawTrail(ctx, t.pts, size, ease, t.side === 'blue' ? COLORS.blue : COLORS.red, highlight ? (hl ? 0.75 : 0.06) : 0.2, hl ? 2.2 : 1.5);
      });
      if (medoid >= 0) {
        const m = trails[medoid].pts;
        drawTrail(ctx, m, size, ease, COLORS.chalk, 0.95, 3.2);
        // time ticks along the medoid
        ctx.font = `600 ${Math.max(11, size * 0.022)}px "Barlow Condensed", sans-serif`;
        for (const t of TICKS) {
          const i = (t - T0) / STEP;
          if (i >= m.length || i / (m.length - 1) > ease) continue;
          const [x, y] = toCanvas(m[i], size);
          ctx.beginPath();
          ctx.arc(x, y, 3.5, 0, Math.PI * 2);
          ctx.fillStyle = COLORS.slate;
          ctx.fill();
          ctx.strokeStyle = COLORS.chalk;
          ctx.lineWidth = 1.5;
          ctx.stroke();
          ctx.fillStyle = 'rgba(245,213,71,0.9)';
          ctx.textAlign = 'left';
          ctx.fillText(`${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`, x + 6, y - 5);
        }
        if (ease >= 1) {
          const [x, y] = toCanvas(m[m.length - 1], size);
          const pulse = prefersReducedMotion() ? 0 : (now / 900) % 1;
          ctx.beginPath();
          ctx.arc(x, y, 5 + pulse * 10, 0, Math.PI * 2);
          ctx.strokeStyle = `rgba(245,213,71,${0.8 * (1 - pulse)})`;
          ctx.lineWidth = 2;
          ctx.stroke();
          ctx.beginPath();
          ctx.arc(x, y, 4.5, 0, Math.PI * 2);
          ctx.fillStyle = COLORS.chalk;
          ctx.fill();
        }
      }
      if (p < 1 || (medoid >= 0 && !prefersReducedMotion())) raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(raf);
  }, [trails, redrawKey, highlight, size, medoid, ownSide]);

  return (
    <div ref={wrap} className="w-full">
      <canvas ref={canvas} role="img" aria-label={label} className="block rounded-md ring-1 ring-line" />
    </div>
  );
}

function drawTrail(ctx: CanvasRenderingContext2D, pts: Pt[], size: number, frac: number, color: string, alpha: number, width: number) {
  const n = Math.max(2, Math.floor(pts.length * frac));
  ctx.beginPath();
  for (let i = 0; i < Math.min(n, pts.length); i++) {
    const [x, y] = toCanvas(pts[i], size);
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.strokeStyle = color;
  ctx.globalAlpha = alpha;
  ctx.lineWidth = width;
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  ctx.stroke();
  ctx.globalAlpha = 1;
}

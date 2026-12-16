// Procedural "chalk on slate" map drawn from the committed zones.json (original art, no Riot imagery).
import zones from '../../../../pipeline/config/zones.json';
import { rng } from '../../engine/stats';

export const COLORS = {
  blue: '#3DA5FF', red: '#FF9F43', chalk: '#F5D547', ink: '#E7EEF8', slate: '#0B1220', line: '#1E2B45',
};

export type Pt = [number, number];
export const toCanvas = (p: Pt, size: number): [number, number] => [p[0] * size, (1 - p[1]) * size];

function chalkPath(ctx: CanvasRenderingContext2D, pts: Pt[], size: number, width: number, color: string, alpha: number, seed: number) {
  const r = rng(seed);
  for (let pass = 0; pass < 3; pass++) {
    ctx.beginPath();
    pts.forEach((p, i) => {
      const [x, y] = toCanvas(p, size);
      const jx = (r() - 0.5) * width * 0.25, jy = (r() - 0.5) * width * 0.25;
      if (i === 0) ctx.moveTo(x + jx, y + jy);
      else ctx.lineTo(x + jx, y + jy);
    });
    ctx.strokeStyle = color;
    ctx.globalAlpha = alpha * (pass === 0 ? 1 : 0.5);
    ctx.lineWidth = width * (1 - pass * 0.18);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.stroke();
  }
  ctx.globalAlpha = 1;
}

/** Draw the board. `ownSide` tints the bottom-left base (own perspective); replays pass 'blue' (global view). */
export function drawBoard(ctx: CanvasRenderingContext2D, size: number, opts: { ownSide?: 'blue' | 'red'; labels?: boolean } = {}) {
  const own = opts.ownSide ?? 'blue';
  const enemy = own === 'blue' ? 'red' : 'blue';
  ctx.clearRect(0, 0, size, size);
  // slate + faint vignette
  const g = ctx.createRadialGradient(size * 0.5, size * 0.5, size * 0.1, size * 0.5, size * 0.5, size * 0.75);
  g.addColorStop(0, '#111A2E');
  g.addColorStop(1, '#0A101C');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);

  // river band along the anti-diagonal
  const rw = zones.riverHalfWidth * size * 2;
  chalkPath(ctx, [[0.08, 0.92], [0.92, 0.08]], size, rw, '#5B8FB9', 0.08, 11);
  // lanes
  const lw = zones.laneHalfWidth * size * 0.9;
  (['top', 'mid', 'bot'] as const).forEach((lane, i) => chalkPath(ctx, zones.lanes[lane] as Pt[], size, lw, COLORS.ink, 0.07, 21 + i));
  (['top', 'mid', 'bot'] as const).forEach((lane, i) => chalkPath(ctx, zones.lanes[lane] as Pt[], size, 1.4, COLORS.ink, 0.28, 31 + i));
  // pits
  for (const [name, p] of Object.entries(zones.pits) as [string, Pt][]) {
    const [x, y] = toCanvas(p, size);
    ctx.beginPath();
    ctx.arc(x, y, zones.pitRadius * size * 0.42, 0, Math.PI * 2);
    ctx.setLineDash([3, 4]);
    ctx.strokeStyle = 'rgba(231,238,248,0.35)';
    ctx.lineWidth = 1.2;
    ctx.stroke();
    ctx.setLineDash([]);
    if (opts.labels !== false) {
      ctx.fillStyle = 'rgba(231,238,248,0.45)';
      ctx.font = `500 ${Math.max(10, size * 0.02)}px Barlow, sans-serif`;
      ctx.textAlign = 'center';
      ctx.fillText(name === 'drake' ? 'Drake' : 'Grubs / Baron', x, y + zones.pitRadius * size * 0.42 + size * 0.03);
    }
  }
  // bases
  const base = (cx: number, cy: number, side: 'blue' | 'red', a0: number) => {
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.arc(cx, cy, zones.baseRadius * size * 0.85, a0, a0 + Math.PI / 2);
    ctx.closePath();
    ctx.fillStyle = side === 'blue' ? 'rgba(61,165,255,0.10)' : 'rgba(255,159,67,0.10)';
    ctx.fill();
    ctx.strokeStyle = side === 'blue' ? 'rgba(61,165,255,0.45)' : 'rgba(255,159,67,0.45)';
    ctx.lineWidth = 1.5;
    ctx.stroke();
  };
  base(0, size, own, -Math.PI / 2);
  base(size, 0, enemy, Math.PI / 2);
  if (opts.labels !== false) {
    ctx.fillStyle = 'rgba(231,238,248,0.35)';
    ctx.font = `500 ${Math.max(10, size * 0.022)}px Barlow, sans-serif`;
    ctx.textAlign = 'left';
    ctx.fillText('Top lane', size * 0.105, size * 0.2);
    ctx.textAlign = 'right';
    ctx.fillText('Bot lane', size * 0.895, size * 0.82);
  }
}

export function setupCanvas(canvas: HTMLCanvasElement, size: number): CanvasRenderingContext2D {
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  canvas.width = Math.round(size * dpr);
  canvas.height = Math.round(size * dpr);
  canvas.style.width = `${size}px`;
  canvas.style.height = `${size}px`;
  const ctx = canvas.getContext('2d')!;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  return ctx;
}

export const prefersReducedMotion = () => typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

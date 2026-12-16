import { Tooltip as RTooltip } from 'radix-ui';
import { useState, type ButtonHTMLAttributes, type ReactNode } from 'react';
import { useData } from '../data/store';
import type { Confidence } from '../engine/types';

export const cx = (...xs: (string | false | null | undefined)[]) => xs.filter(Boolean).join(' ');

type Variant = 'primary' | 'secondary' | 'ghost' | 'danger';
export function Button({ variant = 'secondary', size = 'md', loading, className, children, ...rest }: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant; size?: 'sm' | 'md'; loading?: boolean }) {
  return (
    <button
      {...rest}
      disabled={rest.disabled || loading}
      aria-busy={loading || undefined}
      className={cx(
        'inline-flex items-center justify-center gap-1.5 font-medium transition-[background-color,border-color,color,transform] duration-150 active:translate-y-px disabled:cursor-not-allowed disabled:opacity-45 select-none',
        size === 'sm' ? 'h-7 px-2.5 text-[13px] rounded-sm' : 'h-9 px-3.5 text-sm rounded-md',
        variant === 'primary' && 'bg-chalk text-slate hover:bg-[#ffe066] font-semibold',
        variant === 'secondary' && 'border border-line-strong bg-raised text-ink hover:border-muted/60 hover:bg-[#1b2844]',
        variant === 'ghost' && 'text-muted hover:text-ink hover:bg-raised',
        variant === 'danger' && 'border border-bad/40 text-bad hover:bg-bad/10',
        className,
      )}
    >
      {loading && <span className="size-3 animate-spin rounded-full border-2 border-current border-r-transparent" aria-hidden />}
      {children}
    </button>
  );
}

export function Tip({ content, children }: { content: ReactNode; children: ReactNode }) {
  return (
    <RTooltip.Root delayDuration={250}>
      <RTooltip.Trigger asChild>{children}</RTooltip.Trigger>
      <RTooltip.Portal>
        <RTooltip.Content sideOffset={6} className="z-50 max-w-72 rounded-sm border border-line-strong bg-raised px-2.5 py-1.5 text-[13px] text-ink shadow-xl shadow-black/40">
          {content}
          <RTooltip.Arrow className="fill-line-strong" />
        </RTooltip.Content>
      </RTooltip.Portal>
    </RTooltip.Root>
  );
}

/** "7/9" with a thin ring whose arc is the rate. The only place counts are rendered, so n is never hidden. */
export function EvidenceChip({ k, n, onClick, label, confidence = 'high' }: { k: number; n: number; onClick?: () => void; label?: string; confidence?: Confidence }) {
  const rate = n ? k / n : 0;
  const r = 7, c = 2 * Math.PI * r;
  const body = (
    <>
      <svg width="18" height="18" viewBox="0 0 18 18" aria-hidden className="-ml-0.5">
        <circle cx="9" cy="9" r={r} fill="none" stroke="var(--color-line-strong)" strokeWidth="2" />
        <circle cx="9" cy="9" r={r} fill="none" stroke="var(--color-chalk)" strokeWidth="2" strokeDasharray={`${rate * c} ${c}`} transform="rotate(-90 9 9)" />
      </svg>
      <span className="font-mono text-[12.5px] text-ink">{k}/{n}</span>
    </>
  );
  const cls = cx('inline-flex h-7 items-center gap-1.5 rounded-sm border px-2 whitespace-nowrap', confidence === 'low' ? 'border-dashed border-line-strong' : 'border-line-strong', onClick && 'hover:border-chalk/70 hover:bg-chalk/5 cursor-pointer');
  return onClick ? (
    <button type="button" className={cls} onClick={onClick} aria-label={`${label ?? 'Evidence'}: ${k} of ${n} games. Show games`}>{body}</button>
  ) : (
    <span className={cls} aria-label={`${k} of ${n} games`}>{body}</span>
  );
}

/** Horizontal rate bar with a tick for the league baseline. */
export function LeagueTickBar({ rate, league, color = 'var(--color-chalk)', width = 120, label }: { rate: number; league?: number; color?: string; width?: number; label?: string }) {
  return (
    <span className="inline-flex items-center gap-2" aria-label={label ?? `${Math.round(rate * 100)}%${league != null ? `, league ${Math.round(league * 100)}%` : ''}`}>
      <span className="relative h-1.5 rounded-full bg-line" style={{ width }}>
        <span className="absolute inset-y-0 left-0 rounded-full" style={{ width: `${Math.min(1, rate) * 100}%`, background: color }} />
        {league != null && <span className="absolute -top-1 h-3.5 w-0.5 bg-ink" style={{ left: `calc(${Math.min(1, league) * 100}% - 1px)` }} title={`League ${Math.round(league * 100)}%`} />}
      </span>
    </span>
  );
}

export function ConfidenceMark({ c }: { c: Confidence }) {
  const label = { high: 'Strong signal', medium: 'Moderate signal', low: 'Low sample: read as a hint' }[c];
  return (
    <Tip content={label}>
      <span className="inline-flex items-center gap-1.5 text-[12px] text-muted" aria-label={label}>
        <span className={cx('size-2.5 rounded-full border-2 border-chalk', c === 'high' && 'bg-chalk', c === 'medium' && 'bg-chalk/30', c === 'low' && 'border-dashed border-muted')} />
        {c === 'high' ? 'Strong' : c === 'medium' ? 'Moderate' : 'Hint'}
      </span>
    </Tip>
  );
}

export function ChampIcon({ id, size = 28, dim, title, badge }: { id: string | null; size?: number; dim?: boolean; title?: string; badge?: ReactNode }) {
  const d = useData();
  const [err, setErr] = useState(false);
  const name = id ? d.champName(id) : 'No ban';
  const src = id ? d.portrait(id) : null;
  return (
    <span className={cx('relative inline-flex shrink-0 items-center justify-center overflow-hidden rounded-sm bg-raised font-display font-semibold text-muted ring-1 ring-line-strong', dim && 'opacity-35 grayscale')} style={{ width: size, height: size, fontSize: size * 0.38 }} title={title ?? name}>
      {src && !err ? <img src={src} alt={name} width={size} height={size} loading="lazy" onError={() => setErr(true)} className="size-full scale-110 object-cover" /> : <span aria-label={name}>{id ? name.slice(0, 2) : '–'}</span>}
      {badge}
    </span>
  );
}

export function Skeleton({ className }: { className?: string }) {
  return <span className={cx('block animate-pulse rounded-sm bg-raised', className)} aria-hidden />;
}

export function EmptyState({ title, children, action }: { title: string; children?: ReactNode; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-start gap-3 rounded-md border border-dashed border-line-strong p-6">
      <h3 className="text-xl font-semibold">{title}</h3>
      {children && <div className="max-w-prose text-muted">{children}</div>}
      {action}
    </div>
  );
}

export function SideDot({ side }: { side: 'blue' | 'red' }) {
  return <span className="inline-flex items-center gap-1 text-[12px] font-medium" style={{ color: side === 'blue' ? 'var(--color-blue-side)' : 'var(--color-red-side)' }}><span className="size-2 rounded-full bg-current" />{side === 'blue' ? 'Blue' : 'Red'}</span>;
}

export function Segmented<T extends string>({ value, options, onChange, label }: { value: T; options: { value: T; label: string }[]; onChange: (v: T) => void; label: string }) {
  return (
    <div role="radiogroup" aria-label={label} className="inline-flex rounded-md border border-line-strong bg-surface p-0.5">
      {options.map((o) => (
        <button key={o.value} role="radio" aria-checked={value === o.value} onClick={() => onChange(o.value)} className={cx('h-7 rounded-sm px-2.5 text-[13px] transition-colors', value === o.value ? 'bg-raised text-ink shadow-sm ring-1 ring-line-strong' : 'text-muted hover:text-ink')}>
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function fmtDate(iso: string) {
  return new Date(iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
}
export const fmtTime = (s: number | null | undefined) => (s == null ? '–' : `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, '0')}`);
export const pctx = (x: number) => `${Math.round(x * 100)}%`;

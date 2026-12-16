import { useParams, useSearchParams } from 'react-router';
import { useData } from '../data/store';
import type { Filters } from '../engine/context';

export const DEFAULT_US = '47351'; // Cloud9 Kia
export const DEFAULT_THEM = '54198'; // LYON

export type WindowKey = '6m' | '12m' | '24m';
export const WINDOWS: { value: WindowKey; label: string; days: number }[] = [
  { value: '6m', label: '6 months', days: 183 },
  { value: '12m', label: '12 months', days: 365 },
  { value: '24m', label: 'All data', days: 730 },
];

export interface UiFilters { window: WindowKey; side: 'any' | 'blue' | 'red'; fp: 'any' | 'fp' | 'sp'; g: string; league: string }

/** Filter state lives in the URL so every view is shareable. Window is relative to the latest game in the data. */
export function useFilters() {
  const [sp, setSp] = useSearchParams();
  const d = useData();
  const ui: UiFilters = {
    window: (sp.get('w') as WindowKey) || '12m',
    side: (sp.get('side') as UiFilters['side']) || 'any',
    fp: (sp.get('fp') as UiFilters['fp']) || 'any',
    g: sp.get('g') || '',
    league: sp.get('lg') || '',
  };
  const days = WINDOWS.find((w) => w.value === ui.window)?.days ?? 365;
  const from = new Date(Date.parse(d.latestDate) - days * 86_400_000).toISOString();
  const window: Filters = { from, leagues: ui.league ? ui.league.split(',') : undefined };
  const team: Filters = {
    ...window,
    side: ui.side,
    firstPick: ui.fp,
    gameNumbers: ui.g ? ui.g.split(',').map(Number) : undefined,
  };
  const set = (patch: Partial<UiFilters>) => {
    const next = new URLSearchParams(sp);
    const keys: Record<keyof UiFilters, string> = { window: 'w', side: 'side', fp: 'fp', g: 'g', league: 'lg' };
    for (const [k, v] of Object.entries(patch) as [keyof UiFilters, string][]) {
      const def = { window: '12m', side: 'any', fp: 'any', g: '', league: '' }[k];
      if (!v || v === def) next.delete(keys[k]); else next.set(keys[k], v);
    }
    setSp(next, { replace: true });
  };
  const active = (ui.side !== 'any' ? 1 : 0) + (ui.fp !== 'any' ? 1 : 0) + (ui.g ? 1 : 0) + (ui.league ? 1 : 0);
  const key = `${from}|${ui.side}|${ui.fp}|${ui.g}|${ui.league}`;
  return { ui, window, team, set, active, key, reset: () => { const n = new URLSearchParams(sp); ['side', 'fp', 'g', 'lg'].forEach((k) => n.delete(k)); setSp(n, { replace: true }); } };
}

export function useMatchup() {
  const p = useParams();
  return { us: p.us ?? DEFAULT_US, them: p.them ?? DEFAULT_THEM };
}

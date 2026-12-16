import { ChevronDown } from 'lucide-react';
import { useData } from '../data/store';
import { cx } from './kit';

export const LEAGUE_ORDER = ['LCS', 'LTA North', 'LTA South', 'LTA Cross-Conference', 'LEC', 'LCK'];

/** Native select grouped by league (keyboard and screen-reader friendly by default). */
export function TeamSelect({ label, value, onChange, accent }: { label: string; value: string; onChange: (id: string) => void; accent?: boolean }) {
  const d = useData();
  const groups = LEAGUE_ORDER.map((lg) => ({ lg, teams: d.core.teams.filter((t) => t.league === lg).sort((a, b) => b.lastPlayed.localeCompare(a.lastPlayed)) })).filter((g) => g.teams.length);
  return (
    <label className="relative inline-flex items-center">
      <span className="sr-only">{label}</span>
      <select
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className={cx('h-10 cursor-pointer appearance-none rounded-md border bg-surface py-0 pr-9 pl-3 font-display text-[22px] font-semibold tracking-wide hover:border-muted/60', accent ? 'border-chalk/40 text-chalk' : 'border-line-strong text-ink')}
      >
        {groups.map((g) => (
          <optgroup key={g.lg} label={g.lg}>
            {g.teams.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
          </optgroup>
        ))}
      </select>
      <ChevronDown size={16} className="pointer-events-none absolute right-3 text-muted" />
    </label>
  );
}

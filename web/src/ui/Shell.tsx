import { BookOpen, ClipboardList, Crosshair, Eye, LayoutGrid, Swords } from 'lucide-react';
import { NavLink, Outlet, useLocation, useNavigate, useSearchParams } from 'react-router';
import { useData } from '../data/store';
import { cx } from './kit';
import { DEFAULT_THEM, DEFAULT_US, useMatchup } from './filters';
import { TeamSelect } from './TeamSelect';

export function Logo({ className }: { className?: string }) {
  return (
    <span className={cx('inline-flex items-baseline gap-1 font-display font-bold tracking-wide', className)}>
      Tellscope<span className="text-chalk" aria-hidden>◆</span>
    </span>
  );
}

const NAV = [
  { to: (u: string, t: string) => `/dossier/${u}/${t}`, match: '/dossier', label: 'Dossier', icon: Eye },
  { to: (u: string, t: string) => `/series/${u}/${t}`, match: '/series', label: 'Series Board', icon: Swords },
  { to: (u: string, t: string) => `/prep/${u}/${t}`, match: '/prep', label: 'Prep Sheet', icon: ClipboardList },
  { to: (u: string) => `/self/${u}`, match: '/self', label: 'Self-Scout', icon: Crosshair },
  { to: () => '/method', match: '/method', label: 'Methodology', icon: BookOpen },
];

export function Shell() {
  const { us, them } = useMatchup();
  const loc = useLocation();
  const nav = useNavigate();
  const [sp] = useSearchParams();
  const d = useData();
  const qs = sp.toString() ? `?${sp}` : '';
  const section = loc.pathname.split('/')[1];
  const showMatchup = ['dossier', 'series', 'prep'].includes(section);
  const swap = (u: string, t: string) => nav(`/${section}/${u}/${t}${qs}`);

  return (
    <div className="slate-dust flex min-h-dvh">
      <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50 focus:rounded-sm focus:bg-chalk focus:px-3 focus:py-1.5 focus:text-slate">Skip to content</a>
      <nav aria-label="Primary" className="no-print sticky top-0 flex h-dvh w-[76px] shrink-0 flex-col items-center gap-1 border-r border-line bg-slate/80 py-4 backdrop-blur lg:w-[200px] lg:items-stretch lg:px-3">
        <NavLink to="/" className="mb-5 px-2 text-2xl lg:text-[26px]" aria-label="Tellscope home"><span className="hidden lg:inline"><Logo /></span><span className="font-display text-chalk lg:hidden">◆</span></NavLink>
        <NavLink to="/" end className={({ isActive }) => cx(navCls, isActive && navActive)}><LayoutGrid size={18} /><span className="hidden lg:inline">Matchup</span></NavLink>
        {NAV.map((n) => (
          <NavLink key={n.label} to={n.to(us, them) + (n.match === '/method' ? '' : qs)} className={() => cx(navCls, loc.pathname.startsWith(n.match) && navActive)} aria-label={n.label}>
            <n.icon size={18} /><span className="hidden lg:inline">{n.label}</span>
          </NavLink>
        ))}
        <div className="mt-auto hidden px-2 text-[11.5px] leading-snug text-faint lg:block">
          {d.manifest.synthetic ? <span className="text-bad">Synthetic test data</span> : <>{d.manifest.coverage.games.toLocaleString()} pro games through {d.latestDate.slice(0, 10)}</>}
        </div>
      </nav>
      <div className="flex min-w-0 flex-1 flex-col">
        {showMatchup && (
          <header className="no-print sticky top-0 z-30 flex flex-wrap items-center gap-x-3 gap-y-2 border-b border-line bg-slate/85 px-6 py-3 backdrop-blur">
            <TeamSelect label="Us" value={us} onChange={(t) => swap(t, t === them ? (us === DEFAULT_THEM ? DEFAULT_US : us) : them)} />
            <span className="font-display text-lg text-faint">vs</span>
            <TeamSelect label="Opponent" value={them} onChange={(t) => swap(t === us ? them : us, t)} accent />
          </header>
        )}
        <main id="main" className="flex-1 px-6 py-6 lg:px-8">
          <Outlet />
        </main>
        <footer className="no-print border-t border-line px-6 py-4 text-[12px] leading-relaxed text-faint lg:px-8">
          {d.manifest.attribution}
        </footer>
      </div>
    </div>
  );
}

const navCls = 'flex h-10 items-center justify-center gap-3 rounded-md text-[14px] font-medium text-muted transition-colors hover:bg-raised hover:text-ink lg:justify-start lg:px-3';
const navActive = 'bg-raised text-ink ring-1 ring-line-strong [&>svg]:text-chalk';

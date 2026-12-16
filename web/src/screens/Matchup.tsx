import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { loadTrails } from '../data/load';
import { useData } from '../data/store';
import { teamGames } from '../engine/context';
import type { TrailFile } from '../engine/types';
import { DEFAULT_THEM, DEFAULT_US } from '../ui/filters';
import { Button, cx, fmtDate } from '../ui/kit';
import { GhostMap, trailPts } from '../ui/map/GhostMap';
import { LEAGUE_ORDER, TeamSelect } from '../ui/TeamSelect';

export function Matchup() {
  const d = useData();
  const nav = useNavigate();
  const [us, setUs] = useState(localStorage.getItem('tells.us') ?? DEFAULT_US);
  const [them, setThem] = useState(localStorage.getItem('tells.them') ?? DEFAULT_THEM);
  const [trails, setTrails] = useState<TrailFile | null>(null);
  useEffect(() => { localStorage.setItem('tells.us', us); localStorage.setItem('tells.them', them); }, [us, them]);
  useEffect(() => { setTrails(null); loadTrails(them).then(setTrails, () => setTrails(null)); }, [them]);

  const from = new Date(Date.parse(d.latestDate) - 365 * 86_400_000).toISOString();
  const tg = useMemo(() => teamGames(d.games, them, { from }), [d.games, them, from]);
  const ghosts = useMemo(() => {
    if (!trails) return [];
    return tg.filter((t) => trails.trails[t.game.gameId]).slice(-40).map((t) => ({ gameId: t.game.gameId, side: t.us.side, pts: trailPts(trails.trails[t.game.gameId].xy) }));
  }, [trails, tg]);

  const groups = LEAGUE_ORDER.map((lg) => ({ lg, teams: d.core.teams.filter((t) => t.league === lg).sort((a, b) => b.games - a.games) })).filter((g) => g.teams.length);

  return (
    <div className="mx-auto flex max-w-[1240px] flex-col gap-12">
      <section className="grid items-center gap-10 lg:grid-cols-[minmax(0,1fr)_minmax(0,560px)]">
        <div className="flex flex-col gap-6">
          <h1 className="text-[clamp(48px,6.5vw,84px)] leading-[0.92] font-bold">Every draft<br />has a tell.</h1>
          <p className="max-w-[46ch] text-lg text-muted">
            Tellscope reads an opponent’s draft history and the early game it gives away, from {d.manifest.coverage.games.toLocaleString()} official pro games. Every number links to the games behind it.
          </p>
          <div className="flex flex-col gap-3 rounded-md border border-line bg-surface/70 p-4">
            <div className="flex flex-wrap items-center gap-3">
              <TeamSelect label="Us" value={us} onChange={(t) => { setUs(t); if (t === them) setThem(us); }} />
              <span className="font-display text-lg text-faint">vs</span>
              <TeamSelect label="Opponent" value={them} onChange={(t) => { setThem(t); if (t === us) setUs(them); }} accent />
            </div>
            <div className="flex flex-wrap gap-2">
              <Button variant="primary" onClick={() => nav(`/dossier/${us}/${them}`)}>Open the dossier</Button>
              <Button onClick={() => nav(`/series/${us}/${them}`)}>Simulate a Fearless series</Button>
            </div>
          </div>
        </div>
        <figure className="flex flex-col gap-2">
          <GhostMap trails={ghosts} redrawKey={them} maxSize={560} label={`${d.teamName(them)} jungler paths, first six minutes, ${ghosts.length} recent games`} />
          <figcaption className="text-[13px] text-muted">
            {d.teamName(them)}’s jungler from 1:15 to 6:00 in their last {ghosts.length} games. Chalk line: the most typical path. Their base is bottom-left in every game.
          </figcaption>
        </figure>
      </section>

      <section aria-labelledby="teams-h" className="flex flex-col gap-4">
        <h2 id="teams-h" className="text-2xl font-semibold">Pick an opponent</h2>
        <div className="grid gap-x-10 gap-y-6 md:grid-cols-2 xl:grid-cols-3">
          {groups.map((g) => (
            <div key={g.lg}>
              <h3 className="mb-1 border-b border-line pb-1 text-lg text-muted">{g.lg}</h3>
              <ul>
                {g.teams.map((t) => (
                  <li key={t.id}>
                    <Link to={`/dossier/${us === t.id ? them : us}/${t.id}`} onClick={() => setThem(t.id)} className={cx('flex items-baseline gap-3 rounded-sm px-2 py-1.5 hover:bg-raised', t.id === them && 'text-chalk')}>
                      <span className="flex-1 truncate font-medium">{t.name}</span>
                      <span className="font-mono text-[12px] text-muted">{t.games} games</span>
                      <span className="w-24 text-right text-[12px] text-faint">{fmtDate(t.lastPlayed)}</span>
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}

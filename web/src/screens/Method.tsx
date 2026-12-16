import { useData } from '../data/store';
import { FEATURE_LABEL } from '../engine/planRead';
import type { PlanFeature } from '../engine/types';
import { fmtDate, pctx } from '../ui/kit';

/** Methodology, generated from the build artifacts: coverage, definitions and the backtest, with its weak spots. */
export function Method() {
  const d = useData();
  const m = d.manifest;
  const bt = d.backtest;
  const targets = bt ? [...new Set(bt.metrics.map((r) => r.target))] : [];
  return (
    <article className="mx-auto flex max-w-[860px] flex-col gap-10 pb-10">
      <header>
        <h1 className="text-[44px] leading-none font-bold">How Tellscope knows</h1>
        <p className="mt-3 text-lg text-muted">Every number on screen is a count of real games you can open. This page explains where the games come from, how a habit becomes a tell, and how well the predictions held up on games they hadn’t seen.</p>
      </header>

      <Section title="The data">
        <p>{m.coverage.games.toLocaleString()} official games in {m.coverage.series} series from LCS, LTA, LEC and LCK, through {fmtDate(d.latestDate)}, from GRID’s hackathon event feeds{m.gridRepoCommit && <> (dataset commit <code className="font-mono text-[13px]">{m.gridRepoCommit.slice(0, 10)}</code>)</>}. {m.excluded.invalid + m.excluded.incomplete} games were left out because their feed was marked invalid or never reached the end of the game.</p>
        <table className="mt-3 w-full text-[14px]">
          <thead><tr className="text-left text-muted"><th className="py-1 font-medium">Event</th><th className="font-medium">Dates</th><th className="text-right font-medium">Games</th></tr></thead>
          <tbody>
            {m.coverage.byEvent.map((e) => (
              <tr key={e.name} className="border-t border-line"><td className="py-1">{e.name}</td><td className="text-muted">{e.from} to {e.to}</td><td className="text-right font-mono text-[13px]">{e.games}</td></tr>
            ))}
          </tbody>
        </table>
      </Section>

      <Section title="From event feed to features">
        <p>A Python pipeline replays each game’s event stream (with rollbacks and reversed item purchases undone) and keeps per-game facts only: the draft, rosters, every player’s position about every 2 seconds, kills, objectives and towers. Statistics are computed in the app from those facts, so every number can trace back to its games.</p>
        <ul className="list-disc pl-5">
          <li><b>Roles</b> come from where each player spends 1:30–8:00, matched to the five roles, with a player’s usual role as a tiebreak.</li>
          <li><b>Jungle start</b> is the side of the map the jungler is on at 1:30–2:10. <b>First gank</b> is the first time the jungler stands within reach of a lane for 10 seconds between 2:30 and 7:00.</li>
          <li><b>Level 1</b> uses positions at 1:00–1:25: three or more players past the river is an invade, three or more at the river is river cover. Position samples before 1:15 are sparse, so this is the weakest feature.</li>
          <li>Positions are mirrored so every team plays from the bottom-left base, which makes blue- and red-side games comparable.</li>
        </ul>
      </Section>

      <Section title="When a habit becomes a tell">
        <p>For each candidate habit, Tellscope counts the games where it happened (k) out of the games where it could have (n), and compares that with the league rate in the same window. It ranks habits by |z| × log(1 + n), so a strong pattern in few games doesn’t outrank a solid one in many. Low-sample tells are marked as hints.</p>
      </Section>

      <Section title="Early-game predictions">
        <p>The Plan Read blends four levels of evidence, each shrunk towards the one below by its sample size: this jungler champion, the style of jungler (k-means on five jungle behaviours, {Object.keys(d.core.archetypes.members).length} styles), the team’s habit and the league. The pull of each level is set by κ; the backtest chose κ = {bt?.chosen.kappas.team ?? 6} (team), {bt?.chosen.kappas.archetype ?? 4} (style) and {bt?.chosen.kappas.champion ?? 3} (champion).</p>
        <p>Pick and ban predictions score each available champion on the player’s recent pool (recency half-life 120 days), the team’s choices in the same draft phase and league presence, and show the term that drove the score.</p>
      </Section>

      {bt && (
        <Section title="Backtest: predictions on unseen games">
          <p>Rolling origin: every prediction uses only games dated before the game being predicted. Parameters were tuned on the earlier {bt.window.tuneGames} games from {bt.window.cutoff} and the results below come from the {bt.window.holdoutGames} games after that ({fmtDate(bt.window.from)} to {fmtDate(bt.window.to)}). Brackets are 95% bootstrap intervals.</p>
          <h3 className="mt-2 text-xl font-semibold">Next pick or ban</h3>
          <div className="grid gap-3 sm:grid-cols-2">
            <Stat label="Tellscope, in top 5" value={pctx(bt.picks.model.top5)} ci={bt.picks.model.ci95top5} strong />
            <Stat label="Meta only, in top 5" value={pctx(bt.picks.metaOnly.top5)} ci={bt.picks.metaOnly.ci95top5} />
          </div>
          <p className="text-[14px] text-muted">{bt.picks.n.toLocaleString()} draft actions. Top-1: {pctx(bt.picks.model.top1)} against {pctx(bt.picks.metaOnly.top1)} for meta only.</p>
          <h3 className="mt-4 text-xl font-semibold">Early-game reads</h3>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[560px] text-[14px]">
              <thead><tr className="text-left text-muted"><th className="py-1 font-medium">Read</th><th className="font-medium">Model</th><th className="text-right font-medium">Accuracy</th><th className="text-right font-medium">Log loss</th><th className="text-right font-medium">n</th></tr></thead>
              <tbody>
                {targets.map((t) => bt.metrics.filter((r) => r.target === t).map((r, i) => (
                  <tr key={t + r.model} className={i === 0 ? 'border-t border-line-strong' : ''}>
                    <td className="py-1">{i === 0 ? FEATURE_LABEL[t as PlanFeature] ?? t : ''}</td>
                    <td className={i === 0 ? 'text-ink' : 'text-muted'}>{r.model}</td>
                    <td className="text-right font-mono text-[13px]">{pctx(r.acc)} <span className="text-faint">[{pctx(r.ci95.acc[0])}, {pctx(r.ci95.acc[1])}]</span></td>
                    <td className="text-right font-mono text-[13px]">{r.logloss.toFixed(3)}</td>
                    <td className="text-right font-mono text-[13px]">{r.n}</td>
                  </tr>
                )))}
              </tbody>
            </table>
          </div>
          <p><b>What this shows.</b> Pick and ban predictions clearly beat the meta baseline. Early-game reads are harder. The tuned κ values are large, so the model leans heavily on the league: a team’s early-game habit in 30 or 60 games is a weaker signal than it looks. Knowing the locked jungler gives the best log loss on all four reads, but only by a little, and accuracy barely moves. So the Plan Read says when a read is the same with any jungler, and the readability score shows which reads are worth trusting for a given team.</p>
        </Section>
      )}

      <Section title="Limits">
        <ul className="list-disc pl-5">
          <li>Some teams have under 30 games in a window; their tells are marked as hints.</li>
          <li>Position samples are about every 2 seconds and sparse before 1:15. About a third of the 0–6 minute path has gaps longer than 10 seconds; gaps are interpolated and drawn dashed in replays.</li>
          <li>Wards, vision and summoner spells are not in the feed, so vision-based reads are out of scope.</li>
        </ul>
      </Section>

      <Section title="Credits">
        <p className="text-muted">{m.attribution} Built {fmtDate(m.builtAt)}.</p>
      </Section>
    </article>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="flex flex-col gap-3 leading-relaxed [&_p]:max-w-[70ch]">
      <h2 className="text-[28px] font-semibold">{title}</h2>
      {children}
    </section>
  );
}

function Stat({ label, value, ci, strong }: { label: string; value: string; ci: [number, number]; strong?: boolean }) {
  return (
    <div className="flex flex-col rounded-md border border-line p-4">
      <span className={`num text-[44px] leading-none font-semibold ${strong ? 'text-chalk' : 'text-ink'}`}>{value}</span>
      <span className="mt-1 text-[14px] text-muted">{label}</span>
      <span className="font-mono text-[12px] text-faint">95% CI {pctx(ci[0])} to {pctx(ci[1])}</span>
    </div>
  );
}

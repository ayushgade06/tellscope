# Devpost draft (Category 2: Scouting Report, League of Legends)

**Name:** Tellscope
**Tagline:** Every draft has a tell.

## Top paragraph
Fearless Draft turned every LCS series into a five-game puzzle, and coaches still answer the most important question by hand: *if they draft this, what will they do?* Tellscope answers it from 1,694 official GRID games. It finds each opponent's tells (what they ban first, what they spend in Game 1, how their pools thin by Game 3), and inside a Fearless series board it predicts their next pick or ban and re-reads their early game the moment they lock a jungler, drawn on the map from their own games. Every number shows its sample and opens the games behind it, down to a 2D replay. A rolling backtest reports how often it is right: the real pick or ban is in its top 5 39% of the time, against 25% for the meta.

## Inspiration
Fearless means the champion pool shrinks every game, so a team's Game 1 and Game 4 are different teams. Stats that average over a season hide that. We wanted a scouting tool a coach can trust in the five minutes before a draft: short, specific and checkable.

## What it does
- **Dossier:** the opponent's tells with `k/n` and the league rate; draft heat table by phase; Fearless shifts by game number and pool runway; player pools; early-game reads.
- **Series Board:** Bo3/Bo5 hard Fearless with First Selection; next pick/ban predictions with reasons; ban targets; burned shelf; Plan Read that updates on the jungler lock; undo, share by URL, load a real series.
- **Evidence everywhere:** click any count for the list of games, then replay the first 15 minutes on a 2D map.
- **Prep Sheet** to print, **Self-Scout** for your own team, and a **Methodology** page generated from the build.

## How we built it
Python pipeline (orjson, DuckDB, numpy) replays the GRID event feeds into per-game facts: drafts, inferred roles, positions resampled every 5 s, objectives and 20 early-game features. A React + TypeScript app computes every statistic in the browser from those facts, so each number traces to its games. *TODO: JetBrains tools and what each did (must match the README table).*

## Challenges
Irregular position sampling (sparse before 1:15), a game clock that has to be reconstructed, rollbacks and reversed purchases in the feed, no format field (inferred from wins), and small samples per team.

## Accomplishments
Pick/ban top-5 39.0% (95% CI 37.0–40.9) vs 24.6% meta-only on a 6-month holdout; every displayed rate carries its n and source games; no GRID data in the repository.

## What we learned
Early-game habits are weaker signals than they look: tuning pushed the model to pool heavily towards the league, and draft conditioning helps only slightly. Saying so, and showing a readability score, is more useful to a coach than an overconfident map.

## What's next
More leagues as GRID adds them; patch-aware meta; a VALORANT port of the evidence-first approach.

## Methodology write-up (condensed)
See METHODOLOGY.md. Q1, repeat patterns: Tells and Draft tabs (first-rotation bans, early picks, first-pick role, Game 1 spends) with `k/n` and league rates. Q2, Fearless Game 3–5 shifts: Fearless tab (comfort / never-played / meta share and early bans per game number, pool runway) and the Series Board (burns, runway, predictions that respect burns).

## Testing instructions
Open https://tellscope.vercel.app → Cloud9 Kia vs LYON → Open the dossier → click a `k/n` chip → Replay. Then Series Board → load "Oct 4, 2026 vs Cloud9 Kia" or start a Bo5 → type a champion and press Enter → lock LYON's jungler and watch the Plan Read and map update. Local run: see README.

**Links:** demo https://tellscope.vercel.app · code https://github.com/ayushgade06/tellscope · video TODO

**Built with:** Python, DuckDB, numpy, TypeScript, React, Vite, Tailwind CSS, Radix UI, Motion, Playwright, Vitest, GRID, Riot Data Dragon. *TODO: JetBrains tools actually used.*

## Gallery (captured from production with `web/scripts/gallery.ts`, kept outside the repo)
Upload in this order: `07-plan-read` (Lock-In), `02-dossier-tells`, `03-dossier-fearless`, `05-replay`, `08-prep-sheet`, then `01-matchup`, `06-series-board`, `04-evidence`, `09-method-backtest`, `10-self-scout`. Regenerate with `cd web && WEB_URL=https://tellscope.vercel.app npx tsx scripts/gallery.ts`.

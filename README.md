# Tellscope

**Every draft has a tell.** Tellscope reads a League of Legends opponent's draft history and the early game it gives away, from 1,694 official pro games, and puts it inside a Fearless-ready series board. Every number links to the games behind it.

Built for the Cloud9 x JetBrains "Sky's The Limit" hackathon 2026, **Category 2: Scouting Report (League of Legends)**.

- Live demo: https://tellscope.vercel.app
- Video: https://youtu.be/-h7-UUgiMn4
- Code: https://github.com/ayushgade06/tellscope
- Methodology: [METHODOLOGY.md](METHODOLOGY.md) · AI workflow story: [AI_SHOWCASE.md](AI_SHOWCASE.md)

<!-- TODO (entrant): add a hero GIF of the Series Board Lock-In at docs/evidence/hero.gif -->

## What it does

| Screen | What a coach gets |
|---|---|
| **Matchup** | Pick us and the opponent. The opponent's jungle paths from 1:15 to 6:00 are drawn on a chalkboard map, with the most typical path in chalk. |
| **Dossier: Tells** | Their habits that differ most from the league, ranked by strength, each with `k/n` games and the league rate. Click any count to see every game, then replay it. |
| **Dossier: Draft** | Champion x draft-phase heat table, the role each pick goes to, target-ban rate, flex picks. |
| **Dossier: Fearless** | How their drafts change from Game 1 to Games 4–5 (comfort, never-played and meta share, early bans) and each player's pool runway. |
| **Dossier: Players / Early game** | Recent champion pools with records; early-game reads (jungle start, first gank, first objective, level 1, first scuttle) with a "what if their jungler is X" switch. |
| **Series Board** | Draft a Bo3/Bo5 under hard Fearless with First Selection. For every action it predicts the next pick or ban with a reason, flags bans that thin their pools, shows the burned shelf and **re-reads their early game the moment they lock a jungler** (Plan Read). Undo, share by URL, or load a real series and replay a different line. |
| **Prep Sheet** | One printable page for the pre-match meeting. |
| **Self-Scout** | The same lens on your own team: what an opponent's analyst can read from you. |
| **Methodology** | Coverage, definitions and the backtest, generated from the build artifacts. |

**The two Category 2 questions, answered on screen**
1. *Repeat patterns in their drafts:* Dossier, Tells and Draft tabs (first-rotation bans, early picks, first-pick role, Game 1 spends), each with `k/n` and the league rate.
2. *How their draft strategy shifts in a Fearless Game 3, 4 or 5:* Dossier, Fearless tab (per game number) and the Series Board (burned champions, pool runway, predictions that respect burns).

## How well it predicts (holdout, rolling origin)

| Target | Tellscope | Baseline |
|---|---|---|
| Next pick or ban in top 5 (2,220 actions) | **39.0%** (95% CI 37.0–40.9) | 24.6% meta only |
| Jungle start side (428 team-games) | 69.6%, log loss 0.599 | 69.2%, 0.620 (league) |
| First gank lane (444) | 38.5%, log loss 1.204 | 33.8%, 1.218 (league) |

Early-game reads are hard, and the Methodology page says so: knowing the locked jungler improves log loss on all four reads, but only slightly. Full table and limits in [METHODOLOGY.md](METHODOLOGY.md).

## Architecture

```
GRID event feeds (local clone, never committed)
        │  pipeline/ (Python 3.14, orjson, DuckDB, numpy)
        ▼
 ingest ─► per-series facts (.cache) ─► DuckDB ─► roles, features, jungler styles
        │
        ▼  export (per-game facts only, no statistics)
 web/public/data/  core.json · trails/{team}.json · replays/{game}.json · manifest.json
        │                                       ▲
        │                              scripts/backtest.ts → backtest.json (tuned κ, metrics)
        ▼
 web/ (React 19, Vite, TypeScript, Tailwind v4, Radix, Motion)
   src/engine/   all statistics, pure and unit-tested: tells, draft tendencies, Fearless,
                 rules engine, pick prediction, Plan Read, deny, readability, backtest
   src/screens/  Matchup · Dossier · Series Board · Prep · Self-Scout · Methodology
```

The app is static: no server, no database at runtime. Statistics are computed in the browser from per-game facts, so every number can be traced to its games.

## Run it locally

You need the GRID starter data cloned **next to** this repo (it is never committed here):

```
parent/
├── stl-hackathon-2026-grid-starter/   # GRID data (lol + meta)
└── tellscope/                         # this repo
```

```bash
# 1. Pipeline: about 4 minutes on 8 cores
cd pipeline
uv sync
uv run tells all            # ingest -> load -> features -> export into web/public/data
#   (STL_DATA_DIR=/path/to/stl-hackathon-2026-grid-starter if it lives elsewhere)

# 2. Backtest (writes web/public/data/backtest.json; about 20 s)
cd ../web
npm ci
npx tsx scripts/backtest.ts

# 3. App
npm run dev                 # http://localhost:5173
```

Tests:

```bash
cd web && npx vitest run --coverage      # engine unit tests
cd web && npx playwright test            # e2e on committed synthetic fixtures
cd pipeline && uv run pytest -m "not data"   # pipeline unit tests (synthetic)
cd pipeline && uv run pytest -m data          # invariants on your local real build
```

## Deploy

The data is gitignored, so the site is built locally and uploaded as static files:

```bash
cd web && npm run build && cp vercel.json dist/ && npx vercel deploy dist --prod --project tellscope
WEB_URL=https://your-url npx tsx scripts/smoke.ts
```

## Built with JetBrains

| Tool | What it did in this project |
|---|---|
| PyCharm 2026.3.1 | Its inspections, run from the command line on `pipeline/`, flagged a `None` result in role assignment that crashed on a team of six. Following up on that report also exposed a k-means crash on identical points. Both are fixed, with tests in `pipeline/tests/test_core.py`. |

PyCharm was used late in the build, for code review. The core was built with Claude Code; see [AI_SHOWCASE.md](AI_SHOWCASE.md).

Agent instructions for any tool live in [AGENTS.md](AGENTS.md), [.junie/AGENTS.md](.junie/AGENTS.md) and the [grid-data-rules skill](.agents/skills/grid-data-rules/SKILL.md).

## Data compliance

- GRID data is used under the hackathon license. **No GRID files or derived data are committed**: `.gitignore`, a pre-commit hook (`.githooks/pre-commit`, enable with `git config core.hooksPath .githooks`) and `scripts/check-no-data.sh` (run in CI) enforce it.
- The deployed demo serves per-game facts derived from GRID data (drafts, rosters, sampled positions and events) for the demo only.
- The e2e tests run on fully synthetic fixtures (`web/tests/fixtures/data`, generated by `web/scripts/make-fixtures.ts`).
- External data: champion names and portraits from Riot's Data Dragon (`ddragon.leagueoflegends.com`), loaded by the browser; the map is drawn procedurally (no Riot map art).

## Disclaimers

Tellscope isn't endorsed by Riot Games and doesn't reflect the views or opinions of Riot Games or anyone officially involved in producing or managing Riot Games properties. Riot Games, and all associated properties are trademarks or registered trademarks of Riot Games, Inc. Not affiliated with or endorsed by Cloud9 or JetBrains. Match data provided by GRID.

## License

[MIT](LICENSE)

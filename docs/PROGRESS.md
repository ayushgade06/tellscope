# Progress

## 2026-12-16: v0.9, feature complete

**Pipeline** (`pipeline/`): ingest 745 series / 1,741 games in 80 s with 0 failures; DuckDB load; roles; 20 early-game features; jungler styles; export of 1,694 games, 44 trail files, 1,694 replays. 12 unit tests plus 3 real-data invariant tests, ruff clean.

**Engine** (`web/src/engine/`): stats, context, pools, draft tendencies, Fearless, tells, rules engine (First Selection, hard Fearless, URL state with re-validation), pick prediction, Plan Read, deny, trails, readability, backtest. 39 unit tests; engine coverage 94.9% of statements, 99.7% of lines.

**App** (`web/src/`): Matchup, Dossier (Tells, Draft, Fearless, Players, Early game), Evidence drawer with replay, Series Board, Prep Sheet (print), Self-Scout, Methodology, 404. Checked in Chrome on real data.

**Backtest:** next pick or ban in top 5 39.0% vs 24.6% meta-only; early-game reads see METHODOLOGY.md.

**E2E:** 9 Playwright tests (desktop + mobile smoke) on synthetic fixtures, green; the series-board flow passed 5 of 5 repeats.

### Bugs found and fixed while building
- Backtest too slow (refit per κ) → count/shrink split, 27 s.
- Best-of inferred from max game number gave "Bo4" → inferred from wins.
- Ghost-path zigzags from sparse pre-1:15 samples → paths start at 1:15.
- Series board lost actions on fast typing (async router state) → React state mirrored to the URL.
- Replay clock ran at a fraction of real speed (delta read inside a lazy updater).
- Search picked Anivia for "vi" → prefix matches rank first.

### Left for the entrant
See the final report: deploy, video, JetBrains tools table and screenshots, Devpost form, tag `v1.0-submission`.

## 2026-12-16: deployed

Production: https://tellscope.vercel.app (Vercel, static build of `web/dist` uploaded with `vercel deploy dist --prod`). `scripts/smoke.ts` passes against production; the judge path (dossier, evidence drawer, replay, series board with `/` search and lock-in, Plan Read) was checked in Chrome on the live site. Code: https://github.com/ayushgade06/tellscope.

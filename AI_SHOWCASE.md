# AI-powered workflow

How Tellscope was built with coding agents. **Only real events are listed.**

## 1. Setup

- **Agent used for the core build:** Claude Code (Claude Opus), run from a terminal in the project folder, working from the written spec `HACKATHON_PROJECT_PLAN.md`.
- **Project instructions:** [AGENTS.md](AGENTS.md) (read by Junie, Air and other ACP agents), [.junie/AGENTS.md](.junie/AGENTS.md), and the [grid-data-rules skill](.agents/skills/grid-data-rules/SKILL.md).
- **Guardrails:** pre-commit hook rejecting data paths, `scripts/check-no-data.sh` in CI, synthetic-only test fixtures.
- **JetBrains:** PyCharm 2026.3.1. Claude Code ran its command-line inspector (`inspect.bat`) on `pipeline/`. The shared project config is in `pipeline/.idea/`.

## 2. Workflow pattern

1. A human-written spec (the plan: features, data contract, milestones, acceptance criteria).
2. The agent reads the real data first (feed format, clock, draft order, First Selection) before writing features.
3. Engine code is pure TypeScript with unit tests written alongside; the UI is checked in a real browser on real data after each screen.
4. Every bug found in the browser became a fix plus a test (see stories).
5. Numbers in the docs are pasted from artifacts (`manifest.json`, `backtest.json`), not written from memory.

## 3. Stories (real events from this build)

**(a) The browser caught a data bug the tests could not.** Loading a real LYON vs Cloud9 series into the Series Board ended a 4-game series as a Bo3. Tracing it showed `bestOf` was inferred from the highest game number, which labelled 183 games "Bo4". The fix infers the format from the winner's game count (`pipeline/tells_pipeline/load.py: infer_best_of`), with a unit test and a real-data invariant test (`bestOf ∈ {1, 3, 5}`).

**(b) A 10-minute backtest became 27 seconds.** The first κ grid search refit every model for each of 64 combinations and did not finish. Splitting Plan Read into a count step and a cheap shrink step (`planCounts` / `planFromCounts`) let the tuner reuse cached counts.

**(c) Honest tuning moved the numbers.** κ kept landing on the edge of the grid (8, then 32). Widening the grid to 128 changed the conclusion in the docs: early-game habits deserve heavy pooling towards the league, and draft conditioning helps log loss only slightly. The README and Methodology report that, not the earlier, rosier reading.

**(d) E2E tests found a race a human demo would miss.** The Playwright series-board test typed 20 champions quickly and lost actions. The cause: board state lived only in the URL, and router updates are asynchronous, so late URL updates were read back as outside changes and reverted the board. Fixed by keeping React state as the source of truth and remembering every encoding the board wrote; the test passed 5 of 5 repeats.

**(e) Looking at the map, not the numbers.** The chalk "typical path" zigzagged back to base. Checking 94 trails ruled out a feed glitch; the zigzags were interpolation across sparse samples before 1:15. Ghost paths now start at 1:15, and the captions say so.

**(f) PyCharm found a crash that the tests and linter had missed.** After the core build, Claude Code ran PyCharm's inspections on the pipeline. Most reports were type noise from loosely typed event data, but one was real: `roles.assign_game` could end with no assignment and then loop over `None`. A six-player input reproduced the crash. The pipeline already skips such teams, so no published number was affected, but the function now fails with a clear error. Checking another report in `archetypes.kmeans` led to a second crash, on identical points. Both have tests, and a second PyCharm run no longer reports the `None` problem.

## 4. Metrics

- Tests: 39 engine unit tests, 14 pipeline unit tests, 3 real-data invariant tests, 9 e2e tests.
- Bugs found by running the product (browser or e2e) and fixed: 6 (listed in `docs/PROGRESS.md`); the format and series-race fixes have regression tests.
- Anthropic API spend for product features: $0 (no LLM feature shipped).

## 5. What did not work

- The first archetype clustering was lopsided (27/2/1) until z-scores were clipped.
- First-gank detection covered only 30% of games until pit centres were calibrated from real kill positions.
- The draft-conditioned early-game read, the idea the project started from, turned out to add little over team habit. The product now says so and shows readability instead of overselling it.

## 6. Compliance

Agents were kept away from the data by the rules in `AGENTS.md` and the skill, the pre-commit hook, the CI check, and synthetic fixtures for every test that runs in CI.

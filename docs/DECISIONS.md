# Decisions

Each entry: the decision, why, and what would change it.

1. **Name: Tellscope** (plan name was TELLS). It sounds like "telescope", which is near-identical in English, Dutch, German, Czech and Russian, keeps the "tell" idea, and had no GitHub repos named tellscope.
2. **Static app, statistics in the browser.** The pipeline exports per-game facts; every number is computed in `web/src/engine` from games the user can open. No server to keep alive during judging. Revisit if `core.json` (5.6 MB, 524 KB gzipped) grows past about 2 MB gzipped.
3. **Own-perspective mirror is the anti-diagonal** `(u, v) → (1 − v, 1 − u)`. It matched real occupancy with correlation 0.930 against 0.884 for point reflection, and keeps the top lane on top.
4. **Interpolated positions inside gaps are used for features** (flagged, drawn dashed). Without them first-gank coverage was 30%; with calibrated pits and lane-polyline distance it is 63%.
5. **Ghost paths start at 1:15.** Before that, samples are sparse and lines are mostly interpolation out of the fountain, which made the typical path zigzag to base.
6. **Format inferred from the winner's game count.** The feeds have no best-of field; the first version used the highest game number and labelled 183 games "Bo4". Fixed in `load.infer_best_of` with a unit test.
7. **Jungler styles: k = 3, z clipped at ±1.5.** Unclipped z gave lopsided clusters (27/2/1). A separate pre-2026 clustering is used by the backtest to avoid leakage.
8. **κ tuned on log loss: κ_T = 64, κ_A = 128, κ_C = 32.** Grids {2..8} and {2..32} both chose the top edge, so the grid was widened to 128. The data prefers strong pooling towards the league. Pick weights: affinity 1, team phase 0.5, meta 1, role fit 0.3.
9. **Backtest split:** targets from Jan 1, 2026; earliest half tunes, latest half (Apr 13 to Oct 13, 2026) is the reported holdout. The count step (`planCounts`) is separated from the shrink step (`planFromCounts`) so tuning reuses cached counts (27 s instead of a run that did not finish in 10 minutes).
10. **Deny list shows the best few, not only "thin pool" cases.** Deep pools (LYON's players have 6–11 comfort champions) produced an empty panel; candidates now need a 12% share and 5 games.
11. **Series state is React state mirrored to `?s=`.** Holding it only in the URL let fast typing draft from a stale board, because router updates are asynchronous. Every encoding the board writes is remembered so late router updates are never read back as outside changes. Covered by an e2e test repeated 5 times.
12. **No `?demo=1` flag.** The default matchup is already Cloud9 Kia vs LYON, and the Series Board can load any real series; a flag would add nothing.
13. **No LLM feature.** The optional grounded brief (P2) was skipped: the product is about countable evidence, and the API budget was capped at 1–2 dollars. The Anthropic key was never stored in the repo.
14. **Fonts:** Barlow Condensed (display, numerals), Barlow (body), JetBrains Mono (evidence counts only). The palette is the plan's Film Room palette; boldness is spent only on the chalk map.

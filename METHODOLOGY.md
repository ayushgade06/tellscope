# Methodology

Tellscope answers one coaching question: *if this opponent drafts this, what will they do?* This document explains where the games come from, how a habit becomes a tell, how predictions are made, and how well they held up on games they had not seen. The in-app Methodology page is generated from the same build artifacts.

## 1. Data

- **Source:** GRID hackathon event feeds (League of Legends), commit `af23558` of the starter repo, plus its `meta/` CSVs.
- **Coverage:** 745 series and 1,741 games in the feeds. **1,694 games** (728 series) are used: 44 games were in sessions GRID marked invalid and 3 never reached the end of the game.
- **Leagues and events:** LCK (Cup, Splits 2–3 2025), LEC (Winter/Spring/Summer 2025, Versus and Spring 2026), LTA North and South (Splits 1–3 2025, Cross-Conference), LCS (Splits 1–3 and Promotion 2026). Latest game: Oct 13, 2026.
- **Format:** the feeds carry no best-of field. It is inferred from the winner's game count (3–0 and 3–1 are Bo5; 2–0 and 2–1 are Bo3).
- **Fearless:** a series is Fearless when it is best-of-3 or more and no champion is picked twice. Every LCS and LCK series in the data qualifies; 1,522 games are Fearless.

## 2. From event feed to per-game facts (pipeline/)

1. **Replay** (`replay.py`): partial `seriesState` updates are merged by id (absence never means deletion). Feed restarts open a new session, games rolled back with `series-!started-game` are dropped, and `player-!purchased-item` undoes a purchase. Game time comes from `clock.currentSeconds`, advanced by wall time between updates (capped at 5 s, frozen while paused).
2. **Positions:** each player's position about every 2 s (median; p90 8 s), sparse before about 1:15. They are resampled to a 5 s grid by linear interpolation; a point is flagged as a gap when the surrounding samples are more than 10 s apart (33% of 0–6:00 points).
3. **Coordinates:** normalized to [0, 1] with the blue base bottom-left. For team-perspective features, red-side positions are mirrored across the anti-diagonal `(u, v) → (1 − v, 1 − u)`, so every team plays from the bottom-left and the top lane stays the top lane. This mirror matched real red/blue occupancy with correlation 0.930, against 0.884 for a point reflection.
4. **Roles** (`roles.py`): each player's occupancy from 1:30 to 8:00 is matched to the five roles by trying all 120 assignments, with bot/support split by gold at 8:00. A player's usual role overrides low-confidence assignments.
5. **Early-game features** (`features.py`, thresholds in `pipeline/config/features.json`):
   - **Jungle start:** the jungler's side (own top or bot jungle) from 1:30 to 2:10.
   - **First gank:** the first time from 2:30 to 7:00 that the jungler stays within 0.12 map widths of a lane for two consecutive samples (10 s), excluding bases. "None" means no gank before 7:00.
   - **Level 1:** positions from 1:00 to 1:25; three or more players in the enemy jungle is an invade, three or more at the river is river cover. This is the weakest feature because samples are sparse then.
   - **First scuttle, first objective, first drake, lane swap, first blood and first tower,** gold difference at 10 and 15, and jungler kill participation before 10:00.
   - Pit centres for drake and grubs/baron were calibrated as the median position of real objective kills.
6. **Jungler styles** (`archetypes.py`): junglers with 8 or more games get a five-dimension profile (first-gank time, invades, scuttle control, kill participation, grubs-first). Profiles are z-scored (clipped at ±1.5) and clustered with seeded k-means (k = 3, 50 restarts) into **Early Skirmisher**, **Objective Control** and **Farm & Scale**. A second clustering uses only games before 2026 so the backtest cannot see the future.
7. **Export:** per-game facts only (`core.json`, jungle trails per team, replays per game). Statistics are computed in the app.

## 3. Tells (web/src/engine/tells.ts)

A candidate habit counts **k** games where it happened out of **n** where it could have, and compares the rate with the league in the same time window:

- **Draft:** bans in the first rotation, picks among the first three, the role of the first pick, champions spent in Game 1 of Fearless series.
- **Fearless:** off-comfort picks in Games 3–5 (a pick outside the player's three most-played champions as of that game).
- **Early game:** the features above.

Each is scored with `z = (p − p_league) / sqrt(p_league (1 − p_league) / n)` and ranked by `|z| · log(1 + n)`, so a striking pattern in three games does not outrank a solid one in thirty. At most four tells per family and twelve in total are shown. Confidence: *strong* when n ≥ 10 and |z| ≥ 2.5, *moderate* when n ≥ 6 and |z| ≥ 1.5, otherwise a *hint*.

## 4. Predictions

### Next pick or ban (`predictPick.ts`)

For every available champion, a log-linear score adds:

- **Player affinity:** the share of the player's recent games on that champion (recency half-life 120 days), shrunk towards the league's role prior (κ = 3), taken over the roles still open;
- **Team phase habit:** how often the team took it in the same draft phase, shrunk towards the league (κ = 6);
- **Meta:** the champion's presence in league drafts;
- **Role fit:** whether the champion fits a role still open.

Bans swap affinity for **target**: how much of an opposing player's pool the champion is. Scores become probabilities with a softmax, and each prediction shows the term that drove it. Fearless burns and champions already used in the game are excluded by the rules engine.

### Plan Read: the early game given the draft (`planRead.ts`)

Four levels of evidence, each shrunk towards the one below by its sample size:

```
p_league  = smoothed league rate
p_team    = (n_team · rate_team + κ_T · p_league) / (n_team + κ_T)
p_style   = same, towards p_team, with the opponent's games on junglers of the locked jungler's style (κ_A)
p_jungler = same, towards p_style, with their games on the locked jungler (κ_C)
```

The UI shows the result, the weight each level carries, the source games one click away, and **"Same read with any jungler"** when the locked jungler moves no probability by more than 5 points.

### Deny candidates (`deny.ts`)

For each opposing player: comfort champions (three or more games in the window) still available, ranked by the pool runway left after a ban and by the champion's share of the player's games.

## 5. Backtest (`web/src/engine/backtest.ts`, `web/scripts/backtest.ts`)

- **Rolling origin:** every prediction for a game uses only games dated strictly before it (a unit test injects a future game and checks nothing changes), with a 365-day history. Jungler styles come from the pre-2026 clustering.
- **Targets:** the 444 games from Jan 1, 2026. The earlier 222 tune κ and the pick weights; **the later 222 (Apr 13 to Oct 13, 2026) are the holdout reported here.**
- **Tuning:** κ over {4, 8, 16, 32, 64, 128}³ by mean log loss; pick weights over a small grid by top-5 hit rate. Chosen: κ_T = 64, κ_A = 128, κ_C = 32. κ_T and κ_A sit at the edge of the grid: the data prefers strong pooling towards the league.
- **Intervals:** 95% percentile bootstrap, 1,000 resamples, seed 42.

### Results (holdout)

**Next pick or ban** (2,220 draft actions)

| Model | Top-1 | Top-5 | Top-5 95% CI |
|---|---|---|---|
| Tellscope | 10.0% | **39.0%** | 37.0–40.9% |
| Meta only | 6.8% | 24.6% | 22.8–26.5% |

**Early-game reads**

| Read | Model | n | Accuracy (95% CI) | Log loss |
|---|---|---|---|---|
| Jungle start | Tellscope (draft-conditioned) | 428 | 69.6% (65.4–74.1) | **0.599** |
| | Team habit only | 428 | 69.2% | 0.605 |
| | League | 428 | 69.2% | 0.620 |
| First gank | Tellscope | 444 | 38.5% (34.0–43.0) | **1.204** |
| | Team habit only | 444 | 38.7% | 1.209 |
| | League | 444 | 33.8% | 1.218 |
| First objective | Tellscope | 444 | 52.9% (48.2–57.2) | **0.916** |
| | Team habit only | 444 | 52.5% | 0.917 |
| | League | 444 | 52.7% | 0.922 |
| Level 1 | Tellscope | 444 | 70.0% (66.2–74.5) | **0.653** |
| | Team habit only | 444 | 70.0% | 0.655 |
| | League | 444 | 70.0% | 0.659 |

### What this shows

- Pick and ban prediction clearly beats the meta baseline: the top 5 contains the real pick or ban 39% of the time against 25%.
- Early-game reads are hard. The large tuned κ values mean a team's early-game habit in 30–60 games is a weaker signal than raw rates suggest. Knowing the locked jungler gives the best log loss on every read, but the margins are small and accuracy barely moves. For first gank, team habit clearly beats the league (+4.7 points); for first objective and level 1, nobody beats the league.
- So the product presents early-game reads as calibrated probabilities with their evidence, flags draft-invariant reads, and gives a readability score (`1 − H/log K`) that says which reads are worth trusting for a given team.

## 6. Limits

- Small samples: some teams have under 30 games in a window; their tells are marked as hints.
- Position sampling is irregular and sparse before 1:15; gaps are interpolated, flagged and drawn dashed in replays. Ghost paths start at 1:15.
- Vision, wards and summoner spells are not in the feed.
- Roles are inferred from positions, not given; 5 games had 11 participants and keep 30 role-less rows.
- Format is inferred from wins, so a forfeited or truncated series could be misread.
- The anti-diagonal mirror assumes the map is symmetric across it, which is approximately true.

## 7. Reproduce

```bash
cd pipeline && uv run tells all
cd ../web && npx tsx scripts/backtest.ts
```

Both are deterministic: seeded k-means, seeded bootstrap, fixed grids.

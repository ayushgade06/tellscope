# Known issues

Minor, none blocking.

- **Level-1 reads are weak.** Positions before 1:15 are sparse, so "invade / river cover / standard" often falls back to standard. The backtest shows no model beats the league here.
- **Medoid time labels can overlap** when the typical path loops (for example 1:30 and 4:00 near the same spot).
- **Champion portraits load from Data Dragon.** Offline, initials are shown instead.
- **First-gank "None"** means no gank detected before 7:00 with the 0.12-map-width rule; lane-hugging junglers are under-counted.
- **5 games have 11 participants** in the feed (substitutions); their extra player has no role.
- **Self-Scout confidence** can mark a rare pick (5/78 games) as strong because z is large; read it as "unusual", not "frequent".
- **Bundle size:** 623 KB JS (203 KB gzipped); no code splitting yet.
- **Lint warnings** (oxlint): fast-refresh export hints and two `set-state-in-effect` warnings in data-loading effects. No errors.

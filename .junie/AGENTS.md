# Junie guidelines

Follow the root [AGENTS.md](../AGENTS.md). In short:

1. Never commit or paste GRID data or anything derived from it. Tests use synthetic fixtures only.
2. Statistics belong in `web/src/engine/` (pure TypeScript with unit tests); the Python pipeline only extracts per-game facts.
3. Before proposing a change, run the relevant checks: `uv run pytest -m "not data"` and `uv run ruff check .` in `pipeline/`; `npx vitest run`, `npx tsc -p tsconfig.app.json --noEmit` and `npx playwright test` in `web/`.
4. Use Plan mode for anything that touches `types.ts`, `export.py`, `rules.ts` or `backtest.ts`.

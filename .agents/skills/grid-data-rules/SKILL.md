---
name: grid-data-rules
description: Rules for handling the GRID hackathon data in Tellscope. Use before reading, transforming, testing with, or committing anything that touches GRID event feeds or the artifacts derived from them.
---

# GRID data rules

The GRID starter data (`../stl-hackathon-2026-grid-starter`) is licensed for the Sky's The Limit 2026 hackathon only.

1. **Read it from the local clone only** (`STL_DATA_DIR`). Never download it again from elsewhere, never paste raw events into prompts, issues or docs.
2. **Never commit it or anything derived from it.** Blocked paths: `pipeline/.cache/`, `web/public/data/`, `*.zst`, `*.jsonl`, `*.ndjson`, `*.parquet`, `*.sqlite`, `*.duckdb`. Run `scripts/check-no-data.sh` before any commit; never use `--no-verify`.
3. **Tests use synthetic data.** Build inputs by hand (`pipeline/tests/`) or regenerate `web/tests/fixtures/data` with `npx tsx web/scripts/make-fixtures.ts`. Mark real-data tests `@pytest.mark.data`.
4. **Stream, don't load:** feeds are zstd JSONL; read them with `tells_pipeline.io.read_envelopes`.
5. **Names:** use in-game names only.
6. **Quote numbers from artifacts, not memory.** Any number in docs or UI copy must come from `manifest.json`, `backtest.json` or a query you ran.

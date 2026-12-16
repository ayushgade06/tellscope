#!/bin/sh
# Self-test for the pre-commit hook + tracked-file audit. Run from the repo root.
set -e
tracked=$(git ls-files | grep -Ei '\.(zst|jsonl|ndjson|parquet|sqlite|duckdb)$|public/data/|\.cache/|stl-hackathon-2026-grid-starter' || true)
[ -z "$tracked" ] || { echo "FAIL: data files tracked:"; echo "$tracked"; exit 1; }
history=$(git log --all --name-only --format= | grep -Ei '\.(zst|jsonl|ndjson|parquet|sqlite|duckdb)$|public/data/' || true)
[ -z "$history" ] || { echo "FAIL: data files in history:"; echo "$history"; exit 1; }
if [ "${1:-}" = "--hook" ]; then
  touch hooktest.zst && git add -f hooktest.zst
  if sh .githooks/pre-commit 2>/dev/null; then status=1; else status=0; fi
  git reset -q hooktest.zst && rm -f hooktest.zst
  [ $status -eq 0 ] || { echo "FAIL: hook did not block hooktest.zst"; exit 1; }
  echo "hook blocks .zst: OK"
fi
echo "no data tracked: OK"

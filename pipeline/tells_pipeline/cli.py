"""tells CLI: ingest | load | features | export | report | all | density"""

import argparse
import json
import os
import time
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path

from .io import cache_dir, data_dir, load_index


def cmd_ingest(args):
    root = data_dir()
    idx = load_index(root)
    out = cache_dir() / "extract"
    out.mkdir(parents=True, exist_ok=True)
    wanted = set(args.series.split(",")) if args.series else None
    jobs = []
    skipped = 0
    for sid, row in idx["series"].items():
        if wanted and sid not in wanted:
            continue
        src = root / row["file"]
        dest = out / f"{sid}.json"
        if dest.exists() and dest.stat().st_mtime >= src.stat().st_mtime and not args.force:
            skipped += 1
            continue
        games = idx["games"].get(sid, [])
        rosters = {g["game_id"]: idx["rosters"].get(g["game_id"], []) for g in games}
        jobs.append((row, games, rosters, str(src), str(dest)))
    t0 = time.time()
    results = []
    with ProcessPoolExecutor(max_workers=args.workers) as ex:
        for i, r in enumerate(ex.map(_extract, jobs, chunksize=2), 1):
            results.append(r)
            if i % 50 == 0:
                print(f"  {i}/{len(jobs)} series ({time.time() - t0:.0f}s)")
    failed = [r for r in results if not r["ok"]]
    report = {
        "processed": len(results),
        "skipped_unchanged": skipped,
        "failed": failed,
        "games": sum(r.get("games", 0) for r in results),
        "seconds": round(time.time() - t0, 1),
    }
    (cache_dir() / "ingest_report.json").write_text(json.dumps(report, indent=1))
    print(
        f"ingest: {report['processed']} series, {report['games']} games, {len(failed)} failed, "
        f"{skipped} unchanged, {report['seconds']}s"
    )
    for f in failed[:10]:
        print("  FAILED", f["series_id"], f["error"])


def _extract(job):
    from .extract import extract_one

    return extract_one(job)


def cmd_load(args):
    from .load import load_all

    load_all()


def cmd_features(args):
    from .features_run import run_features

    run_features(before=args.before)


def cmd_export(args):
    from .export import export_all

    export_all(Path(args.out))


def cmd_report(args):
    from .report import print_report

    print_report()


def cmd_density(args):
    from .report import density_png

    density_png(Path(args.out))


def cmd_all(args):
    cmd_ingest(args)
    cmd_load(args)
    cmd_features(args)
    cmd_export(args)


def main(argv=None):
    p = argparse.ArgumentParser(prog="tells", description=__doc__)
    sub = p.add_subparsers(dest="cmd", required=True)
    default_out = str(Path(__file__).resolve().parents[2] / "web" / "public" / "data")
    for name, fn in [
        ("ingest", cmd_ingest),
        ("load", cmd_load),
        ("features", cmd_features),
        ("export", cmd_export),
        ("report", cmd_report),
        ("all", cmd_all),
        ("density", cmd_density),
    ]:
        sp = sub.add_parser(name)
        sp.set_defaults(fn=fn)
        if name in ("ingest", "all"):
            sp.add_argument("--workers", type=int, default=max(1, (os.cpu_count() or 2) - 1))
            sp.add_argument("--series", help="comma-separated series ids")
            sp.add_argument("--force", action="store_true")
        if name in ("features", "all"):
            sp.add_argument("--before", help="compute archetypes only from games before this date (backtest)")
        if name in ("export", "all"):
            sp.add_argument("--out", default=default_out)
        if name == "density":
            sp.add_argument(
                "--out", default=str(Path(__file__).resolve().parents[1] / ".cache" / "density.png")
            )
    args = p.parse_args(argv)
    args.fn(args)


if __name__ == "__main__":
    main()

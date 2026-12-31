#!/usr/bin/env python3
"""Check a year-view publish before it reaches master.

Usage:
  check_year_view_publish.py data [--root DIR] [--today YYYY-MM-DD]
      Check the 24 year-view JSON files in DIR (default: this checkout).
  check_year_view_publish.py diff --base SHA --head SHA [--root DIR]
      Fail if the change from the merge base of BASE and HEAD to HEAD touches
      anything other than those 24 files.

The 24 files are <PARK>.json for the 12 parks in
theme-park-crowd-report/year-view-data/ and in the legacy root year-view-data/.
distributions.json is not one of them.
"""

import argparse
import json
import math
import stat
import subprocess
import sys
from datetime import date, datetime, timedelta
from pathlib import Path
from zoneinfo import ZoneInfo

PARKS = ("AK", "CA", "DL", "EP", "EU", "HS", "IA", "MK", "TDL", "TDS", "UF", "UH")
SITE_DIRS = ("theme-park-crowd-report/year-view-data", "year-view-data")
TARGETS = {f"{d}/{p}.json" for d in SITE_DIRS for p in PARKS}
DAYS = 381
TOP_KEYS = ["park_code", "park_name", "generated", "days", "headliner_peaks"]
WTI_MAX = 100.0
PEAK_MAX = 600


MAX_FILE_BYTES = 64 * 1024  # Real files are about 13.5 KB; leaves nearly 5x headroom.


def local_file_error(root, rel):
    root = Path(root)
    path = root / rel
    current = root
    for part in Path(rel).parts:
        current = current / part
        if current.is_symlink():
            return f"{rel}: symlink not allowed"
    try:
        info = path.lstat()
    except FileNotFoundError:
        return f"missing {rel}"
    if not stat.S_ISREG(info.st_mode):
        return f"{rel}: not a regular file"
    if info.st_mode & 0o111:
        return f"{rel}: executable file not allowed"
    if info.st_size > MAX_FILE_BYTES:
        return f"{rel}: {info.st_size} bytes exceeds limit of {MAX_FILE_BYTES}"
    return None

def git_file_errors(root, rev):
    out = subprocess.run(
        ["git", "-C", str(root), "ls-tree", "-r", "-l", "-z", rev, "--", *sorted(TARGETS)],
        capture_output=True, text=True, check=True,
    ).stdout
    found = {}
    for item in out.split("\0"):
        if item:
            meta, path = item.split("\t", 1)
            found[path] = meta.split()
    errors = []
    for path in sorted(TARGETS):
        if path not in found:
            errors.append(f"missing {path} in {rev}")
            continue
        mode, kind, _, size = found[path]
        if mode == "120000":
            errors.append(f"{path}: symlink not allowed")
        elif mode != "100644" or kind != "blob":
            errors.append(f"{path}: file mode {mode} not allowed; expected 100644")
        elif int(size) > MAX_FILE_BYTES:
            errors.append(f"{path}: {size} bytes exceeds limit of {MAX_FILE_BYTES}")
    return errors

def number(v):
    return isinstance(v, (int, float)) and not isinstance(v, bool) and math.isfinite(v)


def exporter_week(week, start, today):
    # The exporter keys weeks by Monday and keeps only weeks with at least
    # five days inside the 381-day forecast window. On Tuesday and Wednesday
    # this includes the current week, whose Monday is before today.
    if week != start.isoformat() or start.weekday() != 0:
        return False
    last = today + timedelta(days=DAYS - 1)
    first_day = max(start, today)
    last_day = min(start + timedelta(days=6), last)
    return (last_day - first_day).days + 1 >= 5


def check_park(park, data, today):
    where = park
    if not isinstance(data, dict) or list(data) != TOP_KEYS:
        return [f"{where}: schema changed"]
    errors = []
    if data["park_code"] != park or not isinstance(data["park_name"], str):
        errors.append(f"{where}: park_code/park_name mismatch")
    if data["generated"] != today.isoformat():
        errors.append(f"{where}: generated {data['generated']!r}, expected {today.isoformat()}")
    days = data["days"]
    if not isinstance(days, list) or len(days) != DAYS:
        return errors + [f"{where}: expected {DAYS} days"]
    for i, day in enumerate(days):
        if not isinstance(day, dict) or list(day) != ["date", "wti"]:
            errors.append(f"{where}: day {i} schema changed")
            continue
        want = (today + timedelta(days=i)).isoformat()
        if day["date"] != want:
            errors.append(f"{where}: day {i} is {day['date']!r}, expected {want}")
        if not number(day["wti"]) or not 0 <= day["wti"] <= WTI_MAX:
            errors.append(f"{where}: day {i} wti {day['wti']!r} out of range")
    peaks = data["headliner_peaks"]
    if not isinstance(peaks, dict) or not peaks:
        return errors + [f"{where}: headliner_peaks missing or empty"]
    if len(peaks) > 5:
        errors.append(f"{where}: expected at most 5 headliner weeks, got {len(peaks)}")
    for week, rides in peaks.items():
        try:
            start = date.fromisoformat(week)
        except (TypeError, ValueError):
            errors.append(f"{where}: headliner week {week!r} is not a date")
            continue
        if not exporter_week(week, start, today):
            errors.append(f"{where}: headliner week {week} outside the forecast window")
        if not isinstance(rides, list) or len(rides) != 3:
            errors.append(f"{where}: headliner week {week} does not list 3 rides")
            continue
        for ride in rides:
            if not isinstance(ride, dict) or list(ride) != ["ride", "code", "peak"]:
                errors.append(f"{where}: headliner ride schema changed in week {week}")
            elif not number(ride["peak"]) or not 0 <= ride["peak"] <= PEAK_MAX:
                errors.append(f"{where}: headliner peak {ride['peak']!r} out of range in week {week}")
    return errors


def check_data(root, today):
    errors = []
    for park in PARKS:
        copies = []
        for d in SITE_DIRS:
            path = root / d / f"{park}.json"
            error = local_file_error(root, f"{d}/{park}.json")
            if error:
                errors.append(error)
                continue
            copies.append(path.read_bytes())
        if len(copies) == 2 and copies[0] != copies[1]:
            errors.append(f"{park}: the two site copies differ")
        for raw in copies[:1]:
            try:
                data = json.loads(raw)
            except ValueError:
                errors.append(f"{park}: not valid JSON")
                continue
            errors += check_park(park, data, today)
    return errors


def check_diff(root, base, head):
    merge_base = subprocess.run(
        ["git", "-C", str(root), "merge-base", base, head], capture_output=True, text=True, check=True
    ).stdout.strip()
    out = subprocess.run(
        ["git", "-C", str(root), "diff", "--name-only", "--no-renames", merge_base, head],
        capture_output=True, text=True, check=True,
    ).stdout.split("\n")
    changed = [p for p in out if p]
    extra = sorted(set(changed) - TARGETS)
    errors = [f"changes outside the 24 year-view files: {', '.join(extra)}"] if extra else []
    errors += git_file_errors(root, head)
    raw = subprocess.run(
        ["git", "-C", str(root), "diff", "--raw", "--no-renames", "--no-abbrev", "-z", merge_base, head],
        capture_output=True, text=True, check=True,
    ).stdout.split("\0")
    for i in range(0, len(raw) - 1, 2):
        meta, path = raw[i].split(), raw[i + 1]
        if path in TARGETS and (meta[:2] != [":100644", "100644"] or meta[-1] != "M"):
            error = f"{path}: only modifications of regular 100644 files are allowed"
            if error not in errors:
                errors.append(error)
    if errors:
        return errors
    print(f"diff OK: {len(changed)} files changed, all within the 24 year-view files")
    return []


def main(argv=None):
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("mode", choices=["data", "diff"])
    ap.add_argument("--root", type=Path, default=Path(__file__).resolve().parents[1])
    ap.add_argument("--today", type=date.fromisoformat, default=None)
    ap.add_argument("--base")
    ap.add_argument("--head")
    args = ap.parse_args(argv)

    if args.mode == "data":
        today = args.today or datetime.now(ZoneInfo("America/New_York")).date()
        errors = check_data(args.root, today)
        if not errors:
            print(f"data OK: 12 parks in both copies, generated {today.isoformat()}")
    else:
        if not args.base or not args.head:
            ap.error("diff needs --base and --head")
        errors = check_diff(args.root, args.base, args.head)

    for e in errors:
        print(f"REFUSED: {e}", file=sys.stderr)
    return 2 if errors else 0


if __name__ == "__main__":
    sys.exit(main())

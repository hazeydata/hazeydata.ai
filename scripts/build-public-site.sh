#!/usr/bin/env bash
# Build the publishable site into an output dir (default: ./dist) from tracked files only.
# Usage: scripts/build-public-site.sh [OUT_DIR]
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT"

OUT="${1:-dist}"

if [ "$OUT" = "dist" ]; then
  rm -rf dist
elif [ -e "$OUT" ] && [ -n "$(ls -A "$OUT" 2>/dev/null)" ]; then
  echo "error: output dir '$OUT' exists and is not empty" >&2
  exit 1
fi
mkdir -p "$OUT"
OUT="$(cd "$OUT" && pwd)"

# Filter tracked paths in one pass, then copy with tar (fast on ~14k files).
list="$(mktemp)"
trap 'rm -f "$list"' EXIT
git ls-files -z | python3 -c '
import sys
skip_top = ("scripts/", "tests/", "migrations/", "functions/", "node_modules/", "scheduled/")
for f in sys.stdin.buffer.read().split(b"\0"):
    if not f:
        continue
    s = f.decode()
    parts = s.split("/")
    if any(p.startswith(".") for p in parts): continue          # dotfiles/dirs (.wrangler, .github)
    if s.startswith(skip_top): continue
    if "docs" in parts[:-1] or "node_modules" in parts[:-1]: continue  # any depth
    if s.endswith(".md") or (parts[-1].startswith("package") and parts[-1].endswith(".json")): continue  # package*.json
    sys.stdout.buffer.write(f + b"\0")
' > "$list"
tar --null -T "$list" -cf - | tar -xf - -C "$OUT"
count="$(tr -cd '\0' < "$list" | wc -c)"
# Only an explicit preview flag enables test checkout. Production contexts always disable it.
TPCR_IS_PREVIEW=0
if [ "${TPCR_PREVIEW:-0}" = "1" ]; then
  TPCR_IS_PREVIEW=1
fi
if [ "${CF_PAGES_BRANCH:-}" = "master" ] || { [ "${GITHUB_ACTIONS:-}" = "true" ] && [ "${GITHUB_REF:-}" = "refs/heads/master" ]; }; then
  TPCR_IS_PREVIEW=0
fi
python3 - "$OUT/theme-park-crowd-report/trip-planner" "$TPCR_IS_PREVIEW" <<'PY'
from pathlib import Path
import re, sys
d=Path(sys.argv[1])
preview=sys.argv[2] == "1"
config=d/"config.js"
page=d/"index.html"
if config.exists():
    s=config.read_text()
    s,n=re.subn(r"previewCheckout:\s*(?:true|false)", "previewCheckout: " + ("true" if preview else "false"), s)
    if n != 1:
        raise SystemExit("error: expected one previewCheckout setting")
    config.write_text(s)
if page.exists() and not preview:
    s=page.read_text()
    s,n=re.subn(r'[ \t]*<div id="test-checkout-wrap"[^>]*>.*?</div>\s*</div>\n', '', s, flags=re.S)
    if n != 1:
        raise SystemExit("error: expected one test checkout block")
    page.write_text(s)
if preview:
    print(f"Enabled TPCR preview checkout flag in {config}")
PY
echo "Built $count files into $OUT"

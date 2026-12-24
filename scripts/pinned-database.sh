#!/usr/bin/env bash
# scripts/pinned-database.sh — the migrations of the database release `images.pin` names as `database`, taken
# out of that released image and nothing else (viafrei-web#2: "depends only on other RELEASED images").
#
# The privacy notice's tests hold its words against the constraints the schema really carries (error
# telemetry, visitor counts, the backups), so they read the baseline the release exports. Since
# viafrei-web#53 no test, gate or job reads the retired app image: what the tests held the site to is
# recorded under packages/web/test/fixtures/ (app-reference/, app-facts.json).
#
#   bash scripts/pinned-database.sh install   export the release's migrations into .pinned/database/
#                                             (its own `export-migrations`), unless already taken from it
#   bash scripts/pinned-database.sh status    print the reference .pinned/database was taken from, or exit 1
#
# The release is built for linux/amd64 alone, so it is asked for by name: an ARM laptop runs it emulated.
# Idempotent: a tree already taken from the pinned reference is kept.
# exit: 0 ok · 1 not installed / installed from another reference · 2 could not run · 64 usage
set -uo pipefail
HERE="$(cd "$(dirname "$0")" && pwd -P)"
ROOT="$(cd "$HERE/.." && pwd -P)"
OUT="$ROOT/.pinned/database"

refuse() { echo "✗ pinned-database: $1" >&2; exit 2; }
CMD="${1:-}"; [ $# -eq 1 ] || { echo "usage: pinned-database.sh install | status" >&2; exit 64; }

REF="$(bash "$HERE/pins.sh" ref database)" || exit 2

case "$CMD" in
  status)
    if [ -f "$OUT/.ref" ] && [ "$(cat "$OUT/.ref")" = "$REF" ]; then echo "✓ .pinned/database is $REF"; exit 0; fi
    echo "✗ .pinned/database is not taken from $REF (run: bash scripts/pinned-database.sh install)" >&2; exit 1 ;;
  install) ;;
  *) echo "usage: pinned-database.sh install | status" >&2; exit 64 ;;
esac

if [ -f "$OUT/.ref" ] && [ "$(cat "$OUT/.ref")" = "$REF" ]; then
  echo "  .pinned/database already holds $REF"
  exit 0
fi
command -v docker > /dev/null || refuse "no docker on PATH"
rm -rf "$OUT"; mkdir -p "$OUT"
docker run --rm --platform linux/amd64 --network none "$REF" export-migrations | tar -x -C "$OUT" || refuse "could not export the migrations of $REF"
[ -n "$(find "$OUT/db/baseline" -name '*_baseline.sql' 2> /dev/null)" ] || refuse "$REF exported no baseline"
printf '%s' "$REF" > "$OUT/.ref"
echo "✓ pinned-database: .pinned/database holds the migrations of $REF"

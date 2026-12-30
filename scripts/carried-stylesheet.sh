#!/usr/bin/env bash
# scripts/carried-stylesheet.sh — an image holds the stylesheets of the releases before it (viafrei-web#358).
#
#   bash scripts/carried-stylesheet.sh <image ref> <previous image ref>...
#
# Every stylesheet each previous image served as its own must be in the image, byte for byte. release.yml asks it of the
# published digest before any tag names it: a page of the version before, still open or stored, keeps its design.
# exit: 0 ok · 1 one is missing or differs · 2 could not run · 64 usage
set -uo pipefail
DOCKER="${CARRY_DOCKER:-docker}"
ASSETS=/app/packages/web/dist/client/_a
refuse() { echo "::error::carried-stylesheet: $1" >&2; exit 2; }
[[ $# -ge 2 ]] || { echo "usage: carried-stylesheet.sh <image ref> <previous image ref>..." >&2; exit 64; }
T="$(mktemp -d)" || refuse "no temporary directory"
trap 'rm -rf "$T"' EXIT
take() { # <ref> <dir>
  local cid rc
  cid="$("$DOCKER" create --platform linux/amd64 "$1")" || refuse "cannot create a container of $1"
  "$DOCKER" cp "$cid:/app/packages/web/dist" "$2" > /dev/null; rc=$?
  "$DOCKER" rm "$cid" > /dev/null
  [[ "$rc" = 0 && -d "$2/client/_a" ]] || refuse "$1 has no $ASSETS"
}
IMAGE="$1"; shift
take "$IMAGE" "$T/new"
bad=0; i=0
for ref in "$@"; do
  i=$((i + 1)); n=0
  take "$ref" "$T/old$i"
  # its own: what it carried itself may have come to the end of its days
  carried="$(jq -r '.carried | keys[]' "$T/old$i/carried-assets.json")" || refuse "$ref has no list of what it carried"
  while IFS= read -r css; do
    name="${css#"$T/old$i/client/_a/"}"
    if grep -qxF "$name" <<< "$carried"; then continue; fi
    n=$((n + 1))
    cmp -s "$css" "$T/new/client/_a/$name" || { echo "::error::$IMAGE does not hold _a/$name of $ref" >&2; bad=1; }
  done < <(find "$T/old$i/client/_a" -name '*.css')
  [[ "$n" -gt 0 ]] || refuse "$ref has no stylesheet of its own"
  echo "$n stylesheet(s) of $ref"
done
[[ "$bad" = 0 ]]

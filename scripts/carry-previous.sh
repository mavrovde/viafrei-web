#!/usr/bin/env bash
# scripts/carry-previous.sh — the earlier releases' site files a release build carries (viafrei-web#36, #358).
#
#   GH_REPO=<owner>/<name> bash scripts/carry-previous.sh <image> <X.Y.Z> <out dir>
#
# <X.Y.Z> is the version being released. Nobody names the images by hand: the published releases of this repository
# below that version are asked for, newest first (a release is published only after its image was verified and tagged).
# The newest one is always carried. Its image lists what it carried itself (carried-assets.json), so it brings the
# files of the releases before it for as long as they are kept. Where that list does not name the release before it,
# the chain has a gap, and that release is carried too, up to MAX images in all.
#
# Each image is taken by the digest its version tag names in the registry, and only if release.yml of this repository
# signed it on that version's tag. Its /app/packages/web/dist is copied, without running it, into
# <out dir>/app/packages/web/dist/<64-hex digest>/: a local directory given as a named build context IS the stage's file
# system, so the Dockerfile's `COPY --from=web-assets-previous /app/packages/web/dist` reads it there.
#
# Prints the WEB_ASSETS_PREVIOUS value: the references, one per line, the previous release first. No earlier release, or
# one that cannot be read, is a refusal, never "nothing to carry": a page of the version before asks for its own files.
# exit: 0 ok · 2 refused · 64 usage
set -uo pipefail
DOCKER="${CARRY_DOCKER:-docker}"; COSIGN="${CARRY_COSIGN:-cosign}"; GH="${CARRY_GH:-gh}"
ISSUER="https://token.actions.githubusercontent.com"
MAX=3
VERSION_RE='^[0-9]+\.[0-9]+\.[0-9]+$'
refuse() { echo "✗ carry-previous: $1" >&2; exit 2; }
[[ $# -eq 3 && "$2" =~ $VERSION_RE && -n "${GH_REPO:-}" ]] || { echo "usage: GH_REPO=<owner>/<name> carry-previous.sh <image> <X.Y.Z> <out dir>" >&2; exit 64; }
IMAGE="$1"; VERSION="$2"; OUT="$3"
mkdir -p "$OUT" || refuse "cannot create $OUT"
[[ -z "$(find "$OUT" -mindepth 1 -maxdepth 1 2> /dev/null)" ]] || refuse "$OUT is not empty"
DIST="$OUT/app/packages/web/dist"
mkdir -p "$DIST" || refuse "cannot create $DIST"

published="$("$GH" api --paginate "repos/$GH_REPO/releases?per_page=100" --jq '.[] | select((.draft or .prerelease) | not) | .tag_name')" || refuse "the releases of $GH_REPO cannot be read"
# the versions below this one, newest first
versions="$(printf '%s\n' "$published" | sed -nE 's/^v([0-9]+\.[0-9]+\.[0-9]+)$/\1/p' | awk -v v="$VERSION" '
  function n(x,  p) { split(x, p, "."); return p[1] * 1000000000000 + p[2] * 1000000 + p[3] }
  n($0) < n(v) { printf "%.0f %s\n", n($0), $0 }' | sort -rn | awk -v max="$MAX" 'NR <= max { print $2 }')"
[[ -n "$versions" ]] || refuse "$GH_REPO has no published release before $VERSION"

refs=(); carried=""
for v in $versions; do
  digest="$("$DOCKER" buildx imagetools inspect "$IMAGE:$v" --format '{{json .Manifest}}' | jq -r .digest)" || refuse "the registry did not answer for $IMAGE:$v"
  [[ "$digest" =~ ^sha256:[0-9a-f]{64}$ ]] || refuse "$IMAGE:$v has no digest in the registry"
  # the release after this one carried it already
  if grep -qxF "$digest" <<< "$carried"; then break; fi
  ref="$IMAGE@$digest"; hex="${digest#sha256:}"
  "$COSIGN" verify "$ref" --certificate-identity "https://github.com/$GH_REPO/.github/workflows/release.yml@refs/tags/v$v" --certificate-oidc-issuer "$ISSUER" > /dev/null || refuse "$IMAGE:$v ($digest) is not signed by this repository's release of v$v"
  "$DOCKER" pull --quiet --platform linux/amd64 "$ref" > /dev/null || refuse "$ref does not pull"
  cid="$("$DOCKER" create --platform linux/amd64 "$ref")" || refuse "cannot create a container of $ref"
  "$DOCKER" cp "$cid:/app/packages/web/dist" "$DIST/$hex" > /dev/null; rc=$?
  "$DOCKER" rm "$cid" > /dev/null || refuse "cannot remove the container of $ref"
  [[ "$rc" = 0 ]] || refuse "$ref has no /app/packages/web/dist"
  css="$(find "$DIST/$hex/client/_a" -name '*.css' 2> /dev/null)"
  [[ -n "$css" ]] || refuse "$ref has no stylesheet under packages/web/dist/client/_a"
  list="$DIST/$hex/carried-assets.json"
  [[ -r "$list" ]] || refuse "$ref has no carried-assets.json"
  carried="$(jq -r '.previous | arrays | .[] | sub("^[^@]*@"; "")' "$list")" || refuse "the carried-assets.json of $ref cannot be read"
  refs+=("$ref")
  echo "carry-previous: v$v ($digest)" >&2
done
printf '%s\n' "${refs[@]}"

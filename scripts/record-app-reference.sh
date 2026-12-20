#!/usr/bin/env bash
# scripts/record-app-reference.sh <app image ref> — regenerate the recorded answers of the retired app
# (viafrei-web#53): packages/web/test/fixtures/app-reference/*.json.gz (what each test's calls to the app
# answered, test/app-reference.ts) and the source facts of packages/web/test/fixtures/app-facts.json
# (scripts/record-app-facts.ts). The ONLY place that reads the app: no test, gate or CI job does.
#
# The ref is <image>:<X.Y.Z>@sha256:<digest>, and X.Y.Z must be the release APP_REFERENCE_RELEASE names
# (packages/web/test/app-reference.ts): a recording of another release changes the goldens' meaning, so
# bump that constant in the same change and say why. Reading the image needs a registry login.
#
#   1. extracts /app/packages/{design,digest,ingest} and /app/node_modules of the image into .pinned/app/,
#      points each package's exports at its dist, and links node_modules/@viafrei/{digest,ingest} to them
#   2. records the source facts, then runs every unit test that reaches a recording with VF_APP_RECORD=1,
#      one file at a time (a helper several files import merges their answers in order)
#   3. removes the links again, so the next test run replays and cannot import the app by accident
#
# The browser files' recordings (packages/web/e2e) are taken the same way inside the Playwright container
# (VF_APP_RECORD=1 with .pinned/app linked); this script prints the files that need it.
# exit: 0 recorded · 1 a recording run failed · 2 could not run · 64 usage
set -uo pipefail
HERE="$(cd "$(dirname "$0")" && pwd -P)"
ROOT="$(cd "$HERE/.." && pwd -P)"
OUT="$ROOT/.pinned/app"
REF_RE='^[a-z0-9.-]+(:[0-9]+)?/[a-z0-9._/-]+:([0-9]+\.[0-9]+\.[0-9]+)@(sha256:[0-9a-f]{64})$'

refuse() { echo "✗ record-app-reference: $1" >&2; exit 2; }
[ $# -eq 1 ] || { echo "usage: record-app-reference.sh <image>:<X.Y.Z>@sha256:<digest>" >&2; exit 64; }
REF="$1"
[[ "$REF" =~ $REF_RE ]] || { echo "usage: record-app-reference.sh <image>:<X.Y.Z>@sha256:<digest>" >&2; exit 64; }
VERSION="${BASH_REMATCH[2]}"
WANT="$(sed -n 's/^export const APP_REFERENCE_RELEASE = "viafrei-app \([0-9.]*\)";$/\1/p' "$ROOT/packages/web/test/app-reference.ts")"
[ "$VERSION" = "$WANT" ] || refuse "the image is $VERSION, APP_REFERENCE_RELEASE names ${WANT:-nothing}: bump the constant with the recording"
command -v docker > /dev/null || refuse "no docker on PATH"
command -v node > /dev/null || refuse "no node on PATH"
cd "$ROOT" || exit 2

if [ -f "$OUT/.ref" ] && [ "$(cat "$OUT/.ref")" = "$REF" ]; then
  echo "  .pinned/app already holds $REF"
else
  rm -rf "$OUT"; mkdir -p "$OUT"
  docker image inspect "$REF" > /dev/null 2>&1 || docker pull -q --platform linux/amd64 "$REF" > /dev/null || refuse "could not pull $REF"
  cid="$(docker create --platform linux/amd64 "$REF" true)" || refuse "could not create a container from $REF"
  trap 'docker rm -f "$cid" > /dev/null 2>&1' EXIT
  for p in packages node_modules package.json; do docker cp "$cid:/app/$p" "$OUT/$p" > /dev/null || refuse "could not copy /app/$p out of $REF"; done
  # the site is this repository's own; the image's copy of it must not be importable by accident
  rm -rf "$OUT/packages/web" "$OUT/node_modules/@viafrei/web"
  for p in design digest ingest; do [ -f "$OUT/packages/$p/package.json" ] || refuse "$REF carries no packages/$p"; done
  # the image strips its sourcemaps but not the comments naming them; a run would report every missing map
  find "$OUT/packages" -name '*.js' -exec perl -i -ne 'print unless m{^//# sourceMappingURL=}' {} + || refuse "could not strip the sourcemap comments"
  # exports: the viafrei-dist target of every entry becomes the entry (the image's own condition)
  node -e '
    const fs = require("node:fs");
    for (const p of process.argv.slice(1)) {
      const j = JSON.parse(fs.readFileSync(p, "utf8"));
      let n = 0;
      for (const [k, v] of Object.entries(j.exports ?? {})) {
        if (v && typeof v === "object" && typeof v["viafrei-dist"] === "string") { j.exports[k] = v["viafrei-dist"]; n++; }
      }
      if (n === 0) { console.error("no viafrei-dist export in " + p); process.exit(2); }
      fs.writeFileSync(p, JSON.stringify(j, null, 2) + "\n");
    }' "$OUT"/packages/{design,digest,ingest}/package.json || refuse "could not rewrite the exports"
  printf '%s' "$REF" > "$OUT/.ref"
fi

unlink_app() { rm -f "$ROOT/node_modules/@viafrei/digest" "$ROOT/node_modules/@viafrei/ingest"; }
trap 'unlink_app' EXIT
mkdir -p "$ROOT/node_modules/@viafrei"
for p in digest ingest; do ln -sfn "../../.pinned/app/packages/$p" "$ROOT/node_modules/@viafrei/$p" || refuse "could not link @viafrei/$p"; done

./node_modules/.bin/tsx packages/web/scripts/record-app-facts.ts "$OUT" "$VERSION" || exit 1

# every unit test file that reaches a recording: it imports test/app-reference.ts, or a helper or script that does
helpers="$(git grep -l 'app-reference.js' -- packages/web/test packages/web/scripts packages/web/e2e | grep -vE '\.(test|e2e)\.ts$' | xargs -n1 basename | sed 's/\.ts$//' | paste -sd'|' -)"
files="$(git grep -lE "app-reference\.js|(${helpers})\.js" -- 'packages/web/test/*.test.ts' ':!packages/web/test/app-reference-public.test.ts' | sort -u)"
[ -n "$files" ] || refuse "no test file reaches a recording"
# the unit side's recordings are taken afresh; the browser files' (e2e__*) are the container's
rm -f packages/web/test/fixtures/app-reference/test__*.json.gz packages/web/test/fixtures/app-reference/scripts__*.json.gz
# shellcheck disable=SC2086 # one path per word
VF_APP_RECORD=1 ./node_modules/.bin/vitest run --no-file-parallelism $files || { echo "✗ record-app-reference: a recording run failed; nothing is to be committed" >&2; exit 1; }
# the recordings are committed to a public repository: no statement of the app may be in them (#53)
./node_modules/.bin/vitest run packages/web/test/app-reference-public.test.ts || { echo "✗ record-app-reference: a recording holds SQL; nothing is to be committed" >&2; exit 1; }
echo "✓ record-app-reference: recorded $(echo "$files" | wc -l | tr -d ' ') unit test files from $REF"
echo "  the browser files to record in the Playwright container (VF_APP_RECORD=1, .pinned/app linked):"
git grep -lE "app-reference\.js|(${helpers})\.js" -- 'packages/web/e2e/*.e2e.ts' | sed 's/^/    /'

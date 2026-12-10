#!/usr/bin/env bash
# Records test/fixtures/todays-home-outline.json: the outline of today's home page in every live language — every
# heading (h1 to h4) in page order with its id and its text (figures as #), and the panels of "Deutschland jetzt" in
# page order — as the main app's last digest-rendered home rendered it: this repository's home layout of that time,
# its live fragments from the pinned main app's own renderer (images.pin `digest`, run by e2e/real-digest.ts over its
# fixture, no database and no network). A record of the page the API path replaced, kept as the parity reference. Never typed by hand; the API path's home is held to it
# (test/home-parity.test.ts).
#
#   bash packages/web/scripts/record-todays-home-outline.sh
#
# Exit 2 when the pinned digest is not installed from the pinned reference (scripts/pinned-app.sh status) or when the
# site's sources differ from the commit (the outline must name the commit it was recorded from). A temporary test is
# written beside the parity test, run once and removed.
set -euo pipefail

HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
ROOT="$(cd "$HERE/../.." && pwd)"
OUT="$HERE/test/fixtures/todays-home-outline.json"
TMP="$HERE/test/zz-home-outline-export.test.ts"

if ! bash "$ROOT/scripts/pinned-app.sh" status >/dev/null 2>&1; then
  echo "the pinned digest is not installed from images.pin (run: bash scripts/pinned-app.sh install)" >&2
  exit 2
fi
if [[ -n "$(git -C "$ROOT" status --porcelain -- packages/web/src packages/design/src)" ]]; then
  echo "the site's sources differ from the commit; record only from a commit" >&2
  exit 2
fi
SHA="$(git -C "$ROOT" rev-parse HEAD)"
PIN="$(bash "$ROOT/scripts/pins.sh" ref digest)"
PIN="${PIN##*:}"
VER="$(bash "$ROOT/scripts/pins.sh" ref digest | sed -E 's/^.*:([0-9]+\.[0-9]+\.[0-9]+)@sha256:.*$/\1/')"
trap 'rm -f "$TMP"' EXIT

cat >"$TMP" <<EOF
import { writeFileSync } from "node:fs";
import { afterAll, beforeAll, describe, it } from "vitest";
import { LIVE_LANGS } from "../src/site/pages.js";
import { homeOutline, type HomeOutline } from "./home-outline.js";
import { HOME, startPages, type Pages } from "./pages-992.js";

let pages: Pages;
beforeAll(async () => {
  // today's page: the digest path, whatever the shell running this holds
  for (const k of ["WEB_API_SOURCES", "WEB_HOME_SOURCE", "VIAFREI_API_URL", "VIAFREI_API_KEY"]) delete process.env[k];
  pages = await startPages();
}, 120_000);
afterAll(async () => pages.close());

describe("outline export", () => {
  it("writes today's home outline", async () => {
    const outline: Record<string, HomeOutline> = {};
    for (const lang of LIVE_LANGS) outline[lang] = homeOutline(await pages.render(HOME, lang));
    const about = "The outline of today's home page (every h1 to h4 in page order, its id and its text with figures as #, and the panels of Deutschland jetzt in page order), in every live language: this repository's home layout at commit $SHA on the digest path, its live fragments from the pinned digest's own renderer (images.pin digest, version $VER, sha256:$PIN) over the fixture of e2e/real-digest.ts. Written by packages/web/scripts/record-todays-home-outline.sh, never by hand; the API path's home is held to it (home-parity.test.ts).";
    writeFileSync(process.env["VF_OUTLINE_OUT"] ?? "", JSON.stringify({ _about: about, outline }, null, 2) + "\n");
  }, 300_000);
});
EOF

LOG="$(mktemp)"
if ! (cd "$ROOT" && VF_OUTLINE_OUT="$OUT" node_modules/.bin/vitest run packages/web/test/zz-home-outline-export.test.ts >"$LOG" 2>&1); then
  cat "$LOG" >&2
  rm -f "$LOG"
  exit 2
fi
rm -f "$LOG"
node -e 'const o=JSON.parse(require("fs").readFileSync(process.argv[1],"utf8")); const n=Object.keys(o.outline).length; if (n<2) { console.error("no outline written"); process.exit(2); } console.log(`wrote ${n} languages at ${process.argv[2]}`)' "$OUT" "$SHA"

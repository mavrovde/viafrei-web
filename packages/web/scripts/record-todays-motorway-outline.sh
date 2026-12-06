#!/usr/bin/env bash
# Records test/fixtures/todays-motorway-outline.json: the h2 outline of today's motorway page, rendered by the main
# app's own road page renderer over the A7 test page of its motorway SEO test (30 synthetic junctions, a closure, two
# jams, a planned closure), in every live language. Never typed by hand; the API path's page is held to it
# (test/motorway-parity.test.ts).
#
#   bash packages/web/scripts/record-todays-motorway-outline.sh <checkout of the main app>
#
# The checkout must have its dependencies installed (its own vitest is run from its node_modules/.bin, never fetched). A temporary test is written beside the renderer
# (packages/digest/src/presentation/zz-outline-export.test.ts), run once and removed; the fixture's `_about` names the
# main app's commit it was recorded from. Exit 2 when the checkout is not the main app or is not clean.
set -euo pipefail

MAIN="${1:-}"
HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
OUT="$HERE/test/fixtures/todays-motorway-outline.json"
PRES="$MAIN/packages/digest/src/presentation"
SRC="$PRES/motorway-seo.test.ts"

if [[ -z "$MAIN" || ! -f "$SRC" || ! -f "$PRES/motorway-tiles.ts" ]]; then
  echo "usage: $0 <checkout of the main app> (needs packages/digest/src/presentation/motorway-seo.test.ts)" >&2
  exit 2
fi
if ! git -C "$MAIN" rev-parse --is-inside-work-tree >/dev/null 2>&1; then
  echo "$MAIN is not a git checkout; record only from a commit" >&2
  exit 2
fi
if [[ -n "$(git -C "$MAIN" status --porcelain)" ]]; then
  echo "the main app's checkout is not clean; record only from a commit" >&2
  exit 2
fi
SHA="$(git -C "$MAIN" rev-parse HEAD)"
TMP="$PRES/zz-outline-export.test.ts"
trap 'rm -f "$TMP"' EXIT

{
  cat <<'EOF'
import { writeFileSync } from "node:fs";
import { MOTORWAY_REGISTER, ROAD_STATUS_AUTOBAHN, type Queryable, type RoadStatusAutobahnRow } from "@viafrei/ingest";
import "./l10n/pins.test.support.js";
import { describe, it } from "vitest";
import type { MotorwayPage } from "../analysis/motorway.js";
import { readMotorwayPageCounted } from "../queries/motorway-read.js";
import { MOTORWAY_POINTS_SQL, MOTORWAY_SUMMARY_PAGE_SQL, MOTORWAY_SUMMARY_SQL, type MotorwayPointRow } from "../queries/motorway.sql.js";
import type { TileLang } from "./i18n.js";
import { EXTRA_LANGS } from "./i18n-tiles.js";
import { renderMotorwayPage } from "./motorway-tiles.js";
void MOTORWAY_REGISTER;
EOF
  # the SEO test's own clock, languages and text helpers, and its A7 test page, verbatim
  grep -E '^const (NOW|LANGS|ago|strip|decode)\b' "$SRC"
  sed -n '/^const N = 30;/,/^const page = /p' "$SRC"
  cat <<EOF
describe("outline export", () => {
  it("writes today's h2 outline", async () => {
    const p = await page();
    const outline: Record<string, unknown> = {};
    for (const lang of LANGS) {
      const html = renderMotorwayPage(lang, p);
      outline[lang] = [...html.matchAll(/<h2\\b[^>]*\\bid="([^"]*)"[^>]*>([\\s\\S]*?)<\\/h2>/g)].map((m) => ({ id: m[1], text: strip(decode(m[2] ?? "")) }));
    }
    const about = "The h2 outline of today's motorway page (the main app's road page renderer, packages/digest/src/presentation/motorway-tiles.ts), recorded from the main app at commit $SHA over the A7 test page of its packages/digest/src/presentation/motorway-seo.test.ts (a fresh read with a closure, two jams, a planned closure and 30 junctions), in every live language: each h2 in page order, its id and its text. Written by packages/web/scripts/record-todays-motorway-outline.sh <checkout of the main app>, never by hand; the API path's page is held to it (motorway-parity.test.ts).";
    writeFileSync(process.env.VF_OUTLINE_OUT ?? "", JSON.stringify({ _about: about, road: "A7", outline }, null, 2) + "\\n");
  });
});
EOF
} > "$TMP"

VITEST="$MAIN/node_modules/.bin/vitest"
if [[ ! -x "$VITEST" ]]; then
  echo "$VITEST is missing; install the main app's dependencies first" >&2
  exit 2
fi
LOG="$(mktemp)"
if ! (cd "$MAIN" && VF_OUTLINE_OUT="$OUT" "$VITEST" run packages/digest/src/presentation/zz-outline-export.test.ts >"$LOG" 2>&1); then
  cat "$LOG" >&2
  rm -f "$LOG"
  exit 2
fi
rm -f "$LOG"
node -e 'const o=JSON.parse(require("fs").readFileSync(process.argv[1],"utf8")); const n=Object.keys(o.outline).length; if (n<2) { console.error("no outline written"); process.exit(2); } console.log(`wrote ${n} languages from ${process.argv[2]}`)' "$OUT" "$SHA"

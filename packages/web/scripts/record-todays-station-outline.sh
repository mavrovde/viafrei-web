#!/usr/bin/env bash
# Records test/fixtures/todays-station-outline.json: the outline of today's station page, rendered by the main app's own
# station renderers over the Köln Hbf test page of its station tests, in every live language. The static page (the
# register's record, the platforms, the places within 300 m, the neighbours and junctions of its page test) and the
# live part (the busy minute of its live test: a late train, a cancelled one, a lift out of service, the stops around
# it, the parking and charging at its point) are put together as the site puts them (`features/station/live-part.ts`: the live
# part after the page's head, the static platforms card left out for the live one). Never typed by hand; the API
# path's page is held to it (test/station-parity.test.ts).
#
#   bash packages/web/scripts/record-todays-station-outline.sh <checkout of the main app>
#
# The checkout must have its dependencies installed. A temporary test is written beside the renderers
# (packages/digest/src/presentation/zz-station-outline-export.test.ts), run once and removed; the fixture's `_about`
# names the main app's commit it was recorded from. Exit 2 when the checkout is not the main app or is not clean.
set -euo pipefail

MAIN="${1:-}"
HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
OUT="$HERE/test/fixtures/todays-station-outline.json"
PRES="$MAIN/packages/digest/src/presentation"
PAGE_SRC="$PRES/station-page-html.test.ts"
LIVE_SRC="$PRES/station-live-html.test.ts"

if [[ -z "$MAIN" || ! -f "$PAGE_SRC" || ! -f "$LIVE_SRC" || ! -f "$PRES/station-live-html.ts" ]]; then
  echo "usage: $0 <checkout of the main app> (needs packages/digest/src/presentation/station-page-html.test.ts and station-live-html.test.ts)" >&2
  exit 2
fi
if [[ -n "$(git -C "$MAIN" status --porcelain)" ]]; then
  echo "the main app's checkout is not clean; record only from a commit" >&2
  exit 2
fi
SHA="$(git -C "$MAIN" rev-parse HEAD)"
TMP="$PRES/zz-station-outline-export.test.ts"
trap 'rm -f "$TMP"' EXIT

{
  cat <<'EOF'
import { writeFileSync } from "node:fs";
import { describe, it } from "vitest";
import type { PlatformAccessRow } from "@viafrei/ingest";
import { SITE_LANGS } from "./l10n-core.js";
import { stationPageOf, type StationPage, type StationPageReads } from "../analysis/station-page.js";
import type { StationAroundRow, StationRecordRow } from "../queries/station-page.sql.js";
import { renderStationPage } from "./station-page-html.js";
import { ok } from "../queries/read-result.js";
import { stationLiveOf, type StationLive } from "../analysis/station-live.js";
import type { BoardFilter } from "../analysis/station-board.js";
import { NOW, boardReads, fasta, liftChecks, liveReads, nearbyReads, sched } from "../analysis/station-live.test.support.js";
import type { Attribution } from "../analysis/digest.js";
import type { StationAround } from "../analysis/station-around.js";
import { registerLine } from "../cards/shared/judge.js";
import { renderStationLive, type StationLiveView } from "./station-live-html.js";
import type { TileLang } from "./i18n.js";
void NOW;
EOF
  # the page test's Köln Hbf record and reads, and the live test's busy minute, verbatim
  sed -n '/^const H24 = /,/^const page = /p' "$PAGE_SRC"
  sed -n '/^const NO_FILTER: BoardFilter = /,/^const view = /p' "$LIVE_SRC"
  sed -n '/^function busy(): StationLive/,/^const cardOf = /p' "$LIVE_SRC" | sed '$d'
  cat <<EOF
// the site's composition (features/station/live-part.ts withStationLive): the live part after the page's head, the static platforms card out
const STATIC_PLATFORMS = /<section class="pcard stpage__card" id="station-platforms"[^>]*>[\\s\\S]*?<\\/section>/;
function compose(pageHtml: string, live: string): string {
  const at = pageHtml.indexOf("</header>");
  const end = at + "</header>".length;
  return pageHtml.slice(0, end) + live + pageHtml.slice(end).replace(STATIC_PLATFORMS, "");
}
const strip = (s: string): string => s.replaceAll(/<[^>]*>/g, "").replaceAll(/\\s+/g, " ").trim();
const decode = (s: string): string => s.replaceAll("&quot;", '"').replaceAll("&#39;", "'").replaceAll("&lt;", "<").replaceAll("&gt;", ">").replaceAll("&amp;", "&");
describe("station outline export", () => {
  it("writes today's outline", () => {
    const p: StationPage = page();
    const outline: Record<string, unknown> = {};
    for (const lang of SITE_LANGS as readonly TileLang[]) {
      const html = compose(renderStationPage(lang, p), renderStationLive(lang, busy(), p, view()));
      // each h2 in page order, with the h3s that stand under it before the next h2
      const heads = [...html.matchAll(/<h([23])\\b([^>]*)>([\\s\\S]*?)<\\/h\\1>/g)];
      const out: { id: string; text: string; h3: string[] }[] = [];
      for (const m of heads) {
        const t = strip(decode(m[3] ?? ""));
        if (m[1] === "2") out.push({ id: /\\bid="([^"]*)"/.exec(m[2] ?? "")?.[1] ?? "", text: t, h3: [] });
        else out.at(-1)?.h3.push(t);
      }
      outline[lang] = out;
    }
    const about = "The outline of today's station page (the main app's station renderers, packages/digest/src/presentation/station-page-html.ts and station-live-html.ts, put together as the site's features/station/live-part.ts puts them), recorded from the main app at commit $SHA over the Köln Hbf test page of its station-page-html.test.ts and the busy minute of its station-live-html.test.ts, in every live language: each h2 in page order, its id, its text and the h3s under it. Written by packages/web/scripts/record-todays-station-outline.sh <checkout of the main app>, never by hand; the API path's page is held to it (station-parity.test.ts).";
    writeFileSync(process.env.VF_OUTLINE_OUT ?? "", JSON.stringify({ _about: about, station: "koeln-hbf", outline }, null, 2) + "\\n");
  });
});
EOF
} > "$TMP"

LOG="$(mktemp)"
if ! (cd "$MAIN" && VF_OUTLINE_OUT="$OUT" node_modules/.bin/vitest run packages/digest/src/presentation/zz-station-outline-export.test.ts >"$LOG" 2>&1); then
  cat "$LOG" >&2
  rm -f "$LOG"
  exit 2
fi
rm -f "$LOG"
node -e 'const o=JSON.parse(require("fs").readFileSync(process.argv[1],"utf8")); const n=Object.keys(o.outline).length; if (n<2) { console.error("no outline written"); process.exit(2); } console.log(`wrote ${n} languages from ${process.argv[2]}`)' "$OUT" "$SHA"

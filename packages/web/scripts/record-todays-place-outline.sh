#!/usr/bin/env bash
# Records test/fixtures/todays-place-outline.json: the outline of today's place page's cards, rendered by today's
# site's own renderer (`renderPlace`), in every live language, over the planted world of its around-block test moved
# to the town of Köln (its centre, not a point), with two neighbouring towns (one along a motorway, one along none)
# and the published zone the centre lies in:
#   - the block's h3s in order (which cards and blocks today's place page carries, the zone last);
#   - the neighbouring towns' card: its lead, each row's text, its note;
#   - the zone block's notes (its boundary sentence first).
# Never typed by hand; the API path's place page is held to it (test/place-parity.test.ts).
#
#   bash packages/web/scripts/record-todays-place-outline.sh <checkout of today's site>
#
# The checkout must have its dependencies installed. A temporary test is written beside today's site's around-block
# test (packages/digest/src/server/zz-place-outline-export.test.ts), run once and removed; the fixture's `_about`
# names today's site's commit it was recorded from. Exit 2 when the checkout is not today's site, not a git checkout, or not clean.
set -euo pipefail

MAIN="${1:-}"
HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
OUT="$HERE/test/fixtures/todays-place-outline.json"
SERVER="$MAIN/packages/digest/src/server"
SRC="$SERVER/object-area-1188.test.ts"

if [[ -z "$MAIN" || ! -f "$SRC" || ! -f "$MAIN/packages/digest/src/presentation/place-tiles.ts" ]]; then
  echo "usage: $0 <checkout of today's site> (needs packages/digest/src/server/object-area-1188.test.ts)" >&2
  exit 2
fi
if ! git -C "$MAIN" rev-parse --is-inside-work-tree >/dev/null 2>&1; then
  echo "$MAIN is not a git checkout; record only from a commit" >&2
  exit 2
fi
if [[ -n "$(git -C "$MAIN" status --porcelain)" ]]; then
  echo "the checkout of today's site is not clean; record only from a commit" >&2
  exit 2
fi
SHA="$(git -C "$MAIN" rev-parse HEAD)"
TMP="$SERVER/zz-place-outline-export.test.ts"
trap 'rm -f "$TMP"' EXIT

{
  cat <<'EOF'
import { writeFileSync } from "node:fs";
import { TILE_LANGS } from "../presentation/i18n.js";
import { renderPlace } from "../presentation/place-tiles.js";
import type { NeighboursCard } from "../cards/neighbours/judge.js";
import type { LezZoneAtRow } from "@viafrei/ingest";
EOF
  # the around-block test's planted world and its helpers, verbatim (its own tests run too)
  sed -n '1,/^const cardHtml = /p' "$SRC"
  cat <<EOF
const KOELN: ResolvedPlace = { at: "ags:05315000", name: "Köln", ags: "05315000", lat: 50.9384, lon: 6.95997, point: false };
const NEIGHBOURS: NeighboursCard = {
  id: "neighbours",
  verdict: "info",
  reachM: 60_000,
  rows: [
    { ags: "05316000", name: "Leverkusen", metres: 16_000, cls: "big", lat: 51.0303, lon: 6.98432, state: { lamp: { lamp: "green", asOf: null }, roads: ["A1", "A3"], reachM: 15_000 } },
    { ags: "05362004", name: "Bergheim", metres: 24_500, cls: "mid", lat: 50.9553, lon: 6.6386, state: { lamp: { lamp: "grey", asOf: null }, roads: [], reachM: 8_000 } },
  ],
  stateRead: true,
  attributions: [],
} as unknown as NeighboursCard;
const ZONE: LezZoneAtRow = { source_feed: "uba_umweltzonen", source_publisher: "Umweltbundesamt", role: "zone", name: "DE_NW_5", zone_id: "DE_NW_5", city: "Köln", inside: true, distance_m: 0, last_seen_at: NOW, provider_updated_at: new Date("2025-06-24T09:45:04Z"), overlaps: [] } as unknown as LezZoneAtRow;
// the zone block's sentences over other verdicts at a place's centre: outside Köln's zone at three distances, and in
// a released area at the edge of a zone a city's own document draws (München's rows, at the same centre)
const outside = (m: number): LezZoneAtRow => ({ ...ZONE, inside: false, distance_m: m }) as LezZoneAtRow;
const RELEASED: LezZoneAtRow[] = [
  { source_feed: "muenchen_umweltzone", source_publisher: "Landeshauptstadt München", role: "transfer", name: "Transferfläche A96 - A95", zone_id: "t1", city: "München", inside: true, distance_m: 0, last_seen_at: NOW, provider_updated_at: null, overlaps: [] },
  { source_feed: "muenchen_umweltzone", source_publisher: "Landeshauptstadt München", role: "zone", name: "Umweltzone München", zone_id: "z1", city: "München", inside: false, distance_m: 40, last_seen_at: NOW, provider_updated_at: null, overlaps: [] },
] as unknown as LezZoneAtRow[];
const zoneNotes = (lang: (typeof TILE_LANGS)[number], place: ResolvedPlace, rows: readonly LezZoneAtRow[]): string[] =>
  all(/<aside class="place__rules"[\s\S]*?<\/aside>/.exec(renderPlace({ cards: { ...world(), place, lezZones: rows }, report: null, lang, outside: null, fuelDeferred: true }))?.[0] ?? "", "p.pcard__note").map((p) => text(p));
const placeCards = (): PlaceCards => ({ ...world(), place: KOELN, lezZones: [ZONE], cards: [...world().cards, NEIGHBOURS] as PlaceCard[] });
describe("place outline export", () => {
  it("writes today's outline", () => {
    const out: Record<string, unknown> = {};
    for (const lang of TILE_LANGS) {
      const html = renderPlace({ cards: placeCards(), report: null, lang, outside: null, fuelDeferred: true });
      const n = cardHtml(html, "neighbours");
      out[lang] = {
        h3: all(html, "h3").map((h) => text(h)),
        neighbours: { lead: all(n, ".pcard__lead").map((p) => text(p)), rows: all(n, "li").map((l) => text(l)), notes: all(n, ".pcard__note").map((p) => text(p)) },
        cases: { outside340: zoneNotes(lang, KOELN, [outside(340)]), outside960: zoneNotes(lang, KOELN, [outside(960)]), outside12300: zoneNotes(lang, KOELN, [outside(12_300)]), released: zoneNotes(lang, KOELN, RELEASED) },
        zone: all(/<aside class="place__rules"[\\s\\S]*?<\\/aside>/.exec(html)?.[0] ?? "", "p.pcard__note").map((p) => text(p)),
      };
    }
    const about = "The outline of today's place page's cards, recorded from today's site at commit $SHA in every language it renders: packages/digest/src/presentation/place-tiles.ts renderPlace over the planted world of its packages/digest/src/server/object-area-1188.test.ts moved to the town of Köln (its centre), with two neighbouring towns (Leverkusen along the A1 and A3 with a green lamp, Bergheim along none) and the published zone the centre lies in (the national register's, data of 2025-06-24). Per language: the h3s in order, the neighbouring towns' card (lead, rows, notes), the zone block's notes, and the zone block's notes over other verdicts (cases: Köln's centre outside its zone at 340 m, 960 m and 12.3 km; the same centre in the released area Transferfläche A96 - A95 of München's own document). Written by packages/web/scripts/record-todays-place-outline.sh <checkout of today's site>, never by hand; the API path's place page is held to it (place-parity.test.ts).";
    writeFileSync(process.env.VF_OUTLINE_OUT ?? "", JSON.stringify({ _about: about, place: out }, null, 2) + "\\n");
  });
});
EOF
} > "$TMP"

LOG="$(mktemp)"
if ! (cd "$MAIN" && VF_OUTLINE_OUT="$OUT" ./node_modules/.bin/vitest run packages/digest/src/server/zz-place-outline-export.test.ts >"$LOG" 2>&1); then
  cat "$LOG" >&2
  rm -f "$LOG"
  exit 2
fi
rm -f "$LOG"
node -e 'const o=JSON.parse(require("fs").readFileSync(process.argv[1],"utf8")); const n=Object.keys(o.place).length; if (n<2) { console.error("no outline written"); process.exit(2); } console.log(`wrote ${n} languages from ${process.argv[2]}`)' "$OUT" "$SHA"

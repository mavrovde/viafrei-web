#!/usr/bin/env bash
# Records test/fixtures/todays-charging-outline.json: the outline of today's charging site page, rendered by the main
# app's own renderers, in every live language:
#   - the page's fragment (`renderChargingPage`) over a site that mirrors the API mock's charging test site (the
#     operator, the street, two 22 kW Type 2 points last seen hours ago, the town, the Land, the nearest junction and
#     two charging sites nearby, each with a page): its h2 outline, the order of its sections, its li and link counts,
#     its facts and the links of the sites nearby;
#   - the page's around block (the main app's charging around route, `charging/<slug>/area`, over the planted world of its
#     around-block test): its heading and whether the page's own site is a row of its charging card.
# Never typed by hand; the API path's page is held to it (test/charging-parity.test.ts).
#
#   bash packages/web/scripts/record-todays-charging-outline.sh <checkout of the main app>
#
# The checkout must have its dependencies installed. A temporary test is written beside the main app's around-block
# test (packages/digest/src/server/zz-charging-outline-export.test.ts), run once and removed; the fixture's `_about`
# names the main app's commit it was recorded from. Exit 2 when the checkout is not the main app, not a git checkout, or not clean.
set -euo pipefail

MAIN="${1:-}"
HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
OUT="$HERE/test/fixtures/todays-charging-outline.json"
SERVER="$MAIN/packages/digest/src/server"
SRC="$SERVER/object-area-1188.test.ts"

if [[ -z "$MAIN" || ! -f "$SRC" || ! -f "$MAIN/packages/digest/src/presentation/energy-page-html.ts" ]]; then
  echo "usage: $0 <checkout of the main app> (needs packages/digest/src/server/object-area-1188.test.ts)" >&2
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
TMP="$SERVER/zz-charging-outline-export.test.ts"
trap 'rm -f "$TMP"' EXIT

{
  cat <<'EOF'
import { writeFileSync } from "node:fs";
import { renderChargingPage } from "../presentation/energy-page-html.js";
import { TILE_LANGS } from "../presentation/i18n.js";
import { renderPlace } from "../presentation/place-tiles.js";
import type { NeighboursCard } from "../cards/neighbours/judge.js";
import type { LezZoneAtRow } from "@viafrei/ingest";
EOF
  # the around-block test's planted world, its app and its helpers, verbatim (its own tests run too)
  sed -n '1,/^const cardHtml = /p' "$SRC"
  cat <<EOF
const KOELN_SLUG = "tanke-koeln-ludwigstr-6-qwertzuiop";
const KOELN_NOW = new Date("2026-12-01T18:45:23Z");
const kPoint = (observedAt: string) => ({ statusFeed: "ocpdb_chargecloud_dyn", status: "AVAILABLE", operationStatus: null, openingStatus: null, observedAt, feedTs: observedAt, lastUpdated: null, exchangeProtocol: "snapshotPull", maxPowerKw: 22, connectorTypes: ["iec62196T2"] });
const koeln = (): ChargingPage =>
  ({
    kind: "charging",
    slug: KOELN_SLUG,
    row: { source_feed: "afir_chargecloud_stat", site_id: "S-KOELN", operator: "TankE GmbH", name: "[LIS-K] Ludwigstr. 6", street: "Ludwigstr.", house_number: "6", postcode: "50667", city: "Köln", lat: 50.938358, lon: 6.95513, day: "2026-12-01" },
    town: { ags: "05315000", name: "Köln" },
    exit: { road: "A57", junction_no: "30", name: "Köln-Ehrenfeld", metres: 3227 },
    alternatives: [
      { slug: KOELN_SLUG, label: "TankE GmbH, Ludwigstr.", metres: 0, source_feed: "afir_chargecloud_stat" },
      { slug: "rheinenergie-koeln-komoedienstr-asdfghjkla", label: "TankE GmbH, Komödienstr.", metres: 396, source_feed: "ocpdb_chargecloud_stat" },
      { slug: "tanke-koeln-gereonstr-yxcvbnmlkj", label: "", metres: 442, source_feed: "bnetza_lsr" },
    ],
    site: { source_feed: "afir_chargecloud_stat", site_id: "S-KOELN", name: "[LIS-K] Ludwigstr. 6", operator: "TankE GmbH", street: "Ludwigstr.", house_number: "6", city: "Köln", metres: 0, points: 2, max_kw: 22, lat: 50.938358, lon: 6.95513, point_status: [kPoint("2026-12-01T15:44:44.153Z"), kPoint("2026-12-01T17:08:35.092Z")] },
    liveness: { ok: true, value: [] },
  }) as unknown as ChargingPage;
// a point's cards as today's around block renders them, over the planted world at a point in Köln that also holds a
// neighbouring town and the published zone the point lies in: the h3s say which cards and blocks today's block carries
const KOELN_POINT: ResolvedPlace = { at: "pt:50.94,6.95", name: "Köln", ags: "05315000", lat: 50.94, lon: 6.95, point: true };
const NEIGHBOURS: NeighboursCard = { id: "neighbours", verdict: "info", reachM: 60_000, rows: [{ ags: "05316000", name: "Leverkusen", metres: 16_000, cls: "big", lat: 51.03, lon: 6.98, state: null }], stateRead: true, attributions: [] };
const ZONE: LezZoneAtRow = { source_feed: "uba_umweltzonen", source_publisher: "Umweltbundesamt", role: "zone", name: "DE_NW_5", zone_id: "DE_NW_5", city: "Köln", inside: true, distance_m: 0, last_seen_at: NOW, provider_updated_at: new Date("2025-06-24T09:45:04Z"), overlaps: [] } as unknown as LezZoneAtRow;
const pointCards = (): PlaceCards => {
  const at: PlaceCards = { ...world(), place: KOELN_POINT, lezZones: [ZONE] };
  return { ...at, cards: [...objectAreaCards(at, { kind: "charging", slug: OWN_CHARGING }).cards, NEIGHBOURS] };
};
const SECTIONS = /<h2>|class="(pagefirst|fuelst__wrap|energypage__nolive|energypage__site|energypage__near|energypage__lead|energypage__facts|energypage__src)"/g;
describe("charging outline export", () => {
  it("writes today's outline", async () => {
    const fragment: Record<string, unknown> = {};
    const area: Record<string, unknown> = {};
    for (const lang of TILE_LANGS) {
      const html = renderChargingPage(lang, koeln(), KOELN_NOW);
      fragment[lang] = {
        h2: all(html, "h2").map((h) => text(h)),
        sections: [...html.matchAll(SECTIONS)].map((m) => m[1] ?? "h2"),
        li: all(html, "li").length,
        // the links of the page's body; the sources are counted by their lines (each line's own links are its feed's)
        links: all(html.replace(/<footer class="energypage__src">[\\s\\S]*<\\/footer>/, ""), "a").map((a) => a.attrs["href"]),
        sources: all(html, ".energypage__src p").length,
        facts: all(html, ".energypage__facts li").map((l) => text(l)),
        factLinks: all(html, ".energypage__facts a").map((a) => a.attrs["href"]),
        near: all(html, ".energypage__near li a").map((a) => a.attrs["href"]),
        points: all(html, "table.evpts tbody tr").map((r) => all(r, "td").map((d) => text(d))),
      };
      const r = await fetch(\`\${base}\${CHARGING_PAGE_ROUTE_PREFIX}\${OWN_CHARGING}/area?lang=\${lang}&fuelRows=0\`);
      const a = await r.text();
      const point = renderPlace({ cards: pointCards(), report: null, lang, label: { kind: "at", name: "TankE GmbH, Ludwigstr.", town: "Köln", source: null }, here: \`/\${lang}/charging/\${OWN_CHARGING}\`, outside: null, fuelDeferred: true });
      area[lang] = { h3: all(point, "h3").map((h) => text(h)), h2: all(a, "h2").map((h) => text(h)), ownInCharging: cardHtml(a, "charging").includes("Ionity Autohofx"), otherInCharging: cardHtml(a, "charging").includes("EnBW Marktx") };
    }
    const own = chargingPage().row;
    const about = "The outline of today's charging site page, recorded from the main app at commit $SHA in every language it renders: the fragment of its packages/digest/src/presentation/energy-page-html.ts renderChargingPage over a site that mirrors the API mock's charging test site (TankE GmbH, Ludwigstr. 6, Köln; two 22 kW Type 2 points last seen hours before; the town, the Land, the junction A57 30 Köln-Ehrenfeld; two charging sites nearby with a page), and the around block of its charging around route (charging/<slug>/area) over the planted world of its packages/digest/src/server/object-area-1188.test.ts (the site IONITY, Autohof 1, in Kitzingen); each around entry's h3 are the headings of that block's render (packages/digest/src/presentation/place-tiles.ts renderPlace, as the route renders it) over the same world at a point in Köln that also holds a neighbouring town and the published zone the point lies in. Written by packages/web/scripts/record-todays-charging-outline.sh <checkout of the main app>, never by hand; the API path's page is held to it (charging-parity.test.ts).";
    writeFileSync(process.env.VF_OUTLINE_OUT ?? "", JSON.stringify({ _about: about, area: { slug: OWN_CHARGING, operator: own.operator, name: own.name, street: own.street, town: PLACE.name }, fragment, around: area }, null, 2) + "\\n");
  });
});
EOF
} > "$TMP"

LOG="$(mktemp)"
if ! (cd "$MAIN" && VF_OUTLINE_OUT="$OUT" ./node_modules/.bin/vitest run packages/digest/src/server/zz-charging-outline-export.test.ts >"$LOG" 2>&1); then
  cat "$LOG" >&2
  rm -f "$LOG"
  exit 2
fi
rm -f "$LOG"
node -e 'const o=JSON.parse(require("fs").readFileSync(process.argv[1],"utf8")); const n=Object.keys(o.fragment).length; if (n<2) { console.error("no outline written"); process.exit(2); } console.log(`wrote ${n} languages from ${process.argv[2]}`)' "$OUT" "$SHA"

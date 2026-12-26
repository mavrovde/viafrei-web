/** What stands under a parking site of a place's card: what OpenStreetMap maps near it, and the nearest charging site. */
import { esc, mapPoint, osmMapLink, raw } from "@viafrei/design";
import type { BlockRead } from "../../blocks/common.js";
import { BLOCKS_COPY } from "../../blocks/copy.js";
import { nearOf } from "../../blocks/osm-near.js";
import { TAGS } from "../../lib/dates.js";
import { numberFormat } from "../../lib/intl-formats.js";
import { creditsFor, offerHtml, OSM_FAMILIES } from "../../shared/answer-credits.js";
import { isObj, num } from "../../shared/json.js";
import type { Lang } from "../../site/pages.js";

/**
 * #891 (steward O3, O5, O8): what OpenStreetMap maps near a site of a place's parking card, a line of its own under the
 * publisher's: "In der Nähe laut OpenStreetMap (Luftlinie): WC 80 m · Restaurant 180 m", each part linked to its own
 * point; no amenity class, so no chip is satisfied by it (O5, C6); nothing when nothing is named (O8).
 */
export function placeNearHtml(lang: Lang, v: unknown): string {
  const near = nearOf(v);
  if (near.length === 0) return "";
  const words = BLOCKS_COPY[lang].mw.amenity.words;
  const [before = "", after = ""] = BLOCKS_COPY[lang].place.parking.near.osm.split("{list}");
  const parts = near.map((n) => {
    const text = esc(`${words[n.kind]} ${String(Math.max(10, Math.round(n.metres / 10) * 10))} m`);
    const p = mapPoint(n.lat, n.lon);
    return p === null ? text : String(osmMapLink({ kind: "point", ...p }, raw(text), 18));
  });
  return `<span class="pcard__sub pcard__near">${before === "" ? "" : esc(before)}${parts.join(esc(" · "))}${after === "" ? "" : esc(after)}</span>`;
}

/**
 * #891 (steward O3, C1, C3): the charging site nearest a site of a place's parking card (`listParkingOptions`
 * include=nearest_charging, `nearestCharging`), a line of its own under OpenStreetMap's: "In der Nähe (Luftlinie):
 * Ladesäule 150 kW, 110 m (RheinEnergie)", the operator a proper name; linked to its point where the answer gives one.
 * Credited by its own family's line in the card's foot (`nearChargerFamilies`). Nothing when the answer names none (no
 * charging site in reach).
 */
export function placeChargerHtml(lang: Lang, v: unknown): string {
  if (!isObj(v)) return "";
  const m = num(v["distanceM"]);
  if (m === null) return "";
  const kw = num(v["maxPowerKw"]);
  const op = typeof v["operator"] === "string" && v["operator"].trim() !== "" ? v["operator"].trim() : null;
  const text = `${BLOCKS_COPY[lang].mw.amenity.words.charging}${kw === null ? "" : ` ${numberFormat(TAGS[lang], { maximumFractionDigits: 1 }).format(kw)} kW`}, ${String(Math.max(10, Math.round(m / 10) * 10))} m`;
  const words = `${esc(text)}${op === null ? "" : ` (<span translate="no">${esc(op)}</span>)`}`;
  const at = isObj(v["location"]) ? mapPoint(num(v["location"]["lat"]), num(v["location"]["lon"])) : null;
  const [before = "", after = ""] = BLOCKS_COPY[lang].place.parking.near.charger.split("{list}");
  return `<span class="pcard__sub pcard__near">${before === "" ? "" : esc(before)}${at === null ? words : String(osmMapLink({ kind: "point", ...at }, raw(words), 18))}${after === "" ? "" : esc(after)}</span>`;
}

/** The families of the charging sites a parking card names near its sites (`placeChargerHtml`), each credited by its own line (C3). */
export function nearChargerFamilies(rows: readonly unknown[]): readonly { readonly sourceFamily: string }[] {
  return rows.flatMap((x) => (isObj(x) && isObj(x["nearestCharging"]) && placeChargerHtml("de", x["nearestCharging"]) !== "" && typeof x["nearestCharging"]["sourceFamily"] === "string" ? [{ sourceFamily: x["nearestCharging"]["sourceFamily"] }] : []));
}

/** O3/O4 under a card whose sites name what OpenStreetMap maps near them: OpenStreetMap's line and the § 4.6 offer. */
export function nearSourceHtml(lang: Lang, r: BlockRead, rows: readonly unknown[]): string {
  if (!rows.some((x) => isObj(x) && nearOf(x["nearbyAmenities"]).length > 0)) return "";
  const credit = creditsFor(lang, r, OSM_FAMILIES);
  return credit === "" ? "" : `<div class="pcard__nearsrc">${credit}${offerHtml(lang)}</div>`;
}

/** What an answer says OpenStreetMap maps near a site: the kinds that may be named, each place found, and the credit it owes. */
import { creditsFor, offerHtml, OSM_FAMILIES } from "../shared/answer-credits.js";
import { arr, isObj, nonBlank, num } from "../shared/json.js";
import type { Lang } from "../site/pages.js";
import type { BlockRead } from "./common.js";
import type { BLOCKS_COPY } from "./copy.js";

export const pointOf = (v: unknown): { readonly lat: number; readonly lon: number } | null => (isObj(v) && num(v["lat"]) !== null && num(v["lon"]) !== null ? { lat: v["lat"] as number, lon: v["lon"] as number } : null);

export type AmenityKey = keyof (typeof BLOCKS_COPY)["de"]["mw"]["amenity"]["words"];

/** The kinds OpenStreetMap may name near a site, in their order (today's `NEARBY_OSM_AMENITIES`): never fuel, never a charger. */
export const NEARBY_OSM: readonly AmenityKey[] = ["toilet", "shower", "restaurant", "snack", "cafe", "shop", "drinking_water"];

type Near = { readonly kind: AmenityKey; readonly name: string; readonly metres: number; readonly lat: number | null; readonly lon: number | null };

/** A site's `nearbyAmenities` (the read's own, nearest first): the named ones of the kinds OpenStreetMap may name. */
export function nearOf(v: unknown): readonly Near[] {
  return arr(v).flatMap((x) => {
    if (!isObj(x)) return [];
    const kind = nonBlank(x["kind"]);
    const name = nonBlank(x["name"]);
    const metres = num(x["distanceM"]);
    if (kind === null || !NEARBY_OSM.includes(kind as AmenityKey) || name === null || name.trim() === "" || metres === null) return [];
    const at = pointOf(x["location"]);
    return [{ kind: kind as AmenityKey, name: name.trim(), metres, lat: at?.lat ?? null, lon: at?.lon ?? null }];
  });
}

/** O3/O4 under a card whose sites name what OpenStreetMap maps near them: OpenStreetMap's line and the § 4.6 offer. */
export function nearSourceHtml(lang: Lang, r: BlockRead, rows: readonly unknown[]): string {
  if (!rows.some((x) => isObj(x) && nearOf(x["nearbyAmenities"]).length > 0)) return "";
  const credit = creditsFor(lang, r, OSM_FAMILIES);
  return credit === "" ? "" : `<div class="pcard__nearsrc">${credit}${offerHtml(lang)}</div>`;
}

/** OpenStreetMap's car parks on the parking card: a block of their own, under the database's credit and its offer. */
import { esc } from "@viafrei/design";
import type { BlockRead } from "../../blocks/common.js";
import { BLOCKS_COPY } from "../../blocks/copy.js";
import { mapPart } from "../../blocks/map-app.js";
import { creditsFor, offerHtml } from "../../blocks/motorway-layers.js";
import { distanceText } from "../../blocks/place-fuel.js";
import { isListed, isSameMapped } from "../../lib/parking-names.js";
import { compassEighth } from "../../shared/geo.js";
import { nameHtml } from "../../shared/html.js";
import { isObj, num, objs, str } from "../../shared/json.js";
import type { Lang } from "../../site/pages.js";
import { list, note } from "./card.js";
import { type Point, pointAt } from "./cells.js";
import type { Row } from "./parts.js";
import { RINGS } from "./rows.js";

/** How many of them are shown at most. */
export const OSM_PARKING_SHOWN = 5;

/** The car parks and the answer that credits them. */
export type MappedParking = { readonly rows: readonly Row[]; readonly from: BlockRead };
/**
 * OpenStreetMap's car parks around the point: the parking read's own (`meta.around.osmCarParks`), else those of the
 * nearby read, which states them only when it is asked for parking. Null when neither holds a list.
 */
export function mappedParkingOf(parking: BlockRead, nearby: BlockRead | null): MappedParking | null {
  const around = parking.meta.around?.["osmCarParks"];
  if (Array.isArray(around)) return { rows: objs(around), from: parking };
  const beside = isObj(nearby?.data) ? nearby.data["osmParking"] : null;
  return nearby !== null && Array.isArray(beside) ? { rows: objs(beside), from: nearby } : null;
}
/** Whether a row lies in the card's first ring. */
export const isInFirstRing = (x: Row): boolean => (num(x["distanceM"]) ?? Infinity) <= RINGS[0];

type CarPark = { readonly name: string | null; readonly at: Point | null; readonly metres: number };
/** A site as the rule of one car park told twice compares it. */
export const placedOf = (x: Row): { readonly name: string | null; readonly at: Point | null } => ({ name: str(x["name"]), at: pointAt(x) });

/** Those the card shows: inside its first ring, none that is a site of `listed`, one of a name and place once, in the answer's order. */
export function mappedShown(rows: readonly Row[], listed: readonly Row[]): readonly CarPark[] {
  const sites = listed.map(placedOf);
  const kept: CarPark[] = [];
  for (const x of rows.filter(isInFirstRing)) {
    const park = { ...placedOf(x), metres: num(x["distanceM"]) ?? 0 };
    if (!isListed(park, sites) && !kept.some((k) => isSameMapped(k, park))) kept.push(park);
  }
  return kept.slice(0, OSM_PARKING_SHOWN);
}

/** The eighth of the compass `to` lies in, seen from the point, in the page's words; "" without both points or at the point itself. */
export function compassWord(lang: Lang, from: Point | null, to: Point | null): string {
  if (from === null || to === null || (Math.abs(from.lat - to.lat) < 1e-6 && Math.abs(from.lon - to.lon) < 1e-6)) return "";
  return BLOCKS_COPY[lang].place.compass[compassEighth(from, to)] ?? "";
}

export function mappedParkingHtml(lang: Lang, { rows, from }: MappedParking, listed: readonly Row[], at: Point | null): string {
  const shown = mappedShown(rows, listed);
  if (shown.length === 0) return "";
  const items = shown.map((o) => `<li>${nameHtml(o.name ?? "")} · ${esc(`${distanceText(lang, o.metres)} ${compassWord(lang, at, o.at)}`.trimEnd())}${mapPart(lang, o.at?.lat, o.at?.lon)}</li>`);
  return `<div class="pcard__osm">${note(BLOCKS_COPY[lang].mw.parking.osm)}${list(items, "osm")}${creditsFor(lang, from, new Set(["osm"]))}${offerHtml(lang)}</div>`;
}

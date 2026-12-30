/** OpenStreetMap's car parks on the parking card: a block of their own, under the database's credit and its offer. */
import { esc } from "@viafrei/design";
import type { BlockRead } from "../../blocks/common.js";
import { BLOCKS_COPY, fill } from "../../blocks/copy.js";
import { mapPart } from "../../blocks/map-app.js";
import { creditsFor, offerHtml } from "../../shared/answer-credits.js";
import { distanceText } from "../../blocks/place-fuel.js";
import { isListed, isSameMapped } from "../../lib/parking-names.js";
import { firstPage } from "../../lib/card-rows.js";
import { compassEighth } from "../../shared/geo.js";
import { nameHtml } from "../../shared/html.js";
import { count, isObj, num, objs, str } from "../../shared/json.js";
import type { Lang } from "../../site/pages.js";
import { factsOf } from "../facts/facts.js";
import { factsHtml, nowHtml, ruleHtml } from "../facts/html.js";
import { ruleOf } from "../facts/rule.js";
import { list, note } from "./card.js";
import { type Point, pointAt } from "./cells.js";
import { parkingFold } from "./parking-next.js";
import type { Row } from "./parts.js";
import { RINGS } from "./rows.js";
import { PLACE_RINGS_M } from "./rules.js";

/** The car parks and the answer that credits them. */
export type MappedParking = {
  readonly rows: readonly Row[];
  readonly from: BlockRead;
  /** How many OpenStreetMap maps in the radius, whoever may park there; null where the answer does not count them. */
  readonly total: number | null;
  /** Whether the answer holds only some of them. */
  readonly more: boolean;
};
/** The same of a parking answer: its page (`osmPage`) says how many there are. An answer with one has taken those told twice as one itself. */
export function mappedOf(parking: BlockRead): (MappedParking & { readonly next: string | null }) | null {
  const around = parking.meta.around ?? {};
  if (!Array.isArray(around["osmCarParks"])) return null;
  const page = isObj(around["osmPage"]) ? around["osmPage"] : {};
  const next = str(page["nextCursor"]);
  return { rows: objs(around["osmCarParks"]), from: parking, total: count(page["total"]), more: next !== null, next };
}
/**
 * OpenStreetMap's car parks around the point: the parking read's own (`meta.around.osmCarParks`), else those of the
 * nearby read, which states them only when it is asked for parking. Null when neither holds a list.
 */
export function mappedParkingOf(parking: BlockRead, nearby: BlockRead | null): MappedParking | null {
  const own = mappedOf(parking);
  if (own !== null) return own;
  const data = isObj(nearby?.data) ? nearby.data : {};
  if (nearby === null || !Array.isArray(data["osmParking"])) return null;
  const [rows, total] = [objs(data["osmParking"]), count(data["osmParkingTotal"])];
  return { rows, from: nearby, total, more: total !== null && total > rows.length };
}
/** Whether a row lies in the card's first ring. */
export const isInFirstRing = (x: Row): boolean => (num(x["distanceM"]) ?? Infinity) <= RINGS[0];

/** A site as the rule of one car park told twice compares it. */
export const placedOf = (x: Row): { readonly name: string | null; readonly at: Point | null } => ({ name: str(x["name"]), at: pointAt(x) });

const ruleKey = (x: Row): string => {
  const { who, vehicles } = ruleOf(x);
  return JSON.stringify([who ?? null, vehicles ?? null]);
};
/**
 * Those the card lists, in the answer's order (the usable ones first): inside its first ring, none that is a site of
 * `listed`, one of a name, a place and a rule once. An answer that counts its car parks (`total`) has done that itself,
 * and every one of its rows is listed.
 */
export function mappedShown({ rows, total }: Pick<MappedParking, "rows" | "total">, listed: readonly Row[]): readonly Row[] {
  const near = rows.filter(isInFirstRing);
  if (total !== null) return near;
  const sites = listed.map(placedOf);
  const kept: Row[] = [];
  for (const x of near) {
    if (!isListed(placedOf(x), sites) && !kept.some((k) => isSameMapped(placedOf(k), placedOf(x)) && ruleKey(k) === ruleKey(x))) kept.push(x);
  }
  return kept;
}

/** The eighth of the compass `to` lies in, seen from the point, in the page's words; "" without both points or at the point itself. */
export function compassWord(lang: Lang, from: Point | null, to: Point | null): string {
  if (from === null || to === null || (Math.abs(from.lat - to.lat) < 1e-6 && Math.abs(from.lon - to.lon) < 1e-6)) return "";
  return BLOCKS_COPY[lang].place.compass[compassEighth(from, to)] ?? "";
}

/** One car park: its name and who may park there, how far and where it lies; what holds now, and every fact behind one tap. */
export function mappedItem(lang: Lang, x: Row, at: Point | null, now: Date): string {
  const facts = factsOf(x, now);
  const { name, at: place } = placedOf(x);
  const parts = [
    name === null ? esc(BLOCKS_COPY[lang].place.parking.kind.other) : nameHtml(name),
    ruleHtml(lang, facts.rule),
    esc(`${distanceText(lang, num(x["distanceM"]) ?? 0)} ${compassWord(lang, at, place)}`.trimEnd()),
  ];
  return `<li>${parts.filter((t) => t !== "").join(" · ")}${mapPart(lang, place?.lat, place?.lon)}${nowHtml(lang, facts, now)}${factsHtml(lang, facts, now)}</li>`;
}

/** The block: how many there are, the list's first page, and the line that asks for the next one. */
export function mappedParkingHtml(lang: Lang, m: MappedParking, listed: readonly Row[], at: Point | null, now: Date, page: string | null): string {
  const shown = mappedShown(m, listed);
  if (shown.length === 0) return "";
  const c = BLOCKS_COPY[lang];
  const around = m.total === null ? "" : note(fill(c.place.parking.around, { d: distanceText(lang, PLACE_RINGS_M.parking), n: m.total }));
  const first = firstPage(shown);
  const items = first.rows.map((x) => mappedItem(lang, x, at, now));
  const more = at === null || (first.whole && !m.more) ? "" : parkingFold(lang, { list: "mapped", at, from: items.length, ride: 0, after: null }, page);
  return `<div class="pcard__osm">${note(c.mw.parking.osm)}${around}${list(items, "osm")}${more}${creditsFor(lang, m.from, new Set(["osm"]))}${offerHtml(lang)}</div>`;
}

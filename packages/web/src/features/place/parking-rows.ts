/** A parking site as every card lists it: one row, and the list the parking and the lorry card share. */
import { esc } from "@viafrei/design";
import { type BlockRead, shownOccupancy, staleHtml } from "../../blocks/common.js";
import { BLOCKS_COPY, fill } from "../../blocks/copy.js";
import { nearSourceHtml } from "../../blocks/osm-near.js";
import { amenitiesHtml, amenityChipsHtml } from "../../blocks/parking-amenities.js";
import { forecastFamilies, forecastHtml } from "../../blocks/parking-forecast.js";
import { distanceText } from "../../blocks/place-fuel.js";
import type { PlaceMapMark } from "../../blocks/place-map.js";
import { TAGS } from "../../lib/dates.js";
import { numberFormat } from "../../lib/intl-formats.js";
import { num, str } from "../../shared/json.js";
import type { Lang } from "../../site/pages.js";
import { factsOf, type PlaceFacts } from "../facts/facts.js";
import { factsHtml, nowHtml, ruleHtml } from "../facts/html.js";
import { placeNameHtml } from "../facts/name.js";
import { ruleOf, ruleText } from "../facts/rule.js";
import { cardList, type CardContext, type CardView, lead } from "./card.js";
import { nearChargerFamilies, placeChargerHtml, placeNearHtml } from "./parking-near.js";
import { footOf, locationMap, ring, type Row } from "./parts.js";
import { anchored, rowMarks } from "./rows.js";

/** The two cards that list parking sites. */
type SiteCard = "parking" | "lorry";
type Words = (typeof BLOCKS_COPY)[Lang]["place"]["parking"];

const KIND: Readonly<Record<string, keyof Words["kind"]>> = { garage: "car_park", car_park: "car_park", surface: "car_park", park_and_ride: "park_and_ride", truck: "truck", truck_parking: "truck", rest_area: "rest_area" };
export const siteKind = (lang: Lang, x: Row): string => BLOCKS_COPY[lang].place.parking.kind[KIND[str(x["kind"]) ?? ""] ?? "other"];

/** What a row says of a site; null for what the answer does not state. */
type SiteLine = { readonly spaces: string | null; /** How full it is. */ readonly state: string | null };

const some = (parts: readonly (string | null)[]): string | null => {
  const said = parts.filter((t): t is string => t !== null);
  return said.length === 0 ? null : said.join(", ");
};

/** Full, closed, or the free spaces with the share taken; null where the operator states none. */
function occupancyWords(p: Words, occ: Row, total: number | null): string | null {
  if (occ["state"] === "full") return p.full;
  if (occ["state"] === "closed") return p.closed;
  const free = num(occ["free"]);
  return free === null ? null : some([fill(p.free, { n: free }), total === null || total === 0 ? null : fill(p.pct, { p: Math.round(((total - free) / total) * 100) })]);
}

export function siteLine(lang: Lang, card: SiteCard, x: Row): SiteLine {
  const p = BLOCKS_COPY[lang].place.parking;
  const occ = shownOccupancy(x);
  const total = occ === null ? null : num(occ["total"]);
  // the report's own total, else the spaces its publisher states for the site; those of a lorry park are not all lorry spaces
  const spaces = total ?? (card === "lorry" ? null : num(x["capacityTotal"]));
  return { spaces: spaces === null ? null : fill(card === "lorry" ? p.truck : p.spaces, { n: spaces }), state: occ === null ? null : occupancyWords(p, occ, total) };
}

/** Whether a reading is one of the contract that states the percentage: its `percent` is there, a number or null. */
export const statesPercent = (occ: Row | null): occ is Row => occ !== null && Object.hasOwn(occ, "percent");
/** A published percentage in the page language's own number and percent form ("85 %", "85%", "%85"; a decimal with its own mark). */
export const percentText = (lang: Lang, pct: number): string => numberFormat(TAGS[lang], { style: "percent", maximumFractionDigits: 1 }).format(pct / 100);

/**
 * What a lorry park's report says, as its source publishes it: the status in a word and the percentage, beside the
 * site's fixed number of spaces, labelled so. No free-space figure: the source publishes none and none is derived. A
 * status or a percentage it does not state is left out, never a zero.
 */
export function reportLine(lang: Lang, x: Row, occ: Row): SiteLine {
  const p = BLOCKS_COPY[lang].place.parking;
  const words: Readonly<Record<string, string>> = { free: p.stFree, filling: p.stFilling, full: p.full, closed: p.closed };
  const [spaces, percent] = [num(x["capacityTruck"]), num(occ["percent"])];
  return {
    spaces: spaces === null || spaces <= 0 ? null : fill(p.capStatic, { n: numberFormat(lang).format(spaces) }),
    state: some([words[str(occ["state"]) ?? ""] ?? null, percent === null || percent < 0 ? null : fill(p.pctShare, { p: percentText(lang, percent) })]),
  };
}

/** The facts of a site beside its reading: a site reported closed is not said to be open by its hours, and its spaces stand on its line (`counted`). */
export function siteFacts(x: Row, counted: boolean, now: Date): PlaceFacts {
  const f = factsOf(x, now, "carPark");
  return { ...f, ...(shownOccupancy(x)?.["state"] === "closed" ? { now: null } : {}), ...(counted ? { spaces: undefined } : {}) };
}

/** A site's item: its kind, what it is called (`name.ts`) and who may park there, its spaces, occupancy and distance, `beside` right after them; under them what holds now, `more`, and every fact behind one tap. All as markup. */
function siteItem(lang: Lang, x: Row, l: SiteLine, now: Date, { beside = "", more = "" }: { readonly beside?: string; readonly more?: string }): string {
  const metres = num(x["distanceM"]);
  const facts = siteFacts(x, l.spaces !== null, now);
  const parts = [esc(siteKind(lang, x)), facts.called === null ? "" : placeNameHtml(lang, facts.called, { kind: true }), ruleHtml(lang, facts.rule), esc(l.spaces ?? ""), l.state === null ? "" : `<span class="pcard__state">${esc(l.state)}</span>`, metres === null ? "" : esc(distanceText(lang, metres))];
  return `<li>${parts.filter((t) => t !== "").join(" · ")}${locationMap(lang, x["location"])}${beside}${nowHtml(lang, facts, now)}${more}${factsHtml(lang, facts, now)}</li>`;
}
/** One site's row (the station page's parking half writes the same). */
export const parkingRow = (lang: Lang, card: SiteCard, x: Row, now: Date, more = ""): string => siteItem(lang, x, siteLine(lang, card, x), now, { more });

/**
 * A lorry park's row after the terms were accepted (`lib/sid.ts`, the one writer of a Toll Collect figure). A reading of
 * the earlier contract, and one whose source does publish a free count, are written as every row.
 */
export function lorryReportRow(lang: Lang, x: Row, now: Date, beside = ""): string {
  const occ = shownOccupancy(x);
  return siteItem(lang, x, !statesPercent(occ) || num(occ["free"]) !== null ? siteLine(lang, "lorry", x) : reportLine(lang, x, occ), now, { beside });
}

/** The sites a card lists, and the ring they lie in. */
export type Sites = { readonly ringM: number; readonly rows: readonly Row[] };

/** The items of `rows`, and the line that names OpenStreetMap once for what it maps near them. */
export function siteItems(lang: Lang, card: SiteCard, r: BlockRead, rows: readonly Row[], now: Date): { readonly items: readonly string[]; readonly nearSource: string } {
  const nearSource = nearSourceHtml(lang, r, rows);
  const more = (x: Row): string => forecastHtml(lang, r, x, now) + amenitiesHtml(lang, x["amenities"]) + (nearSource === "" ? "" : placeNearHtml(lang, x["nearbyAmenities"])) + placeChargerHtml(lang, x["nearestCharging"]);
  return { items: rows.map((x) => parkingRow(lang, card, x, now, more(x))), nearSource };
}

/**
 * The list of sites: each with its publisher's forecast and amenities, what OpenStreetMap maps near it (only where the
 * answer credits OpenStreetMap, then said once under the list) and the nearest charging site; `said`: what stands right
 * under the list.
 */
export function sitesHtml(lang: Lang, card: SiteCard, r: BlockRead, { ringM, rows }: Sites, now: Date, fold: boolean, said: string): string {
  const { items, nearSource } = siteItems(lang, card, r, rows, now);
  const chips = amenityChipsHtml(lang, rows.map((x) => x["amenities"]));
  return lead(fill(BLOCKS_COPY[lang].place.ring, { d: ring(lang, ringM) })) + chips + cardList(anchored(card, items), fold) + said + nearSource;
}
/** The credits of that list: the sites', those of the charging sites named beside them, and the forecasts'. */
export const sitesCredits = (lang: Lang, r: BlockRead, rows: readonly Row[], now: Date): string => footOf(lang, r, [...rows, ...nearChargerFamilies(rows), ...forecastFamilies(lang, r, rows, now)]);

/** The card of an answer that holds nothing for it within `ringM`. */
export function noSites(lang: Lang, card: SiteCard, r: BlockRead, ringM: number, now: Date): CardView {
  const c = BLOCKS_COPY[lang].place;
  return { state: "none", body: lead(fill(c.none, { d: ring(lang, ringM), list: c.title[card] })) + staleHtml(lang, r, now), credits: footOf(lang, r) };
}

/** Whether the site's reading is given only after its publisher's terms are accepted. */
export const isWithheld = (x: Row): boolean => x["termsRequired"] === true;
/** The marks of the sites a card lists: never one whose reading is withheld. */
export const siteMarks = (c: CardContext, card: SiteCard, r: BlockRead, sites: Sites | null): readonly PlaceMapMark[] => rowMarks(c, card, "parking", r, sites?.rows ?? [], { family: (x) => (isWithheld(x) ? null : str(x["sourceFamily"])), said: (x) => ruleText(c.lang, ruleOf(x)) });

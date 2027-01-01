/** A parking site's row along a motorway: its kind and group, the operator's own reading, its junction; and OpenStreetMap's car parks. */
import { esc } from "@viafrei/design";
import { askedHtml, unreadLine } from "../../blocks/asked.js";
import { berlinWhen, type BlockRead, shownOccupancy } from "../../blocks/common.js";
import { BLOCKS_COPY, fill } from "../../blocks/copy.js";
import { facilityName } from "../../blocks/facility-name.js";
import { mapPart } from "../../blocks/map-app.js";
import { pointOf } from "../../blocks/osm-near.js";
import { distanceText } from "../../blocks/place-fuel.js";
import { creditsFor, offerHtml } from "../../shared/answer-credits.js";
import { nameHtml } from "../../shared/html.js";
import { isObj, nonBlank, num, objOf } from "../../shared/json.js";
import type { Lang } from "../../site/pages.js";
import { factsOf } from "../facts/facts.js";
import { factsHtml, nowHtml, ruleHtml } from "../facts/html.js";
import { calledOf, placeNameHtml } from "../facts/name.js";
import { ruleOf } from "../facts/rule.js";
import { siteFacts } from "../place/parking-rows.js";
import type { Row } from "./along-parts.js";
import { atJunctionHtml, CARD_FIRST, type LayerJunction, listMore, nearestJunction } from "./layer-rows.js";
import { amenityHtml, nearbyHtml } from "./parking-amenities.js";

type ParkingKindWord = keyof (typeof BLOCKS_COPY)["de"]["place"]["parking"]["kind"];
const PARKING_KIND: Readonly<Record<string, ParkingKindWord>> = { garage: "car_park", lot: "car_park", park_and_ride: "park_and_ride", truck_parking: "truck", rest_area: "rest_area", on_street: "other", other: "other" };

/** Today's three groups, in their order: an Autohof by the name its operator gives, the lorry parks and rest areas, the car parks. */
export function groupOf(x: Row): 0 | 1 | 2 {
  if (/autohof/iu.test(nonBlank(x["name"]) ?? "")) return 0;
  return x["kind"] === "truck_parking" || x["kind"] === "rest_area" ? 1 : 2;
}

/** What an operator's own reading says; one that states neither a state nor its free spaces is none. */
type Reading = { readonly state: "full" | "closed" | "open"; readonly free: number | null; /** The share taken, per cent. */ readonly taken: number | null; readonly at: string | null };
export function readingOf(occ: unknown): Reading | null {
  if (!isObj(occ)) return null;
  const [free, total] = [num(occ["free"]), num(occ["total"])];
  const state = occ["state"] === "full" || occ["state"] === "closed" ? occ["state"] : "open";
  if (state === "open" && free === null) return null;
  return { state, free, taken: free === null || total === null || total === 0 ? null : Math.round(((total - free) / total) * 100), at: nonBlank(occ["observedAt"]) };
}
/** Whether it says that a space is free. */
export const hasSpace = (r: Reading | null): boolean => r !== null && r.state === "open" && (r.free ?? 0) > 0;

/** The reading's words with its Stand (today's `parkingReadingHtml`); "" without one. */
export function readingHtml(lang: Lang, r: Reading | null, now: Date): string {
  if (r === null) return "";
  const p = BLOCKS_COPY[lang].place.parking;
  const spaces = [fill(p.free, { n: r.free ?? 0 }), r.taken === null ? "" : fill(p.pct, { p: r.taken })].filter((t) => t !== "").join(", ");
  const stand = r.at === null ? "" : ` (${fill(BLOCKS_COPY[lang].mw.page.stand, { t: berlinWhen(lang, new Date(r.at), now) })})`;
  return esc((r.state === "open" ? spaces : p[r.state]) + stand);
}

/** What every row of a site says first: its kind, its name (on a translated page without its German kind word, #449), who may park there and its spaces. */
export function siteParts(lang: Lang, x: Row, occ: unknown): readonly string[] {
  const p = BLOCKS_COPY[lang].place.parking;
  const name = facilityName(lang, nonBlank(x["name"]));
  // the report's own total, else the spaces its publisher states for the site
  const total = num(objOf(occ)?.["total"]) ?? num(x["capacityTotal"]);
  return [`<strong>${esc(p.kind[PARKING_KIND[nonBlank(x["kind"]) ?? ""] ?? "other"])}</strong>`, name === null ? "" : nameHtml(name), ruleHtml(lang, ruleOf(x)), total === null ? "" : esc(fill(p.spaces, { n: total }))];
}
/** The lorry spaces its publisher states; "" for none. */
export function truckText(lang: Lang, x: Row): string {
  const n = num(x["capacityTruck"]);
  return n === null || n <= 0 ? "" : esc(fill(BLOCKS_COPY[lang].place.parking.truck, { n }));
}

/** One operator's site: its kind, name, spaces and reading, the junction, its map link and its amenities. */
export function parkingRow(lang: Lang, x: Row, index: number, js: readonly LayerJunction[], now: Date): string {
  const occ = shownOccupancy(x);
  const reading = readingOf(occ);
  const said = readingHtml(lang, reading, now);
  const truck = truckText(lang, x);
  const at = pointOf(x["location"]);
  // #901 D6: the lead chips key on `pk-truck` (lorry spaces its publisher states) and `pk-free` (free in its own reading)
  const parts = [...siteParts(lang, x, occ), truck === "" ? "" : `<span class="pk-truck">${truck}</span>`, hasSpace(reading) ? `<span class="pk-free">${said}</span>` : said, atJunctionHtml(lang, nearestJunction(js, at))];
  const facts = siteFacts(x, true, now);
  return `<li id="mw-pk${String(index)}">${parts.filter((t) => t !== "").join(" · ")}${mapPart(lang, at?.lat, at?.lon)}${nowHtml(lang, facts, now)}${amenityHtml(lang, x["amenities"])}${nearbyHtml(lang, x["nearbyAmenities"])}${factsHtml(lang, facts, now)}</li>`;
}

/** One of OpenStreetMap's car parks: its name, who may park there, its address, the junction, the distance, its map link. */
function osmParkingRow(lang: Lang, o: Row, now: Date): string {
  const own = facilityName(lang, nonBlank(o["name"]));
  const street = [nonBlank(o["street"]), nonBlank(o["houseNumber"])].filter((t) => t !== null).join(" ");
  const at = pointOf(o["location"]);
  const metres = num(o["distanceM"]);
  const addr = street === "" ? "" : ` <span class="pcard__addr">${nameHtml(street)}</span>`;
  const distance = metres === null ? "" : " · " + esc(distanceText(lang, metres));
  const facts = { ...factsOf(o, now, "carPark"), address: undefined };
  const rule = ruleHtml(lang, facts.rule);
  // on a translated page a name that is but a German kind word is the page's own word
  const named = own === null ? esc(BLOCKS_COPY[lang].place.parking.kind.car_park) : nameHtml(own);
  const called = nonBlank(o["name"]) === null ? placeNameHtml(lang, calledOf(o, "parking"), { street: true }) : named;
  return `<li>${called}${rule === "" ? "" : ` · ${rule}`}${addr} · ${atJunctionHtml(lang, objOf(o["junction"]) as LayerJunction | null)}${distance}${mapPart(lang, at?.lat, at?.lon)}${nowHtml(lang, facts, now)}${factsHtml(lang, facts, now)}</li>`;
}

/** How many of OpenStreetMap's car parks the answer leaves out at its junctions; "" for none. */
function leftOutHtml(lang: Lang, r: BlockRead): string {
  const n = num(objOf(r.data)?.["notListed"]) ?? 0;
  return n <= 0 ? "" : `<p class="motorway__note">${esc(fill(BLOCKS_COPY[lang].place.parking.notListed, { n }))}</p>`;
}

/** OpenStreetMap's car parks at the junctions (today's M12 block): its own list, its cap, its line and the ODbL offer; "" for none, their head and the sentence where they did not come. */
export function osmParkingHtml(lang: Lang, carParks: BlockRead | null, rows: readonly Row[], now: Date): string {
  const block = (body: string): string => `<div class="pcard__osm"><p class="pcard__note"><strong>${esc(BLOCKS_COPY[lang].mw.parking.osm)}</strong></p>${body}</div>`;
  return askedHtml(carParks, block(unreadLine(lang)), (r) => {
    if (rows.length === 0) return "";
    const credits = creditsFor(lang, r, new Set(r.meta.attribution.map((a) => a.family)));
    return block(listMore(lang, rows.map((o) => osmParkingRow(lang, o, now)), CARD_FIRST, "pcard__list") + leftOutHtml(lang, r) + credits + offerHtml(lang));
  });
}

/** A parking site's row along a motorway: its kind and group, the operator's own reading, its junction; and OpenStreetMap's car parks. */
import { esc } from "@viafrei/design";
import { berlinWhen, type BlockRead, shownOccupancy } from "../../blocks/common.js";
import { BLOCKS_COPY, fill } from "../../blocks/copy.js";
import { mapPart } from "../../blocks/map-app.js";
import { facilityName } from "../../blocks/motorway-around.js";
import { pointOf } from "../../blocks/osm-near.js";
import { distanceText } from "../../blocks/place-fuel.js";
import { creditsFor, offerHtml } from "../../shared/answer-credits.js";
import { nameHtml } from "../../shared/html.js";
import { isObj, nonBlank, num } from "../../shared/json.js";
import type { Lang } from "../../site/pages.js";
import { atJunctionHtml, CARD_FIRST, type LayerJunction, listMore, nearestJunction } from "./layer-rows.js";
import { amenityHtml, nearbyHtml } from "./parking-amenities.js";

type ParkingKindWord = keyof (typeof BLOCKS_COPY)["de"]["place"]["parking"]["kind"];

export const PARKING_KIND: Readonly<Record<string, ParkingKindWord>> = { garage: "car_park", lot: "car_park", park_and_ride: "park_and_ride", truck_parking: "truck", rest_area: "rest_area", on_street: "other", other: "other" };

/** Today's three groups, in their order: an Autohof by the name its operator gives, the lorry parks and rest areas, the car parks. */
export function groupOf(kind: string | null, name: string | null): 0 | 1 | 2 {
  if (name !== null && /autohof/iu.test(name)) return 0;
  return kind === "truck_parking" || kind === "rest_area" ? 1 : 2;
}

/** The reading's words: full, closed, or the free spaces and the share taken; "" when the operator states none. */
function readingWords(p: (typeof BLOCKS_COPY)["de"]["place"]["parking"], state: unknown, free: number | null, total: number | null): string {
  if (state === "full") return p.full;
  if (state === "closed") return p.closed;
  if (free === null) return "";
  const pct = total === null || total === 0 ? "" : fill(p.pct, { p: Math.round(((total - free) / total) * 100) });
  return [fill(p.free, { n: free }), pct].filter((t) => t !== "").join(", ");
}

/** The operator's own reading: full, closed, or the free spaces, with its Stand (today's `parkingReadingHtml`). */
export function readingHtml(lang: Lang, occ: unknown, now: Date): { readonly html: string; readonly free: boolean } {
  if (!isObj(occ)) return { html: "", free: false };
  const p = BLOCKS_COPY[lang].place.parking;
  const free = num(occ["free"]);
  const total = num(occ["total"]);
  const state = occ["state"];
  const words = readingWords(p, state, free, total);
  if (words === "") return { html: "", free: false };
  const at = nonBlank(occ["observedAt"]);
  const stand = at === null ? "" : ` (${fill(BLOCKS_COPY[lang].mw.page.stand, { t: berlinWhen(lang, new Date(at), now) })})`;
  return { html: esc(words + stand), free: free !== null && free > 0 && state !== "closed" && state !== "full" };
}

/** One operator's site: its kind, name, spaces and reading, the junction, its map link and its amenities. */
export function parkingRow(lang: Lang, x: Record<string, unknown>, index: number, js: readonly LayerJunction[], now: Date): string {
  const p = BLOCKS_COPY[lang].place.parking;
  const kind = p.kind[PARKING_KIND[nonBlank(x["kind"]) ?? ""] ?? "other"];
  // the site's own name (#449): on a translated page its German kind word goes ("Rastplatz X" → "X"), the kind says it
  const name = facilityName(lang, nonBlank(x["name"]));
  const occ = shownOccupancy(x);
  const total = occ === null ? null : num(occ["total"]);
  const reading = readingHtml(lang, occ, now);
  const readingPart = reading.free ? `<span class="pk-free">${reading.html}</span>` : reading.html;
  const at = pointOf(x["location"]);
  // #901 D6: the lead chips key on `pk-truck` (lorry spaces its publisher states) and `pk-free` (free in its own reading)
  const truck = num(x["capacityTruck"]);
  const truckPart = truck === null || truck <= 0 ? "" : `<span class="pk-truck">${esc(fill(p.truck, { n: truck }))}</span>`;
  const parts = [`<strong>${esc(kind)}</strong>`, name === null ? "" : nameHtml(name), total === null ? "" : esc(fill(p.spaces, { n: total })), truckPart, readingPart, atJunctionHtml(lang, nearestJunction(js, at))].filter((t) => t !== "");
  return `<li id="mw-pk${String(index)}">${parts.join(" · ")}${mapPart(lang, at?.lat, at?.lon)}${amenityHtml(lang, x["amenities"])}${nearbyHtml(lang, x["nearbyAmenities"])}</li>`;
}

/** One of OpenStreetMap's car parks: its name, its address, the junction, the distance, its map link. */
function osmParkingRow(lang: Lang, o: Record<string, unknown>): string {
  const own = facilityName(lang, nonBlank(o["name"]));
  const street = [nonBlank(o["street"]), nonBlank(o["houseNumber"])].filter((t): t is string => t !== null).join(" ");
  const j = isObj(o["junction"]) ? (o["junction"] as unknown as LayerJunction) : null;
  const at = pointOf(o["location"]);
  const metres = num(o["distanceM"]);
  const addr = street === "" ? "" : ` <span class="pcard__addr">${nameHtml(street)}</span>`;
  const distance = metres === null ? "" : " · " + esc(distanceText(lang, metres));
  return `<li>${own === null ? esc(BLOCKS_COPY[lang].place.parking.kind.car_park) : nameHtml(own)}${addr} · ${atJunctionHtml(lang, j)}${distance}${mapPart(lang, at?.lat, at?.lon)}</li>`;
}

/** OpenStreetMap's car parks at the junctions (today's M12 block): its own list, its cap, its line and the ODbL offer. */
export function osmParkingHtml(lang: Lang, carParks: BlockRead, rows: readonly Record<string, unknown>[]): string {
  const c = BLOCKS_COPY[lang].mw;
  const credits = creditsFor(lang, carParks, new Set(carParks.meta.attribution.map((a) => a.family)));
  return `<div class="pcard__osm"><p class="pcard__note"><strong>${esc(c.parking.osm)}</strong></p>${listMore(lang, rows.map((o) => osmParkingRow(lang, o)), CARD_FIRST, "pcard__list")}${credits}${offerHtml(lang)}</div>`;
}

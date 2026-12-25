/**
 * The motorway page's service cards from viafrei-api, as today's page writes them (its `parkingCard`, `chargingCard`,
 * `speedCardSpec`, `fuelCard`):
 *
 *  - parking (`listMotorwayParking`, the operators' sites along the road, and `listMotorwayCarParks`, OpenStreetMap's
 *    car parks at the junctions, a block of their own with its credit and the ODbL offer): each site's kind, name,
 *    spaces, the operator's own reading with its Stand, the junction it is at, its map link and the amenity line its
 *    publisher states; the Autohöfe first, then the lorry parks and rest areas, then the car parks (today's groups);
 *  - charging (`listMotorwayCharging`): each site the shared charging block (`chargingBlockHtml`), the junction it is
 *    at in its head, a site with a free point first when more than `CHARGING_SHOWN` are held;
 *  - speed enforcement (`listMotorwaySpeedCameras`): the § 23 Abs. 1c StVO notice first, each official row as the
 *    place card says it with the junction's name (never "near"), each source's data date, then OpenStreetMap's rows in
 *    a block of their own with their credit and the ODbL offer; no card when nothing is published along the road;
 *  - fuel: the frame alone, which the layout's script fills from the person-gated fragment; no fuel datum is read here.
 *
 * Each row carries its anchor (`mw-pk<i>`, `mw-ch<i>`), the map's marks link to it. Pure; every value is escaped here.
 */
import { lineHtml, PAGE_ROWS, pagedRows, phonePage } from "../lib/card-rows.js";
import { esc, mapPoint, osmMapLink, raw } from "@viafrei/design";
import type { Lang } from "../site/pages.js";
import { pathFor } from "../site/pages.js";
import type { Attribution } from "../home/germany-now.js";
import { ADAPTER_LICENCE, creditLine } from "../home/tiles-render.js";
import { atOf, berlinWhen, contextOf, creditedFamilies, shownOccupancy, sourceNameOf, sourcesFoot, speedRowsOn, staleSourcesHtml, type BlockRead } from "./common.js";
import { BLOCKS_COPY, fill, pluralWith, type Plural } from "./copy.js";
import { ownPageOf, speedFactsHtml, speedNotesHtml } from "./speed-facts.js";
import { TAGS } from "../lib/dates.js";
import { numberFormat, pluralRules } from "../lib/intl-formats.js";
import { chargingBlockHtml, type Point, type PointState, type Site } from "./charging-page.js";
import { mapPart } from "./map-app.js";
import { distanceText } from "./place-fuel.js";
import { cardErrorHtml, cardHtml, freshHtml, freshIcon, listHtml, type CardRetry } from "./motorway-card.js";
import { sidRoadGateHtml } from "../lib/sid.js";
import { keptOf, youListHtml, type PageYou } from "./motorway-you.js";
import { junctionNameHtml } from "./junction-name.js";
import { facilityName } from "./motorway-around.js";
import { chargingGapHtml } from "./motorway-charging-gap.js";
import type { RoadJunction } from "./motorway-first.js";
import { chargingFilterBarHtml, chargingFilterSummaryHtml, chargingNoMatchHtml, chargingViewOf, isChargingFiltered, type ChargingFilter } from "./charging-filter-bar.js";

/** A junction of the road (`listMotorways`), the one an API row names or the nearest to it. */
export type LayerJunction = { readonly number: string | null; readonly name: string; readonly lat: number; readonly lon: number };

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const arr = (v: unknown): readonly unknown[] => (Array.isArray(v) ? v : []);
const str = (v: unknown): string | null => (typeof v === "string" && v.trim() !== "" ? v : null);
const num = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? v : null);
const nameHtml = (n: string): string => `<span translate="no">${esc(n)}</span>`;
const pointOf = (v: unknown): { readonly lat: number; readonly lon: number } | null => (isObj(v) && num(v["lat"]) !== null && num(v["lon"]) !== null ? { lat: v["lat"] as number, lon: v["lon"] as number } : null);

/** The most rows a list shows before the rest folds behind "Show all N": every list's first page (`WEB_FOLD_CARD_ROWS`). */
export const CARD_FIRST = PAGE_ROWS;

/** Today's `listWithMore`: the first rows, the rest behind a `<details>` that opens with no script. */
export function listMore(lang: Lang, lis: readonly string[], first = CARD_FIRST, cls: string | null = null): string {
  // `cls`: a card's second list (OpenStreetMap's rows) in a list of its own class, which the card pager never reads as the card's
  const ul = (rows: readonly string[]): string => (cls === null ? listHtml(rows) : `<ul class="${cls}">${rows.join("")}</ul>`);
  // a card's own list gets a phone's page from the pager (`pageCard`), which reads its rows again
  const page = cls === null ? { rows: lis.slice(0, first).join(""), hidden: "", fold: "", lifted: "" } : phonePage(lang, lis.slice(0, first), lis.length > first);
  if (lis.length <= first) return ul([page.rows]) + page.fold;
  return `${ul([page.rows])}<details class="pcard__more mwk__more"><summary class="pcard__moresum">${lineHtml(lang, esc(fill(BLOCKS_COPY[lang].mw.cards.showAll, { n: lis.length })), page.hidden)}</summary><div class="pcard__morebody">${ul(lis.slice(first))}</div></details>${page.lifted}`;
}

/** The junction nearest a point (a parking row names none): the road's own junction list, flat-earth distance. */
export function nearestJunction<J extends LayerJunction>(js: readonly J[], at: { readonly lat: number; readonly lon: number } | null): J | null {
  if (at === null) return null;
  const k = Math.cos((at.lat * Math.PI) / 180);
  let best: J | null = null;
  let d = Infinity;
  for (const j of js) {
    const e = (j.lat - at.lat) ** 2 + ((j.lon - at.lon) * k) ** 2;
    if (e < d) {
      d = e;
      best = j;
    }
  }
  return best;
}

/** "at AS Pocking", or "along the road" when no junction is known (today's `atJunction`). */
function atJunctionHtml(lang: Lang, j: LayerJunction | null): string {
  const c = BLOCKS_COPY[lang].mw.parking;
  return j === null ? esc(c.along) : esc(fill(c.at, { junction: "\u0000" })).replace("\u0000", () => junctionNameHtml(lang, j.name));
}

/** The answer's credit lines for the families of the rows shown, each line once (two feeds of one publisher may share one), as plain lines (no disclosure). */
export function creditLinesFor(lang: Lang, r: BlockRead, families: ReadonlySet<string>): string {
  const ctx = contextOf(lang, r);
  return [...new Set(r.meta.attribution.filter((a, i, all) => families.has(a.family) && all.findIndex((b) => b.family === a.family) === i).map((a: Attribution) => creditLine(ctx, a)))].join("");
}

/** The answer's credit lines for the families of the rows shown, each family once, under the sources disclosure. */
export function creditsFor(lang: Lang, r: BlockRead, families: ReadonlySet<string>): string {
  const lines = creditLinesFor(lang, r, families);
  return lines === "" ? "" : sourcesFoot(lang, staleSourcesHtml(lang, r, r.meta.attribution.filter((a) => families.has(a.family))) + lines);
}

/** The ODbL offer under a block of OpenStreetMap rows (today's `odbl.offer`, the Impressum linked). */
export function offerHtml(lang: Lang): string {
  const c = BLOCKS_COPY[lang].mw.parking;
  const link = `<a href="${esc(pathFor("impressum", lang))}">${esc(c.offerLink)}</a>`;
  return `<p class="tile__licence">${esc(fill(c.offer, { link: "\u0000" })).replace("\u0000", () => link)}</p>`;
}

// ---------------------------------------------------------------------------
// Parking
// ---------------------------------------------------------------------------

type ParkingKindWord = keyof (typeof BLOCKS_COPY)["de"]["place"]["parking"]["kind"];
const PARKING_KIND: Readonly<Record<string, ParkingKindWord>> = { garage: "car_park", lot: "car_park", park_and_ride: "park_and_ride", truck_parking: "truck", rest_area: "rest_area", on_street: "other", other: "other" };
/** Today's three groups, in their order: an Autohof by the name its operator gives, the lorry parks and rest areas, the car parks. */
function groupOf(kind: string | null, name: string | null): 0 | 1 | 2 {
  if (name !== null && /autohof/iu.test(name)) return 0;
  return kind === "truck_parking" || kind === "rest_area" ? 1 : 2;
}
type AmenityKey = keyof (typeof BLOCKS_COPY)["de"]["mw"]["amenity"]["words"];

/** The amenity line its publisher states (today's `amenitiesHtml`): the present ones, then the stated "no"s, or "not reported". */
export function amenityHtml(lang: Lang, v: unknown): string {
  const c = BLOCKS_COPY[lang].mw.amenity;
  const order = Object.keys(c.words) as AmenityKey[];
  const present = isObj(v) ? arr(v["present"]).filter((x): x is AmenityKey => typeof x === "string" && x in c.words) : [];
  const absent = isObj(v) ? arr(v["absent"]).filter((x): x is AmenityKey => typeof x === "string" && x in c.no && !present.includes(x as AmenityKey)) : [];
  const words = [...order.filter((x) => present.includes(x)).map((x) => c.words[x]), ...order.filter((x) => absent.includes(x)).map((x) => c.no[x])];
  if (words.length === 0) return `<span class="pcard__sub pcard__amen">${esc(c.none)}</span>`;
  const classes = order.filter((x) => present.includes(x)).map((x) => ` am-${x.replaceAll("_", "-")}`).join("");
  return `<span class="pcard__sub pcard__amen${classes}">${esc(fill(c.head, { list: words.join(" · ") }))}</span>`;
}

/**
 * #891 (steward K1–K6): the map ring's label for a site — the amenities its OWN publisher states as present, as plain
 * words ("Ausstattung laut Herausgeber: WC · Restaurant · Tankstelle"); never a "kein", nothing of OpenStreetMap; null
 * when the publisher states none present.
 */
export function amenityLabel(lang: Lang, v: unknown): string | null {
  const c = BLOCKS_COPY[lang].mw.amenity;
  const present = isObj(v) ? arr(v["present"]).filter((x): x is AmenityKey => typeof x === "string" && x in c.words) : [];
  const words = (Object.keys(c.words) as AmenityKey[]).filter((x) => present.includes(x)).map((x) => c.words[x]);
  return words.length === 0 ? null : fill(c.head, { list: words.join(" · ") });
}

/** The kinds OpenStreetMap may name near a site, in their order (today's `NEARBY_OSM_AMENITIES`): never fuel, never a charger. */
const NEARBY_OSM: readonly AmenityKey[] = ["toilet", "shower", "restaurant", "snack", "cafe", "shop", "drinking_water"];
type Near = { readonly kind: AmenityKey; readonly name: string; readonly metres: number; readonly lat: number | null; readonly lon: number | null };

/** A site's `nearbyAmenities` (the read's own, nearest first): the named ones of the kinds OpenStreetMap may name. */
function nearOf(v: unknown): readonly Near[] {
  return arr(v).flatMap((x) => {
    if (!isObj(x)) return [];
    const kind = str(x["kind"]);
    const name = str(x["name"]);
    const metres = num(x["distanceM"]);
    if (kind === null || !NEARBY_OSM.includes(kind as AmenityKey) || name === null || name.trim() === "" || metres === null) return [];
    const at = pointOf(x["location"]);
    return [{ kind: kind as AmenityKey, name: name.trim(), metres, lat: at?.lat ?? null, lon: at?.lon ?? null }];
  });
}

/**
 * #901 D7 (today's `nearbyHtml` with kinds): "In der Nähe laut OpenStreetMap (Luftlinie, Erreichbarkeit nicht geprüft):
 * WC 120 m (Name)", each part linked to its own point at zoom 18 and classed by its kind (`nb-toilet`), which the
 * OpenStreetMap chips key on — never an amenity class (`am-`), so no publisher chip is satisfied by what is merely near.
 */
export function nearbyHtml(lang: Lang, v: unknown): string {
  const near = nearOf(v);
  if (near.length === 0) return "";
  const c = BLOCKS_COPY[lang].mw.amenity;
  const [before = "", after = ""] = c.nearRoad.split("{list}");
  const parts = near.map((n) => {
    // the name as a site name (#449): a German kind word ("WC Rastanlage 12") is no name on a translated page
    const own = facilityName(lang, n.name);
    const words = `${esc(`${c.words[n.kind]} ${String(Math.max(10, Math.round(n.metres / 10) * 10))} m`)}${own === null ? "" : ` (<span translate="no">${esc(own)}</span>)`}`;
    const p = mapPoint(n.lat, n.lon);
    return `<span class="nb-${n.kind.replaceAll("_", "-")}">${p === null ? words : String(osmMapLink({ kind: "point", ...p }, raw(words), 18))}</span>`;
  });
  return `<span class="pcard__sub pcard__near">${before === "" ? "" : esc(before)}${parts.join(esc(" · "))}${after === "" ? "" : esc(after)}</span>`;
}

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
 * Credited by its own family's line in the card's foot (`nearChargerFamilies`). Nothing when the answer names none (an
 * API before Release B, or no charging site in reach).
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

/** A site's publisher states lorry spaces (`capacityTruck`). */
const statesTruck = (x: Record<string, unknown>): boolean => (num(x["capacityTruck"]) ?? 0) > 0;
/** A site's publisher states any amenity, present or absent (`find_parking`'s `amenity_stated`). */
const statesAny = (x: Record<string, unknown>): boolean => isObj(x["amenities"]) && arr(x["amenities"]["present"]).length + arr(x["amenities"]["absent"]).length > 0;

/** D6's order: what drivers filter on first (#901), then the rest of the vocabulary in its own order. */
const CHIP_LEAD: readonly AmenityKey[] = ["toilet", "shower", "restaurant", "snack", "shop", "fuel", "charging", "security"];

/**
 * #901 D6/D7 (today's `motorwayAmenityChipsHtml` and `motorwayNearChipsHtml`): the publisher's chips — lorry spaces,
 * free now, then each amenity a listed site's own publisher states — with "k of n state an amenity"; and OpenStreetMap's
 * chips, a group of their own, one per kind a listed site has nearby, no count. CSS only (`site.css`,
 * `motorway-page.css`): a checked chip hides every row without its class. Nothing for a group no chip could keep a row in.
 */
export function parkingChipsHtml(lang: Lang, sites: readonly Record<string, unknown>[], free: (x: Record<string, unknown>) => boolean): string {
  const c = BLOCKS_COPY[lang].mw.amenity;
  const m = c.chips;
  const chip = (value: string, word: string): string => `<label class="chip"><input type="checkbox" value="${value}"> ${esc(word)}</label>`;
  const present = new Set(sites.flatMap((x) => (isObj(x["amenities"]) ? arr(x["amenities"]["present"]).filter((a): a is string => typeof a === "string") : [])));
  const order = [...CHIP_LEAD, ...(Object.keys(c.words) as AmenityKey[]).filter((a) => !CHIP_LEAD.includes(a))];
  const am = [
    ...(sites.some(statesTruck) ? [chip("truck", m.truck)] : []),
    ...(sites.some(free) ? [chip("free", m.free)] : []),
    ...order.filter((a) => present.has(a)).map((a) => chip(a, c.words[a])),
  ];
  const k = sites.filter(statesAny).length;
  const n = sites.length;
  const form = pluralRules(TAGS[lang]).select(n);
  const stated = (m.stated as Readonly<Record<string, Plural>>)[`n_${form}`] ?? m.stated.n_other;
  const amHtml = am.length === 0 ? "" : `<fieldset class="chips amchips"><legend>${esc(m.legend)}</legend>${am.join("")}<p>${esc(pluralWith(lang, stated, k, { k, n }))}</p></fieldset>`;
  const near = new Set(sites.flatMap((x) => nearOf(x["nearbyAmenities"]).map((o) => o.kind)));
  const kinds = NEARBY_OSM.filter((a) => near.has(a));
  const nbHtml = kinds.length === 0 ? "" : `<fieldset class="chips nbchips"><legend>${esc(m.nearLegend)}</legend>${kinds.map((a) => chip(a, c.words[a])).join("")}<p>${esc(m.nearHint)}</p></fieldset>`;
  return amHtml + nbHtml;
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
function readingHtml(lang: Lang, occ: unknown, now: Date): { readonly html: string; readonly free: boolean } {
  if (!isObj(occ)) return { html: "", free: false };
  const p = BLOCKS_COPY[lang].place.parking;
  const free = num(occ["free"]);
  const total = num(occ["total"]);
  const state = occ["state"];
  const words = readingWords(p, state, free, total);
  if (words === "") return { html: "", free: false };
  const at = str(occ["observedAt"]);
  const stand = at === null ? "" : ` (${fill(BLOCKS_COPY[lang].mw.page.stand, { t: berlinWhen(lang, new Date(at), now) })})`;
  return { html: esc(words + stand), free: free !== null && free > 0 && state !== "closed" && state !== "full" };
}

/** One operator's site: its kind, name, spaces and reading, the junction, its map link and its amenities. */
function parkingRow(lang: Lang, x: Record<string, unknown>, index: number, js: readonly LayerJunction[], now: Date): string {
  const p = BLOCKS_COPY[lang].place.parking;
  const kind = p.kind[PARKING_KIND[str(x["kind"]) ?? ""] ?? "other"];
  // the site's own name (#449): on a translated page its German kind word goes ("Rastplatz X" → "X"), the kind says it
  const name = facilityName(lang, str(x["name"]));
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
  const own = facilityName(lang, str(o["name"]));
  const street = [str(o["street"]), str(o["houseNumber"])].filter((t): t is string => t !== null).join(" ");
  const j = isObj(o["junction"]) ? (o["junction"] as unknown as LayerJunction) : null;
  const at = pointOf(o["location"]);
  const metres = num(o["distanceM"]);
  const addr = street === "" ? "" : ` <span class="pcard__addr">${nameHtml(street)}</span>`;
  const distance = metres === null ? "" : " · " + esc(distanceText(lang, metres));
  return `<li>${own === null ? esc(BLOCKS_COPY[lang].place.parking.kind.car_park) : nameHtml(own)}${addr} · ${atJunctionHtml(lang, j)}${distance}${mapPart(lang, at?.lat, at?.lon)}</li>`;
}

/** OpenStreetMap's car parks at the junctions (today's M12 block): its own list, its cap, its line and the ODbL offer. */
function osmParkingHtml(lang: Lang, carParks: BlockRead, rows: readonly Record<string, unknown>[]): string {
  const c = BLOCKS_COPY[lang].mw;
  const credits = creditsFor(lang, carParks, new Set(carParks.meta.attribution.map((a) => a.family)));
  return `<div class="pcard__osm"><p class="pcard__note"><strong>${esc(c.parking.osm)}</strong></p>${listMore(lang, rows.map((o) => osmParkingRow(lang, o)), CARD_FIRST, "pcard__list")}${credits}${offerHtml(lang)}</div>`;
}

/**
 * The parking card: the operators' sites in today's groups, then OpenStreetMap's car parks in a block of their own.
 * A listed site whose reading viafrei-api withholds behind the SID terms (`termsRequired`) stands without its figure, and
 * the card carries today's gate under the source lines (#707): the button, the terms, the road and those sites' ids.
 */
export function parkingCard(lang: Lang, road: string, parking: BlockRead | null, carParks: BlockRead | null, js: readonly LayerJunction[], now: Date, you: PageYou | null = null, retry?: CardRetry): string {
  const c = BLOCKS_COPY[lang].mw;
  const title = c.cards.kind.parking;
  // a read that failed with no copy held (null) is asked again by the browser when the page offers it (`retry`)
  if (parking === null) return cardHtml(lang, "parking", title, null, "", cardErrorHtml(lang, c.parking.error, retry), retry === undefined ? {} : { retry });
  if (!Array.isArray(parking.data)) return cardHtml(lang, "parking", title, null, freshHtml(lang, parking, now), `<p class="motorway__error">${esc(c.parking.error)}</p>`);
  const rowsAll = parking.data.filter(isObj);
  const all = rowsAll.filter((x) => shareAlikeOf(parking, x) === null);
  const saBlocks = shareAlikeDbs(parking, rowsAll).flatMap((db) => {
    const rs = rowsAll.filter((x) => shareAlikeOf(parking, x) === db);
    return rs.length === 0 ? [] : [{ db, html: shareAlikeBlockHtml(lang, parking, db, rs, now), n: rs.length }];
  });
  const sa = saBlocks.map((b) => b.html).join("");
  // every site is listed (prod 2026-12-15: a whole road's card stopped at 50 and sent the rest to a stretch): the card
  // pager folds the rows past its first, in road order around the person on a radius's render (`youReadsOf`)
  const listed = all;
  const ordered = ([0, 1, 2] as const).flatMap((g) => listed.filter((x) => groupOf(str(x["kind"]), str(x["name"])) === g));
  const rows = ordered.map((x) => parkingRow(lang, x, rowsAll.indexOf(x), js, now));
  const alongOf = you === null ? null : new Map(keptOf(you, "parking", ordered.map(rowRef("id"))).map((k) => [k.i, k.d] as const));
  const autohof = ordered.some((x) => groupOf(str(x["kind"]), str(x["name"])) === 0) ? `<p class="motorway__note">${esc(c.parking.autohofNote)}</p>` : "";
  const credits = ordered.length === 0 ? "" : creditsFor(lang, parking, creditedFamilies(parking, ordered));
  const gate = sidRoadGateHtml(lang, road, ordered.filter((x) => x["termsRequired"] === true).flatMap((x) => str(x["id"]) ?? []));
  // D7 (O3, O4): the OpenStreetMap line and the § 4.6 offer when a listed site names something OpenStreetMap maps near it
  const nearCredit = ordered.some((x) => nearOf(x["nearbyAmenities"]).length > 0) ? creditsFor(lang, parking, OSM_FAMILIES) : "";
  const nearsrc = nearCredit === "" ? "" : `<div class="pcard__nearsrc">${nearCredit}${offerHtml(lang)}</div>`;
  const chips = parkingChipsHtml(lang, ordered, (x) => readingHtml(lang, shownOccupancy(x), now).free && !parking.stale);
  // OpenStreetMap's car parks at the junctions (today's M12 block): its own list, its line and the ODbL offer
  const osmAll = carParks !== null && isObj(carParks.data) ? arr(carParks.data["carParks"]).filter(isObj) : [];
  const osmRows = osmAll;
  const osm = carParks === null || osmRows.length === 0 ? "" : osmParkingHtml(lang, carParks, osmRows);
  const n = rows.length + saBlocks.reduce((a, b) => a + b.n, 0) + (osm === "" ? 0 : osmRows.length);
  const list = you === null || alongOf === null ? listMore(lang, rows) : youListHtml(lang, you, rows.map((li, k) => ({ li, d: alongOf.get(k) ?? null })));
  const body = rows.length === 0 && osm === "" && sa === "" ? `<p class="motorway__none">${esc(c.parking.none)}</p>` : list;
  return cardHtml(lang, "parking", title, n, freshHtml(lang, parking, now), chips + (rows.length === 0 && (osm !== "" || sa !== "") ? "" : body) + autohof + credits + gate + nearsrc + sa + osm);
}

/**
 * M11 (today's `shareAlikeBlockHtml`): the share-alike parking databases the motorway read lists among its sites, each
 * held apart in a block of its own — its head, its rows, its own credit lines and its licence's sentence (the ODbL § 4.6
 * offer beside Trucklounge's rows, the CC BY-SA sentence and our adapter licence beside P+R NRW's) — never in the main
 * list, never counted by its chips. A family is one when the read's own credit row says share-alike. Two databases have
 * words of their own; any other stands under the name and the licence its credit line gives, each family a block.
 */
const SHARE_ALIKE_DB: Readonly<Record<string, "trucklounge" | "nrw_pr">> = { park_trucklounge_static: "trucklounge", park_trucklounge_dyn: "trucklounge", park_nrw_pr: "nrw_pr" };
const SHARE_ALIKE_NAMES = { trucklounge: { db: "Trucklounge Ecopark", lic: "ODbL 1.0" }, nrw_pr: { db: "P+R NRW", lic: "CC BY-SA" } } as const;

/** A row's share-alike database, when its family is one and the read credits that family as share-alike. */
function shareAlikeOf(r: BlockRead, x: Record<string, unknown>): string | null {
  const fam = str(x["sourceFamily"]) ?? "";
  return r.meta.attribution.some((a) => a.family === fam && a.shareAlike === true) ? (SHARE_ALIKE_DB[fam] ?? fam) : null;
}
/** The share-alike databases the rows come from: the two with words of their own first, then the others by their id. */
function shareAlikeDbs(r: BlockRead, rows: readonly Record<string, unknown>[]): readonly string[] {
  const all = new Set(rows.flatMap((x) => shareAlikeOf(r, x) ?? []));
  const own = Object.keys(SHARE_ALIKE_NAMES).filter((d) => all.has(d));
  return [...own, ...[...all].filter((d) => !own.includes(d)).sort((a, b) => (a < b ? -1 : 1))];
}
type OwnDb = keyof typeof SHARE_ALIKE_NAMES;
const isOwnDb = (db: string): db is OwnDb => Object.hasOwn(SHARE_ALIKE_NAMES, db);
/** What a database's block says of it: its name, its licence, its head, and which sentence that licence owes. */
function shareAlikeWords(lang: Lang, r: BlockRead, db: string): { readonly db: string; readonly lic: string; readonly head: string; readonly owes: "odbl" | "by-sa" | "line" } {
  const sa = BLOCKS_COPY[lang].mw.parking.sa;
  if (isOwnDb(db)) return { ...SHARE_ALIKE_NAMES[db], ...(db === "trucklounge" ? { head: sa.headTrucklounge, owes: "odbl" } : { head: sa.headNrwPr, owes: "by-sa" }) };
  const a = r.meta.attribution.find((x) => x.family === db);
  const lic = a?.licence ?? "";
  // any other share-alike licence: the credit line itself links its text
  return { db: a === undefined ? db : sourceNameOf(a), lic, head: sa.headOther, owes: /ODbL|Open Database Licen[cs]e/u.test(lic) ? "odbl" : /CC BY-SA/u.test(lic) ? "by-sa" : "line" };
}

/** One share-alike database's block: its rows with their own occupancy words (P+R NRW's never carried). */
function shareAlikeBlockHtml(lang: Lang, r: BlockRead, db: string, rows: readonly Record<string, unknown>[], now: Date): string {
  const c = BLOCKS_COPY[lang];
  const sa = c.mw.parking.sa;
  const p = c.place.parking;
  const items = rows.map((x) => {
    const kind = p.kind[PARKING_KIND[str(x["kind"]) ?? ""] ?? "other"];
    const name = facilityName(lang, str(x["name"]));
    const occ = isObj(x["occupancy"]) ? x["occupancy"] : null;
    const total = occ === null ? null : num(occ["total"]);
    const truck = num(x["capacityTruck"]);
    const reading = db === "nrw_pr" ? esc(c.place.sa.notCarried) : readingHtml(lang, occ, now).html || esc(sa.notHeld);
    const at = pointOf(x["location"]);
    const parts = [`<strong>${esc(kind)}</strong>`, name === null ? "" : nameHtml(name), total === null ? "" : esc(fill(p.spaces, { n: total })), truck === null || truck <= 0 ? "" : esc(fill(p.truck, { n: truck })), reading].filter((t) => t !== "");
    return `<li>${parts.join(" · ")}${mapPart(lang, at?.lat, at?.lon)}</li>`;
  });
  const own = shareAlikeWords(lang, r, db);
  const cls = isOwnDb(db) ? db : "other";
  const names = { db: nameHtml(own.db), lic: nameHtml(own.lic) };
  const head = own.head;
  const link = `<a href="${esc(pathFor("impressum", lang))}">${esc(c.mw.parking.offerLink)}</a>`;
  const licence =
    own.owes === "line"
      ? ""
      : own.owes === "odbl"
      ? `<p class="tile__licence">${fill(esc(sa.offer), { ...names, link })}</p>`
      : `<p class="tile__licence" lang="${lang}">${fill(esc(c.place.sa.adapter), names)} <a href="${esc(ADAPTER_LICENCE.url)}" rel="license noopener noreferrer">${esc(ADAPTER_LICENCE.name)}</a></p>`;
  // Trucklounge's readings are a feed of their own, with its own ODbL line; P+R NRW's rows never carry a reading
  const families = db === "nrw_pr" ? new Set(rows.map((x) => str(x["sourceFamily"]) ?? "")) : creditedFamilies(r, rows);
  return `<div class="pcard__osm pcard__sa pcard__sa--${cls}"><p class="pcard__note"><strong>${fill(esc(head), names)}</strong></p>${pagedRows(lang, items, '<ul class="pcard__list">', CARD_FIRST)}${creditsFor(lang, r, families)}${licence}</div>`;
}

/** The families the API credits OpenStreetMap's nearby objects under. */
const OSM_FAMILIES: ReadonlySet<string> = new Set(["osm"]);

/** A row's id (by the read's own key) and point, as `keptOf` reads them. */
const rowRef =
  (key: string) =>
  (x: Record<string, unknown>): { readonly id: string | null; readonly at: { readonly lat: number; readonly lon: number } | null } => ({ id: str(x[key]), at: pointOf(x["location"]) ?? null });

/**
 * A render for a radius (`PageYou`): the parking and charging reads keep exactly the rows the around answer lists, by
 * their ids (#901: the cards then count what the around block counts); OpenStreetMap's car parks, which the answer does
 * not name, by the answer's own rule. With no position the reads are as read.
 */
export function youReadsOf(you: PageYou | null, parking: BlockRead | null, carParks: BlockRead | null, charging: BlockRead | null): { readonly parking: BlockRead | null; readonly carParks: BlockRead | null; readonly charging: BlockRead | null } {
  if (you === null) return { parking, carParks, charging };
  const keep = (rows: readonly Record<string, unknown>[], kind: "parking" | "charging" | null, key: string): Record<string, unknown>[] => {
    const kept = new Set(keptOf(you, kind, rows.map(rowRef(key))).map((k) => k.i));
    return rows.filter((_, i) => kept.has(i));
  };
  const p = parking === null || !Array.isArray(parking.data) ? parking : { ...parking, data: keep(parking.data.filter(isObj), "parking", "id") };
  const cp = carParks === null || !isObj(carParks.data) || !Array.isArray(carParks.data["carParks"]) ? carParks : { ...carParks, data: { ...carParks.data, carParks: keep(carParks.data["carParks"].filter(isObj), null, "id") } };
  const ch = charging === null || !isObj(charging.data) || !Array.isArray(charging.data["sites"]) ? charging : { ...charging, data: { ...charging.data, sites: keep(charging.data["sites"].filter(isObj), "charging", "siteId") } };
  return { parking: p, carParks: cp, charging: ch };
}

/**
 * The layer reads of a page rendered for a stretch (an exit page's one junction, or the address's from/to): only the
 * rows whose nearest junction lies inside it (today's `inStretch`, #901's one rule); unchanged for the whole road.
 */
export function stretchReadsOf(
  ids: ReadonlySet<string> | null,
  js: readonly (LayerJunction & { readonly id: string })[],
  parking: BlockRead | null,
  carParks: BlockRead | null,
  charging: BlockRead | null,
): { readonly parking: BlockRead | null; readonly carParks: BlockRead | null; readonly charging: BlockRead | null } {
  if (ids === null || js.length === 0) return { parking, carParks, charging };
  const inside = (x: Record<string, unknown>): boolean => {
    const j = nearestJunction(js, pointOf(x["location"]));
    return j !== null && ids.has(j.id);
  };
  const p = parking === null || !Array.isArray(parking.data) ? parking : { ...parking, data: parking.data.filter(isObj).filter(inside) };
  const cp = carParks === null || !isObj(carParks.data) || !Array.isArray(carParks.data["carParks"]) ? carParks : { ...carParks, data: { ...carParks.data, carParks: carParks.data["carParks"].filter(isObj).filter(inside) } };
  const ch = charging === null || !isObj(charging.data) || !Array.isArray(charging.data["sites"]) ? charging : { ...charging, data: { ...charging.data, sites: charging.data["sites"].filter(isObj).filter(inside) } };
  return { parking: p, carParks: cp, charging: ch };
}

/** The free lorry space today's assistant example names: a lorry park or rest area with the most free spaces, fresh. */
export function truckSpaceOf(parking: BlockRead | null, js: readonly LayerJunction[]): { readonly name: string | null; readonly junction: LayerJunction | null; readonly free: number; readonly at: Date; readonly families: ReadonlySet<string> } | null {
  if (parking === null || parking.stale || !Array.isArray(parking.data)) return null;
  const rows = parking.data.filter(isObj).flatMap((x) => {
    const occ = isObj(x["occupancy"]) ? x["occupancy"] : null;
    const free = occ === null ? null : num(occ["free"]);
    const at = occ === null ? null : str(occ["observedAt"]);
    if (groupOf(str(x["kind"]), str(x["name"])) === 2 || free === null || free <= 0 || at === null || occ?.["state"] === "closed" || x["termsRequired"] === true) return [];
    return [{ name: str(x["name"]), junction: nearestJunction(js, pointOf(x["location"])), free, at: new Date(at), x }];
  });
  const best = [...rows].sort((a, b) => b.free - a.free)[0];
  if (best === undefined) return null;
  const { x, ...space } = best;
  return { ...space, families: creditedFamilies(parking, [x]) };
}

// ---------------------------------------------------------------------------
// Charging
// ---------------------------------------------------------------------------

/** A site of `listMotorwayCharging` as the shared charging block reads one: its points by the answer's own tally. */
export function chargingSiteOf(v: Record<string, unknown>): Site | null {
  const id = str(v["siteId"]);
  const family = str(v["sourceFamily"]);
  if (id === null || family === null) return null;
  const a = isObj(v["address"]) ? v["address"] : {};
  const at = pointOf(v["location"]);
  const st = isObj(v["status"]) ? v["status"] : null;
  const total = num(v["points"]) ?? num(st?.["total"]) ?? 0;
  const maxKw = num(v["maxPowerKw"]);
  const seen = str(st?.["observedAt"]);
  const when = seen === null ? null : new Date(seen);
  const counts: readonly [PointState, number][] = st === null ? [] : [["available", num(st["free"]) ?? 0], ["occupied", num(st["occupied"]) ?? 0], ["out_of_order", num(st["outOfOrder"]) ?? 0], ["stale", num(st["stale"]) ?? 0]];
  const published: Point[] = counts.flatMap(([state, n]) => Array.from({ length: n }, (): Point => ({ state, at: when, maxKw, plugs: [], published: true, prices: null })));
  const rest: Point[] = Array.from({ length: Math.max(0, total - published.length) }, (): Point => ({ state: "unknown", at: null, maxKw, plugs: [], published: st !== null, prices: null }));
  const last = str(v["lastPublishedAt"]);
  return {
    id,
    slug: null,
    name: str(v["name"]),
    operator: str(v["operator"]),
    lat: at?.lat ?? null,
    lon: at?.lon ?? null,
    street: str(a["street"]),
    number: str(a["number"]),
    postcode: str(a["postcode"]),
    city: str(a["city"]),
    points: [...published, ...rest],
    family,
    bay: null,
    ended: v["sourceEnded"] === true ? { lastBodyAt: last === null ? null : new Date(last) } : null,
    // `listMotorwayCharging` does not state it
    published: null,
  };
}

/** The charging card: the read's time, each site the shared block with its junction, the free ones first over the cap. */
/** How far from a junction or service area a charger is "at" it: the radius the filter's lines name (the main app's `CHARGING_ANCHOR_M`). */
export const MOTORWAY_CHARGING_ANCHOR_M = 600;

/**
 * #1081 on a road (prod 0.11.7's motorway charging card): the filter bar over the road's chargers. `circle` is the
 * road's unfiltered read when a choice narrowed the card's own (null: the card's read is the circle).
 */
export type MotorwayChargingBar = { readonly filter: ChargingFilter; readonly circle: BlockRead | null };

/**
 * The road's chargers as the filter bar reads a site (`chargingViewOf`, the charging-options shape): the road's answer
 * states each site's points, their most power and the status counts, so every point carries that power and a state
 * from the counts; it names the site's plugs (`plugs`, not each point's), so every point carries them and the bar
 * offers the plug boxes the road's sites hold.
 */
function barRowOf(x: Readonly<Record<string, unknown>>): Readonly<Record<string, unknown>> {
  const st = isObj(x["status"]) ? x["status"] : null;
  const total = num(x["points"]) ?? num(st?.["total"]) ?? 0;
  const observedAt = str(st?.["observedAt"]);
  const stale = st?.["stale"] === true;
  const states: string[] = st === null ? [] : [
    ...Array<string>(num(st["free"]) ?? 0).fill(stale ? "stale" : "available"),
    ...Array<string>(num(st["occupied"]) ?? 0).fill(stale ? "stale" : "occupied"),
    ...Array<string>(num(st["outOfOrder"]) ?? 0).fill(stale ? "stale" : "out_of_order"),
  ];
  const connectors = arr(x["plugs"]).flatMap((p) => (typeof p === "string" ? [{ type: p }] : []));
  const chargePoints = Array.from({ length: Math.max(total, states.length) }, (_, k) => ({
    maxPowerKw: num(x["maxPowerKw"]),
    connectors,
    availability: states[k] === undefined ? null : { state: states[k], observedAt },
  }));
  return { operator: x["operator"] ?? null, chargePoints };
}

/** `road`: the whole road's junctions, for the longest stretch without a fast charger; null on a stretch's, an exit's or a position's page. */
export function chargingCard(lang: Lang, r: BlockRead | null, now: Date, you: PageYou | null = null, bar?: MotorwayChargingBar, retry?: CardRetry, road: readonly RoadJunction[] | null = null): string {
  const c = BLOCKS_COPY[lang].mw;
  const title = c.cards.kind.charging;
  if (r === null) return cardHtml(lang, "charging", title, null, "", cardErrorHtml(lang, c.charging.error, retry), retry === undefined ? {} : { retry });
  if (!isObj(r.data) || !Array.isArray(r.data["sites"])) return cardHtml(lang, "charging", title, null, freshHtml(lang, r, now), `<p class="motorway__error">${esc(c.charging.error)}</p>`);
  const all = r.data["sites"].filter(isObj).flatMap((x, i) => {
    const s = chargingSiteOf(x);
    return s === null ? [] : [{ s, x, i }];
  });
  // every site is listed (prod 2026-12-15: a whole road's card stopped at 40 of 221), the card pager folding the rest
  const shown = all;
  const circle = bar === undefined ? null : (bar.circle ?? r);
  const view = bar === undefined || circle === null || !isObj(circle.data) ? null : chargingViewOf(arr(circle.data["sites"]).filter(isObj).map(barRowOf), bar.filter, MOTORWAY_CHARGING_ANCHOR_M);
  // the bar submits to this page (the filtered page is a person's choice, kept by nobody), over the road's read note
  const barHtml = view === null ? "" : chargingFilterBarHtml(lang, view, "mwk-charging") + chargingFilterSummaryHtml(lang, view, now);
  const lead = `${barHtml}<p class="motorway__note">${esc(fill(c.charging.read, { t: berlinWhen(lang, atOf(r), now) }))}</p>`;
  if (shown.length === 0) {
    const none = view !== null && isChargingFiltered(view.filter) ? chargingNoMatchHtml(lang, view, "mwk-charging") : `<p class="motorway__none">${esc(c.charging.none)}</p>`;
    return cardHtml(lang, "charging", title, 0, freshHtml(lang, r, now), `${lead}${none}`);
  }
  const rows = shown.map(({ s, x, i }) => {
    const j = isObj(x["junction"]) ? (x["junction"] as unknown as LayerJunction) : null;
    return `<li id="mw-ch${String(i)}">${chargingBlockHtml(lang, s, now, atJunctionHtml(lang, j) + mapPart(lang, s.lat, s.lon))}</li>`;
  });
  const unknown = shown.some(({ s }) => s.ended === null && s.points.some((p) => p.state === "unknown")) ? `<p class="motorway__note">${esc(BLOCKS_COPY[lang].place.charging.unknownNote)}</p>` : "";
  const families = new Set(shown.flatMap(({ s, x }) => [s.family, ...arr(x["alsoFamilies"]).filter((f): f is string => typeof f === "string")]));
  // over every site of the road alone: a filtered list says neither the longest stretch nor "none"
  const gap = road === null || you !== null || (bar !== undefined && isChargingFiltered(bar.filter)) ? "" : chargingGapHtml(lang, road, shown.map(({ x }) => x));
  const alongOf = you === null ? null : new Map(keptOf(you, "charging", shown.map(({ x }) => x).map(rowRef("siteId"))).map((k) => [k.i, k.d] as const));
  const list = you === null || alongOf === null ? listMore(lang, rows) : youListHtml(lang, you, rows.map((li, k) => ({ li, d: alongOf.get(k) ?? null })));
  return cardHtml(lang, "charging", title, rows.length, freshHtml(lang, r, now), lead + list + gap, { foot: unknown + creditsFor(lang, r, families) });
}

/** Today's fast charger: at least this power, kW (its `FAST_KW`). */
export const FAST_KW = 150;

/** The fast chargers today's assistant example names: how many, the most powerful one (first in road order on a tie), and the sources of every site counted. */
export function fastChargingOf(r: BlockRead | null): { readonly n: number; readonly label: string; readonly junction: LayerJunction | null; readonly maxKw: number; readonly families: ReadonlySet<string> } | null {
  if (r === null || !isObj(r.data)) return null;
  const fast = arr(r.data["sites"])
    .filter(isObj)
    .filter((x) => (num(x["maxPowerKw"]) ?? 0) >= FAST_KW);
  const first = [...fast].sort((a, b) => (num(b["maxPowerKw"]) ?? 0) - (num(a["maxPowerKw"]) ?? 0))[0];
  if (first === undefined) return null;
  const address = isObj(first["address"]) ? [str(first["address"]["street"]), str(first["address"]["city"])].filter((t) => t !== null).join(", ") : "";
  const label = str(first["name"]) ?? str(first["operator"]) ?? address;
  return { n: fast.length, label, junction: isObj(first["junction"]) ? (first["junction"] as unknown as LayerJunction) : null, maxKw: num(first["maxPowerKw"]) ?? 0, families: new Set(fast.flatMap((x) => str(x["sourceFamily"]) ?? [])) };
}

// ---------------------------------------------------------------------------
// Speed enforcement
// ---------------------------------------------------------------------------

/** One row as the place card says it (kind, place, what it checks, the limits), then the junction's name. */
function speedRow(lang: Lang, x: Record<string, unknown>, page: string | null = null): string {
  const s = BLOCKS_COPY[lang].place.speed;
  const kind = str(x["kind"]);
  const enforces = str(x["enforces"]);
  const where = str(x["locationLabel"]) ?? str(x["street"]);
  const limit = num(x["limitKmh"]);
  const lorry = num(x["lorryLimitKmh"]);
  const at = pointOf(x["location"]);
  const j = isObj(x["junction"]) ? str(x["junction"]["name"]) : null;
  const parts = [
    kind !== null && kind in s.kinds ? `<strong>${esc(s.kinds[kind as keyof typeof s.kinds])}</strong>` : "",
    where === null ? esc(s.unnamed) : nameHtml(where),
    enforces !== null && enforces in s.enforces ? esc(s.enforces[enforces as keyof typeof s.enforces]) : "",
    limit === null ? "" : esc(`${String(limit)} km/h`),
    lorry === null ? "" : esc(`${s.hgv} ${String(lorry)} km/h`),
    ...speedFactsHtml(lang, x, page),
  ].filter((t) => t !== "");
  const junction = j === null ? "" : " · " + nameHtml(j);
  return `<li>${parts.join(" · ")}${mapPart(lang, at?.lat, at?.lon)}${junction}</li>`;
}

/** Each source's data date (today's `standText`), once per date the rows state. */
function datesHtml(lang: Lang, rows: readonly Record<string, unknown>[]): string {
  // code-unit order, as a bare sort() orders: ISO dates in the order they are read
  const dates = [...new Set(rows.map((x) => str(x["dataAsOf"])).filter((d): d is string => d !== null))].sort((a, b) => Number(a > b) - Number(a < b));
  return dates.map((d) => `<p class="pcard__note">${esc(fill(BLOCKS_COPY[lang].mw.panels.dataDate, { d: berlinWhen(lang, new Date(d.slice(0, 10) + "T12:00:00Z"), new Date(0)) }))}</p>`).join("");
}

/** The speed-enforcement card, or "" when nothing is published along the road (never "free of checks"). */
export function speedCard(lang: Lang, r: BlockRead | null, now: Date): string {
  if (r === null || r.stale || !isObj(r.data)) return "";
  const listed = arr(r.data["official"]).filter(isObj);
  const official = speedRowsOn(listed, now);
  const osmAll = arr(r.data["osm"]).filter(isObj);
  if (official.length === 0 && osmAll.length === 0) return "";
  const c = BLOCKS_COPY[lang];
  const osmTotal = Math.max(num(r.data["osmTotal"]) ?? 0, osmAll.length);
  const more = Math.max(0, (num(r.data["officialTotal"]) ?? listed.length) - listed.length);
  // every OpenStreetMap row the card counts is listed (prod 2026-12-15: A3 counted 30, listed 20), the long list folded
  const osmRows = osmAll;
  const fam = (rows: readonly Record<string, unknown>[]): Set<string> => new Set(rows.map((x) => str(x["sourceFamily"]) ?? ""));
  // review of #200: the page asks every location the API gives (`MOTORWAY_SPEED_ROWS`, its most); a corridor holding more
  // says so in words (the source's batch, the rest not listed), never a bare "+N"
  const plus = (n: number, given: number): string => (n > 0 ? `<p class="pcard__note">${esc(fill(c.mw.panels.speedMore, { n, m: given }))}</p>` : "");
  const pageOf = ownPageOf(official);
  const officialPart = official.length === 0 ? "" : listMore(lang, official.map((x) => speedRow(lang, x, pageOf(x)))) + speedNotesHtml(lang, official) + plus(more, listed.length) + datesHtml(lang, official) + creditsFor(lang, r, fam(official));
  const osmList = listMore(lang, osmRows.map((x) => speedRow(lang, x)), CARD_FIRST, "pcard__list");
  const osm = osmRows.length === 0 ? "" : `<div class="pcard__osm">${osmList}${plus(osmTotal - osmRows.length, osmRows.length)}${creditsFor(lang, r, fam(osmRows))}${offerHtml(lang)}</div>`;
  return cardHtml(lang, "speed", c.mw.cards.kind.speed, official.length + osmAll.length, freshHtml(lang, r, now), `<p class="pcard__note">${esc(c.place.speed.notice).replace("OLG Karlsruhe", () => nameHtml("OLG Karlsruhe"))}</p>${officialPart}${osm}`);
}

// ---------------------------------------------------------------------------
// Fuel
// ---------------------------------------------------------------------------

/**
 * The fuel card as today's page writes it: the no-script sentence and the slots the layout's one script fills from the
 * person-gated fragment when the card comes into a person's view. No price, no station and no fuel source in this HTML.
 */
export function fuelCard(lang: Lang): string {
  const c = BLOCKS_COPY[lang].mw;
  const fresh = `<span class="fresh fresh--reference">${freshIcon("reference")}<span class="fresh__w">${esc(c.panels.onAsk)}</span></span>`;
  const body =
    `<p class="motorway__note motorway__nojs">${esc(c.fuel.noScript)}</p>` +
    `<p class="motorway__fuelloading" hidden>${esc(c.fuel.loading)}</p><p class="motorway__fuelfailed" hidden>${esc(c.fuel.failed)}</p>` +
    `<div class="motorway__fuelout" aria-live="polite"></div>`;
  return cardHtml(lang, "fuel", c.cards.kind.fuel, null, fresh, body, { cls: "motorway__fuel vf-noclarity", nosnippet: true });
}


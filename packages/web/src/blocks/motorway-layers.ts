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
import { esc } from "@viafrei/design";
import type { Lang } from "../site/pages.js";
import { pathFor } from "../site/pages.js";
import type { Attribution } from "../home/germany-now.js";
import { creditLine } from "../home/tiles-render.js";
import { atOf, berlinWhen, contextOf, sourcesFoot, speedRowsOn, type BlockRead } from "./common.js";
import { BLOCKS_COPY, fill } from "./copy.js";
import { chargingBlockHtml, type Point, type PointState, type Site } from "./charging-page.js";
import { mapPart } from "./map-app.js";
import { distanceText } from "./place-fuel.js";
import { cardHtml, freshHtml, listHtml } from "./motorway-card.js";
import { sidRoadGateHtml } from "../lib/sid.js";
import { keptOf, youListHtml, type PageYou } from "./motorway-you.js";

/** A junction of the road (`listMotorways`), the one an API row names or the nearest to it. */
export type LayerJunction = { readonly number: string | null; readonly name: string; readonly lat: number; readonly lon: number };

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const arr = (v: unknown): readonly unknown[] => (Array.isArray(v) ? v : []);
const str = (v: unknown): string | null => (typeof v === "string" && v.trim() !== "" ? v : null);
const num = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? v : null);
const nameHtml = (n: string): string => `<span translate="no">${esc(n)}</span>`;
const pointOf = (v: unknown): { readonly lat: number; readonly lon: number } | null => (isObj(v) && num(v["lat"]) !== null && num(v["lon"]) !== null ? { lat: v["lat"] as number, lon: v["lon"] as number } : null);

/** The most rows a list shows before the rest folds behind "Show all N" (today's `CARD_FIRST`, the card page size). */
export const CARD_FIRST = 12;
/** The charging sites a whole road's card lists (today's `CHARGING_SHOWN`). */
export const CHARGING_SHOWN = 40;
/** The parking sites a whole road's card lists (today's `PARKING_SHOWN`). */
export const PARKING_SHOWN = 50;
/** OpenStreetMap's car parks a whole road's card lists (today's `OSM_PARKING_SHOWN`). */
export const OSM_PARKING_SHOWN = 24;
/** OpenStreetMap's speed cameras listed in the card's block (today's `MOTORWAY_SPEED_OSM_SHOWN`). */
export const SPEED_OSM_SHOWN = 20;

/** Today's `listWithMore`: the first rows, the rest behind a `<details>` that opens with no script. */
export function listMore(lang: Lang, lis: readonly string[], first = CARD_FIRST): string {
  if (lis.length <= first + 1) return listHtml(lis);
  return `${listHtml(lis.slice(0, first))}<details class="pcard__more mwk__more"><summary class="pcard__moresum">${esc(fill(BLOCKS_COPY[lang].mw.cards.showAll, { n: lis.length }))}</summary><div class="pcard__morebody">${listHtml(lis.slice(first))}</div></details>`;
}

/** The junction nearest a point (a parking row names none): the road's own junction list, flat-earth distance. */
export function nearestJunction(js: readonly LayerJunction[], at: { readonly lat: number; readonly lon: number } | null): LayerJunction | null {
  if (at === null) return null;
  const k = Math.cos((at.lat * Math.PI) / 180);
  let best: LayerJunction | null = null;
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
  return j === null ? esc(c.along) : esc(fill(c.at, { junction: "\u0000" })).replace("\u0000", nameHtml(j.name));
}

/** The answer's credit lines for the families of the rows shown, each family once. */
export function creditsFor(lang: Lang, r: BlockRead, families: ReadonlySet<string>): string {
  const ctx = contextOf(lang, r);
  const lines = r.meta.attribution.filter((a, i, all) => families.has(a.family) && all.findIndex((b) => b.family === a.family) === i).map((a: Attribution) => creditLine(ctx, a));
  return lines.length === 0 ? "" : sourcesFoot(lang, lines.join(""));
}

/** The ODbL offer under a block of OpenStreetMap rows (today's `odbl.offer`, the Impressum linked). */
export function offerHtml(lang: Lang): string {
  const c = BLOCKS_COPY[lang].mw.parking;
  const link = `<a href="${esc(pathFor("impressum", lang))}">${esc(c.offerLink)}</a>`;
  return `<p class="tile__licence">${esc(fill(c.offer, { link: "\u0000" })).replace("\u0000", link)}</p>`;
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
  const name = str(x["name"]);
  const occ = isObj(x["occupancy"]) ? x["occupancy"] : null;
  const total = occ === null ? null : num(occ["total"]);
  const reading = readingHtml(lang, occ, now);
  const readingPart = reading.free ? `<span class="pk-free">${reading.html}</span>` : reading.html;
  const at = pointOf(x["location"]);
  const parts = [`<strong>${esc(kind)}</strong>`, name === null ? "" : nameHtml(name), total === null ? "" : esc(fill(p.spaces, { n: total })), readingPart, atJunctionHtml(lang, nearestJunction(js, at))].filter((t) => t !== "");
  return `<li id="mw-pk${String(index)}">${parts.join(" · ")}${mapPart(lang, at?.lat, at?.lon)}${amenityHtml(lang, x["amenities"])}</li>`;
}

/** One of OpenStreetMap's car parks: its name, its address, the junction, the distance, its map link. */
function osmParkingRow(lang: Lang, o: Record<string, unknown>): string {
  const name = str(o["name"]) ?? "";
  const street = [str(o["street"]), str(o["houseNumber"])].filter((t): t is string => t !== null).join(" ");
  const j = isObj(o["junction"]) ? (o["junction"] as unknown as LayerJunction) : null;
  const at = pointOf(o["location"]);
  const metres = num(o["distanceM"]);
  const addr = street === "" ? "" : ` <span class="pcard__addr">${nameHtml(street)}</span>`;
  const distance = metres === null ? "" : " · " + esc(distanceText(lang, metres));
  return `<li>${nameHtml(name)}${addr} · ${atJunctionHtml(lang, j)}${distance}${mapPart(lang, at?.lat, at?.lon)}</li>`;
}

/** OpenStreetMap's car parks at the junctions (today's M12 block): its own list, its cap, its line and the ODbL offer. */
function osmParkingHtml(lang: Lang, carParks: BlockRead, rows: readonly Record<string, unknown>[], total: number): string {
  const c = BLOCKS_COPY[lang].mw;
  const list = rows.map((o) => osmParkingRow(lang, o)).join("");
  const cap = rows.length < total ? `<p class="motorway__more">${esc(fill(c.parking.osmCap, { n: rows.length, m: total }))}</p>` : "";
  const credits = creditsFor(lang, carParks, new Set(carParks.meta.attribution.map((a) => a.family)));
  return `<div class="pcard__osm"><p class="pcard__note"><strong>${esc(c.parking.osm)}</strong></p><ul class="pcard__list">${list}</ul>${cap}${credits}${offerHtml(lang)}</div>`;
}

/**
 * The parking card: the operators' sites in today's groups, then OpenStreetMap's car parks in a block of their own.
 * A listed site whose reading viafrei-api withholds behind the SID terms (`termsRequired`) stands without its figure, and
 * the card carries today's gate under the source lines (#707): the button, the terms, the road and those sites' ids.
 */
export function parkingCard(lang: Lang, road: string, parking: BlockRead | null, carParks: BlockRead | null, js: readonly LayerJunction[], now: Date, you: PageYou | null = null): string {
  const c = BLOCKS_COPY[lang].mw;
  const title = c.cards.kind.parking;
  if (parking === null || !Array.isArray(parking.data)) return cardHtml(lang, "parking", title, null, parking === null ? "" : freshHtml(lang, parking, now), `<p class="motorway__error">${esc(c.parking.error)}</p>`);
  const all = parking.data.filter(isObj);
  // a radius's rows (`youReadsOf`) are all listed, in road order around the person; the cap is a whole road's
  const listed = you === null ? all.slice(0, PARKING_SHOWN) : all;
  const ordered = ([0, 1, 2] as const).flatMap((g) => listed.filter((x) => groupOf(str(x["kind"]), str(x["name"])) === g));
  const rows = ordered.map((x) => parkingRow(lang, x, all.indexOf(x), js, now));
  const alongOf = you === null ? null : new Map(keptOf(you, "parking", ordered.map(rowRef("id"))).map((k) => [k.i, k.d] as const));
  const autohof = ordered.some((x) => groupOf(str(x["kind"]), str(x["name"])) === 0) ? `<p class="motorway__note">${esc(c.parking.autohofNote)}</p>` : "";
  const cap = listed.length < all.length ? `<p class="motorway__more">${esc(fill(c.parking.cap, { n: listed.length, m: all.length }))}</p>` : "";
  const credits = ordered.length === 0 ? "" : creditsFor(lang, parking, new Set(ordered.map((x) => str(x["sourceFamily"]) ?? "")));
  const gate = sidRoadGateHtml(lang, road, ordered.filter((x) => x["termsRequired"] === true).flatMap((x) => str(x["id"]) ?? []));
  // OpenStreetMap's car parks at the junctions (today's M12 block): its own list, its line and the ODbL offer
  const osmAll = carParks !== null && isObj(carParks.data) ? arr(carParks.data["carParks"]).filter(isObj) : [];
  const osmRows = you === null ? osmAll.slice(0, OSM_PARKING_SHOWN) : osmAll;
  const osm = carParks === null || osmRows.length === 0 ? "" : osmParkingHtml(lang, carParks, osmRows, osmAll.length);
  const n = rows.length + (osm === "" ? 0 : osmRows.length);
  const list = you === null || alongOf === null ? listMore(lang, rows) : youListHtml(lang, you, rows.map((li, k) => ({ li, d: alongOf.get(k) ?? null })));
  const body = rows.length === 0 && osm === "" ? `<p class="motorway__none">${esc(c.parking.none)}</p>` : list;
  return cardHtml(lang, "parking", title, n, freshHtml(lang, parking, now), (rows.length === 0 && osm !== "" ? "" : body) + autohof + cap + credits + gate + osm);
}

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

/** The free lorry space today's assistant example names: a lorry park or rest area with the most free spaces, fresh. */
export function truckSpaceOf(parking: BlockRead | null, js: readonly LayerJunction[]): { readonly name: string | null; readonly junction: LayerJunction | null; readonly free: number; readonly at: Date; readonly family: string } | null {
  if (parking === null || parking.stale || !Array.isArray(parking.data)) return null;
  const rows = parking.data.filter(isObj).flatMap((x) => {
    const occ = isObj(x["occupancy"]) ? x["occupancy"] : null;
    const free = occ === null ? null : num(occ["free"]);
    const at = occ === null ? null : str(occ["observedAt"]);
    if (groupOf(str(x["kind"]), str(x["name"])) === 2 || free === null || free <= 0 || at === null || occ?.["state"] === "closed" || x["termsRequired"] === true) return [];
    return [{ name: str(x["name"]), junction: nearestJunction(js, pointOf(x["location"])), free, at: new Date(at), family: str(x["sourceFamily"]) ?? "" }];
  });
  return [...rows].sort((a, b) => b.free - a.free)[0] ?? null;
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
  const published: Point[] = counts.flatMap(([state, n]) => Array.from({ length: n }, (): Point => ({ state, at: when, maxKw, plugs: [], published: true })));
  const rest: Point[] = Array.from({ length: Math.max(0, total - published.length) }, (): Point => ({ state: "unknown", at: null, maxKw, plugs: [], published: st !== null }));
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
  };
}

/** The charging card: the read's time, each site the shared block with its junction, the free ones first over the cap. */
export function chargingCard(lang: Lang, r: BlockRead | null, now: Date, you: PageYou | null = null): string {
  const c = BLOCKS_COPY[lang].mw;
  const title = c.cards.kind.charging;
  if (r === null || !isObj(r.data) || !Array.isArray(r.data["sites"])) return cardHtml(lang, "charging", title, null, r === null ? "" : freshHtml(lang, r, now), `<p class="motorway__error">${esc(c.charging.error)}</p>`);
  const all = r.data["sites"].filter(isObj).flatMap((x, i) => {
    const s = chargingSiteOf(x);
    return s === null ? [] : [{ s, x, i }];
  });
  const free = (s: Site): number => Number(s.points.some((p) => p.state === "available"));
  const kept = new Set(you === null && all.length > CHARGING_SHOWN ? [...all].sort((a, b) => free(b.s) - free(a.s)).slice(0, CHARGING_SHOWN) : all);
  const shown = all.filter((x) => kept.has(x));
  const lead = `<p class="motorway__note">${esc(fill(c.charging.read, { t: berlinWhen(lang, atOf(r), now) }))}</p>`;
  if (shown.length === 0) return cardHtml(lang, "charging", title, 0, freshHtml(lang, r, now), `${lead}<p class="motorway__none">${esc(c.charging.none)}</p>`);
  const rows = shown.map(({ s, x, i }) => {
    const j = isObj(x["junction"]) ? (x["junction"] as unknown as LayerJunction) : null;
    return `<li id="mw-ch${String(i)}">${chargingBlockHtml(lang, s, now, atJunctionHtml(lang, j) + mapPart(lang, s.lat, s.lon))}</li>`;
  });
  const unknown = shown.some(({ s }) => s.ended === null && s.points.some((p) => p.state === "unknown")) ? `<p class="motorway__note">${esc(BLOCKS_COPY[lang].place.charging.unknownNote)}</p>` : "";
  const cap = shown.length < all.length ? `<p class="motorway__more">${esc(fill(c.charging.cap, { n: shown.length, m: all.length }))}</p>` : "";
  const families = new Set(shown.flatMap(({ s, x }) => [s.family, ...arr(x["alsoFamilies"]).filter((f): f is string => typeof f === "string")]));
  const alongOf = you === null ? null : new Map(keptOf(you, "charging", shown.map(({ x }) => x).map(rowRef("siteId"))).map((k) => [k.i, k.d] as const));
  const list = you === null || alongOf === null ? listMore(lang, rows) : youListHtml(lang, you, rows.map((li, k) => ({ li, d: alongOf.get(k) ?? null })));
  return cardHtml(lang, "charging", title, rows.length, freshHtml(lang, r, now), lead + list, { foot: cap + unknown + creditsFor(lang, r, families) });
}

/** Today's fast charger: at least this power, kW (its `FAST_KW`). */
export const FAST_KW = 150;

/** The fast chargers today's assistant example names: how many, and the most powerful one (first in road order on a tie). */
export function fastChargingOf(r: BlockRead | null): { readonly n: number; readonly label: string; readonly junction: LayerJunction | null; readonly maxKw: number; readonly family: string } | null {
  if (r === null || !isObj(r.data)) return null;
  const fast = arr(r.data["sites"])
    .filter(isObj)
    .filter((x) => (num(x["maxPowerKw"]) ?? 0) >= FAST_KW);
  const first = [...fast].sort((a, b) => (num(b["maxPowerKw"]) ?? 0) - (num(a["maxPowerKw"]) ?? 0))[0];
  if (first === undefined) return null;
  const address = isObj(first["address"]) ? [str(first["address"]["street"]), str(first["address"]["city"])].filter((t) => t !== null).join(", ") : "";
  const label = str(first["name"]) ?? str(first["operator"]) ?? address;
  return { n: fast.length, label, junction: isObj(first["junction"]) ? (first["junction"] as unknown as LayerJunction) : null, maxKw: num(first["maxPowerKw"]) ?? 0, family: str(first["sourceFamily"]) ?? "" };
}

// ---------------------------------------------------------------------------
// Speed enforcement
// ---------------------------------------------------------------------------

/** One row as the place card says it (kind, place, what it checks, the limits), then the junction's name. */
function speedRow(lang: Lang, x: Record<string, unknown>): string {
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
  const osmRows = osmAll.slice(0, SPEED_OSM_SHOWN);
  const fam = (rows: readonly Record<string, unknown>[]): Set<string> => new Set(rows.map((x) => str(x["sourceFamily"]) ?? ""));
  const plus = (n: number): string => (n > 0 ? `<p class="pcard__note">+${String(n)}</p>` : "");
  const officialPart = official.length === 0 ? "" : listMore(lang, official.map((x) => speedRow(lang, x))) + plus(more) + datesHtml(lang, official) + creditsFor(lang, r, fam(official));
  const osmList = osmRows.map((x) => speedRow(lang, x)).join("");
  const osm = osmRows.length === 0 ? "" : `<div class="pcard__osm"><ul class="pcard__list">${osmList}</ul>${plus(osmTotal - osmRows.length)}${creditsFor(lang, r, fam(osmRows))}${offerHtml(lang)}</div>`;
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
  const fresh = `<span class="fresh fresh--reference"><span class="fresh__w">${esc(c.panels.onAsk)}</span></span>`;
  const body =
    `<p class="motorway__note motorway__nojs">${esc(c.fuel.noScript)}</p>` +
    `<p class="motorway__fuelloading" hidden>${esc(c.fuel.loading)}</p><p class="motorway__fuelfailed" hidden>${esc(c.fuel.failed)}</p>` +
    `<div class="motorway__fuelout" aria-live="polite"></div>`;
  return cardHtml(lang, "fuel", c.cards.kind.fuel, null, fresh, body, { cls: "motorway__fuel vf-noclarity", nosnippet: true });
}


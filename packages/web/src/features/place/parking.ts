/**
 * The card of the car parks. After its main list stand blocks of their own, each under its own credit: the share-alike
 * park-and-ride rows, OpenStreetMap's car parks, the bays for badge holders, the city's coach places and on-street bays.
 */
import { type BlockRead, staleHtml } from "../../blocks/common.js";
import { BLOCKS_COPY } from "../../blocks/copy.js";
import { objs } from "../../shared/json.js";
import { type CardContext, type CardView, cardWords, failedView, note, placeCard } from "./card.js";
import { baysHtml } from "./parking-bays.js";
import { parkingFold } from "./parking-next.js";
import { isInFirstRing, type MappedParking, mappedParkingHtml, mappedParkingOf } from "./parking-osm.js";
import { isRide, rideHtml, splitSites } from "./parking-ride.js";
import { isWithheld, noSites, siteMarks, type Sites, sitesCredits, sitesHtml } from "./parking-rows.js";
import { streetParkingHtml } from "./parking-street.js";
import { ageOf } from "./parts.js";
import type { PlaceCardReads } from "./reads.js";
import { PLACE_LIMITS, PLACE_RINGS_M, PLACE_SHOWN } from "./rules.js";

type Parking = ReturnType<typeof splitSites> & { readonly mapped: MappedParking | null };
/** What the card lists, every row of the answer that lies in its ring. Where OpenStreetMap maps a car park inside the first ring, no site beyond that ring is listed. */
export function parkingOf(r: BlockRead, nearby: BlockRead | null): Parking {
  const mapped = mappedParkingOf(r, nearby);
  const near = mapped?.rows.some(isInFirstRing) === true ? objs(r.data).filter(isInFirstRing) : objs(r.data);
  return { ...splitSites(near, Infinity), mapped };
}

/** The sites of the card's first page, which the map marks. */
const firstOf = (sites: Sites | null): Sites | null => (sites === null ? null : { ...sites, rows: sites.rows.slice(0, PLACE_SHOWN) });

function parkingCard({ parking: r, nearby, bays, at: point }: Pick<PlaceCardReads, "parking" | "nearby" | "bays" | "at">, { lang, now, fold, slug, pageSlug }: CardContext): CardView {
  if (!Array.isArray(r?.data)) return failedView(lang);
  const { sites, ride, mapped } = parkingOf(r, nearby);
  const all = sites?.rows ?? [];
  const rows = firstOf(sites)?.rows ?? [];
  // on the town's own page a link to the card would lead back to itself: its line leads to the rows
  const [at, page] = [point ?? null, (slug ?? null) === null ? (pageSlug ?? null) : null];
  // the answer holds the nearest of them alone: when it is full there may be more, of the one database or the other
  const answered = objs(r.data);
  const further = at !== null && (all.length > rows.length || answered.length >= PLACE_LIMITS.parking) ? parkingFold(lang, { list: "sites", at, from: rows.length, ride: answered.filter(isRide).length, after: null }, page) : "";
  const blocks = rideHtml(lang, r, ride, now) + (sites === null ? further : "") + (mapped === null ? "" : mappedParkingHtml(lang, mapped, [...all, ...ride], at, now, page)) + streetParkingHtml(lang, r);
  const near = baysHtml(lang, bays, now, slug);
  // that the bays did not come takes nothing from the answer that there is no parking
  if (sites === null && blocks === "" && (near === "" || bays === null)) {
    const none = noSites(lang, "parking", r, PLACE_RINGS_M.parking, now);
    return { ...none, body: none.body + near };
  }
  // a reading its publisher's terms withhold: the row stands without it, and the line says where it is published
  const under = rows.some(isWithheld) ? note(BLOCKS_COPY[lang].place.parking.noLive) : "";
  const main = sites === null ? "" : sitesHtml(lang, "parking", r, { ...sites, rows }, now, fold, further + under);
  return { state: "rows", body: main + blocks + near + staleHtml(lang, r, now), credits: sitesCredits(lang, r, rows, now) };
}

export const PARKING = placeCard({
  ...cardWords("parking"),
  icon: "🅿",
  refresh: "states",
  asks: ["parking", "nearby", "bays"],
  view: parkingCard,
  fresh: ({ parking }, c) => ageOf(parking, c),
  ringM: PLACE_RINGS_M.parking,
  map: { rank: 3, marks: ({ parking, nearby }, c) => (Array.isArray(parking?.data) ? siteMarks(c, "parking", parking, firstOf(parkingOf(parking, nearby).sites)) : []) },
});

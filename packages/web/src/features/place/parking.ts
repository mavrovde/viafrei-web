/**
 * The card of the car parks. After its main list stand blocks of their own, each under its own credit: the share-alike
 * park-and-ride rows, OpenStreetMap's car parks, the bays for badge holders, the city's coach places and on-street bays.
 */
import { type BlockRead, staleHtml } from "../../blocks/common.js";
import { BLOCKS_COPY } from "../../blocks/copy.js";
import { objs } from "../../shared/json.js";
import { type CardContext, type CardView, cardWords, failedView, note, placeCard } from "./card.js";
import { baysHtml } from "./parking-bays.js";
import { isInFirstRing, type MappedParking, mappedParkingHtml, mappedParkingOf } from "./parking-osm.js";
import { rideHtml, rideRowsOf } from "./parking-ride.js";
import { isWithheld, noSites, type Sites, siteMarks, sitesCredits, sitesHtml } from "./parking-rows.js";
import { streetParkingHtml } from "./parking-street.js";
import { ageOf, type Row } from "./parts.js";
import type { PlaceCardReads } from "./reads.js";
import { withinRing } from "./rows.js";
import { PLACE_RINGS_M, PLACE_SHOWN, PR_FAMILIES } from "./rules.js";

type Parking = {
  /** The main list: the nearest sites, none of the share-alike database. */
  readonly sites: Sites | null;
  readonly ride: readonly Row[];
  readonly mapped: MappedParking | null;
};
/** What the card lists. Where OpenStreetMap maps a car park inside the first ring, no site beyond that ring is listed. */
export function parkingOf(r: BlockRead, nearby: BlockRead | null): Parking {
  const mapped = mappedParkingOf(r, nearby);
  const near = mapped?.rows.some(isInFirstRing) === true ? objs(r.data).filter(isInFirstRing) : objs(r.data);
  const isRide = (x: Row): boolean => PR_FAMILIES.has(x["sourceFamily"]);
  const sites = withinRing(near.filter((x) => !isRide(x)), PLACE_SHOWN);
  return { sites, ride: rideRowsOf(near.filter(isRide), sites), mapped };
}

function parkingCard({ parking: r, nearby, bays, at }: Pick<PlaceCardReads, "parking" | "nearby" | "bays" | "at">, { lang, now, fold, slug }: CardContext): CardView {
  if (!Array.isArray(r?.data)) return failedView(lang);
  const { sites, ride, mapped } = parkingOf(r, nearby);
  const rows = sites?.rows ?? [];
  const blocks = rideHtml(lang, r, ride, now) + (mapped === null ? "" : mappedParkingHtml(lang, mapped, [...rows, ...ride], at ?? null)) + baysHtml(lang, bays, now, slug) + streetParkingHtml(lang, r);
  if (sites === null && blocks === "") return noSites(lang, "parking", r, PLACE_RINGS_M.parking, now);
  // a reading its publisher's terms withhold: the row stands without it, and the line says where it is published
  const main = sites === null ? "" : sitesHtml(lang, "parking", r, sites, now, fold, rows.some(isWithheld) ? note(BLOCKS_COPY[lang].place.parking.noLive) : "");
  return { state: "rows", body: main + blocks + staleHtml(lang, r, now), credits: sitesCredits(lang, r, rows, now) };
}

export const PARKING = placeCard({
  ...cardWords("parking"),
  icon: "🅿",
  refresh: "states",
  asks: ["parking", "nearby", "bays"],
  view: parkingCard,
  fresh: ({ parking }, c) => ageOf(parking, c),
  ringM: PLACE_RINGS_M.parking,
  map: { rank: 3, marks: ({ parking, nearby }, c) => (Array.isArray(parking?.data) ? siteMarks(c, "parking", parking, parkingOf(parking, nearby).sites) : []) },
});

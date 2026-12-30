/**
 * The rows of the share-alike park-and-ride database (CC BY-SA) on the parking and the lorry card: a block of their own after the main
 * list, held apart and not compared with it, under their own credit and the licence of what we adapt. Its occupancy is
 * never carried: whatever figure an answer holds, the row says only that.
 */
import { esc } from "@viafrei/design";
import type { BlockRead } from "../../blocks/common.js";
import { BLOCKS_COPY, fill } from "../../blocks/copy.js";
import { adapterHtml, creditsFor } from "../../shared/answer-credits.js";
import { forecastFamilies, forecastHtml } from "../../blocks/parking-forecast.js";
import { distanceText } from "../../blocks/place-fuel.js";
import { isListed } from "../../lib/parking-names.js";
import { fillHtml, nameHtml } from "../../shared/html.js";
import { isObj, num, str } from "../../shared/json.js";
import type { Lang } from "../../site/pages.js";
import { list } from "./card.js";
import { placedOf } from "./parking-osm.js";
import { factsHtml, nowHtml, ruleHtml } from "../facts/html.js";
import { siteFacts, type Sites, siteKind } from "./parking-rows.js";
import { locationMap, type Row } from "./parts.js";
import { familiesOf, nearestWithin, withinRing } from "./rows.js";
import { PLACE_SHOWN, PR_FAMILIES } from "./rules.js";

/** Whether a row is the share-alike database's. */
export const isRide = (x: Row): boolean => PR_FAMILIES.has(x["sourceFamily"]);

type Split = {
  /** The main list: the nearest sites, none of the share-alike database. */
  readonly sites: Sites | null;
  readonly ride: readonly Row[];
};
/** An answer's sites as both cards list them. The API answers a lorry's question with every kind of site, so its answer can hold these rows too. `max`: how many of each, the nearest. */
export function splitSites(rows: readonly Row[], max: number = PLACE_SHOWN): Split {
  const sites = withinRing(rows.filter((x) => !isRide(x)), max);
  return { sites, ride: rideRowsOf(rows.filter(isRide), sites, max) };
}

/** Those of `rows` that are none of the sites listed. */
export function apartFrom(rows: readonly Row[], sites: readonly Row[]): readonly Row[] {
  const listed = sites.map(placedOf);
  return rows.filter((x) => !isListed(placedOf(x), listed));
}

/** The rows shown: inside the main list's ring (with none, inside the nearest row's own), none that is a site the main list shows. */
function rideRowsOf(rows: readonly Row[], main: Sites | null, max: number): readonly Row[] {
  const apart = apartFrom(rows, main?.rows ?? []);
  return main === null ? (withinRing(apart, max)?.rows ?? []) : nearestWithin(apart, main.ringM, max);
}

function rideItem(lang: Lang, r: BlockRead, x: Row, now: Date): string {
  const c = BLOCKS_COPY[lang].place;
  const name = str(x["name"]);
  const total = isObj(x["occupancy"]) ? num(x["occupancy"]["total"]) : null;
  const facts = siteFacts(x, total !== null, now);
  const parts = [
    `<strong>${esc(siteKind(lang, x))}</strong>`,
    name === null ? "" : nameHtml(name),
    ruleHtml(lang, facts.rule),
    total === null ? "" : esc(fill(c.parking.spaces, { n: total })),
    `<span class="pcard__live pcard__live--stale">${esc(c.sa.notCarried)}</span>`,
    esc(distanceText(lang, num(x["distanceM"]) ?? 0)),
  ];
  return `<li>${parts.filter((t) => t !== "").join(" · ")}${locationMap(lang, x["location"])}${nowHtml(lang, facts, now)}${forecastHtml(lang, r, x, now)}${factsHtml(lang, facts, now)}</li>`;
}

/** The block; `write`: how it writes its rows (the card: its first page, the rest behind a line). */
export function rideHtml(lang: Lang, r: BlockRead, rows: readonly Row[], now: Date, write: (items: readonly string[]) => string = (items) => list(items, "ride", PLACE_SHOWN)): string {
  if (rows.length === 0) return "";
  const c = BLOCKS_COPY[lang].place;
  // the dataset's and the licence's own names, printed as names
  const names = { db: nameHtml("P+R NRW"), lic: nameHtml("CC BY-SA") };
  const credits = creditsFor(lang, r, familiesOf([...rows, ...forecastFamilies(lang, r, rows, now)]));
  return `<div class="pcard__osm"><p class="pcard__note"><strong>${fillHtml(c.prHead, names)}</strong></p>${write(rows.map((x) => rideItem(lang, r, x, now)))}${credits}${adapterHtml(lang, "P+R NRW", "CC BY-SA")}</div>`;
}

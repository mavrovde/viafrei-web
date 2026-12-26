/**
 * The rows of the share-alike park-and-ride database (CC BY-SA) on the parking and the lorry card: a block of their own after the main
 * list, held apart and not compared with it, under their own credit and the licence of what we adapt. Its occupancy is
 * never carried: whatever figure an answer holds, the row says only that.
 */
import { esc } from "@viafrei/design";
import type { BlockRead } from "../../blocks/common.js";
import { BLOCKS_COPY, fill } from "../../blocks/copy.js";
import { creditsFor } from "../../blocks/motorway-layers.js";
import { forecastFamilies, forecastHtml } from "../../blocks/parking-forecast.js";
import { distanceText } from "../../blocks/place-fuel.js";
import { isListed } from "../../lib/parking-names.js";
import { fillHtml, nameHtml } from "../../shared/html.js";
import { isObj, num, str } from "../../shared/json.js";
import { ADAPTER_LICENCE } from "../../site/adapter-licence.js";
import type { Lang } from "../../site/pages.js";
import { list } from "./card.js";
import { placedOf } from "./parking-osm.js";
import { type Sites, siteKind } from "./parking-rows.js";
import { locationMap, type Row } from "./parts.js";
import { familiesOf, nearestWithin, withinRing } from "./rows.js";
import { PLACE_SHOWN, PR_FAMILIES } from "./rules.js";

type Split = {
  /** The main list: the nearest sites, none of the share-alike database. */
  readonly sites: Sites | null;
  readonly ride: readonly Row[];
};
/** An answer's sites as both cards list them. The API answers a lorry's question with every kind of site, so its answer can hold these rows too. */
export function splitSites(rows: readonly Row[]): Split {
  const isRide = (x: Row): boolean => PR_FAMILIES.has(x["sourceFamily"]);
  const sites = withinRing(rows.filter((x) => !isRide(x)), PLACE_SHOWN);
  return { sites, ride: rideRowsOf(rows.filter(isRide), sites) };
}

/** The rows shown: inside the main list's ring (with none, inside the nearest row's own), none that is a site the main list shows. */
function rideRowsOf(rows: readonly Row[], main: Sites | null): readonly Row[] {
  const listed = (main?.rows ?? []).map(placedOf);
  const apart = rows.filter((x) => !isListed(placedOf(x), listed));
  return main === null ? (withinRing(apart, PLACE_SHOWN)?.rows ?? []) : nearestWithin(apart, main.ringM, PLACE_SHOWN);
}

function rideItem(lang: Lang, r: BlockRead, x: Row, now: Date): string {
  const c = BLOCKS_COPY[lang].place;
  const name = str(x["name"]);
  const total = isObj(x["occupancy"]) ? num(x["occupancy"]["total"]) : null;
  const parts = [
    `<strong>${esc(siteKind(lang, x))}</strong>`,
    name === null ? "" : nameHtml(name),
    total === null ? "" : esc(fill(c.parking.spaces, { n: total })),
    `<span class="pcard__live pcard__live--stale">${esc(c.sa.notCarried)}</span>`,
    esc(distanceText(lang, num(x["distanceM"]) ?? 0)),
  ];
  return `<li>${parts.filter((t) => t !== "").join(" · ")}${locationMap(lang, x["location"])}${forecastHtml(lang, r, x, now)}</li>`;
}

export function rideHtml(lang: Lang, r: BlockRead, rows: readonly Row[], now: Date): string {
  if (rows.length === 0) return "";
  const c = BLOCKS_COPY[lang].place;
  // the dataset's and the licence's own names, printed as names
  const names = { db: nameHtml("P+R NRW"), lic: nameHtml("CC BY-SA") };
  const adapter = `<p class="tile__licence" lang="${lang}">${fillHtml(c.sa.adapter, names)} <a href="${esc(ADAPTER_LICENCE.url)}" rel="license noopener noreferrer">${esc(ADAPTER_LICENCE.name)}</a></p>`;
  const credits = creditsFor(lang, r, familiesOf([...rows, ...forecastFamilies(lang, r, rows, now)]));
  return `<div class="pcard__osm"><p class="pcard__note"><strong>${fillHtml(c.prHead, names)}</strong></p>${list(rows.map((x) => rideItem(lang, r, x, now)), "ride")}${credits}${adapter}</div>`;
}

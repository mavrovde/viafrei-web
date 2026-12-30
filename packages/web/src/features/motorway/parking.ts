/**
 * The parking card along a motorway (`mwk-parking`): the operators' sites in their groups, the share-alike databases and
 * OpenStreetMap's car parks in blocks of their own. Each row's anchor (`mw-pk<i>`) is the map mark's.
 */
import { esc } from "@viafrei/design";
import { type BlockRead, creditedFamilies, shownOccupancy, statedFamilies } from "../../blocks/common.js";
import { BLOCKS_COPY } from "../../blocks/copy.js";
import { cardErrorHtml, cardHtml, type CardRetry, freshHtml } from "../../blocks/motorway-card.js";
import type { PageYou } from "../../blocks/motorway-you.js";
import { nearSourceHtml, pointOf } from "../../blocks/osm-near.js";
import { sidRoadGateHtml } from "../../lib/sid.js";
import { creditsFor } from "../../shared/answer-credits.js";
import { isObj, nonBlank, num, objOf, objs } from "../../shared/json.js";
import type { Lang } from "../../site/pages.js";
import { isReserved, ruleOf } from "../facts/rule.js";
import type { Row } from "./along-parts.js";
import { type LayerJunction, nearestJunction, travelList } from "./layer-rows.js";
import { parkingChipsHtml } from "./parking-amenities.js";
import { groupOf, hasSpace, osmParkingHtml, parkingRow, readingOf } from "./parking-rows.js";
import { type ShareAlikeDb, shareAlikeBlockHtml, splitShareAlike } from "./parking-share-alike.js";

/** The rows of the card's lists. */
type ParkingSites = {
  /** The operators' sites in their groups, each with its place in the answer, which the map's mark links. */
  readonly sites: readonly { readonly x: Row; readonly index: number }[];
  readonly dbs: readonly ShareAlikeDb[];
  /** OpenStreetMap's car parks. */
  readonly mapped: readonly Row[];
};
/** Every site is listed (prod 2026-12-15: a whole road's card stopped at 50): the card pager folds the rows past its first. Null when the answer holds no list. */
export function parkingSitesOf(parking: BlockRead, carParks: BlockRead | null): ParkingSites | null {
  if (!Array.isArray(parking.data)) return null;
  const all = objs(parking.data);
  const { own, dbs } = splitShareAlike(parking, all);
  const sites = ([0, 1, 2] as const).flatMap((g) => own.filter((x) => groupOf(x) === g)).map((x) => ({ x, index: all.indexOf(x) }));
  return { sites, dbs, mapped: objs(objOf(carParks?.data)?.["carParks"]) };
}

/**
 * The parking card. A listed site whose reading viafrei-api withholds behind the SID terms (`termsRequired`) stands without
 * its figure, and the card carries today's gate under the source lines (#707): the button, the terms, the road and those
 * sites' ids. A read that failed with no copy held (null) is asked again by the browser when the page offers it (`retry`).
 */
export function parkingCard(lang: Lang, road: string, parking: BlockRead | null, carParks: BlockRead | null, js: readonly LayerJunction[], now: Date, you: PageYou | null = null, retry?: CardRetry): string {
  const c = BLOCKS_COPY[lang].mw;
  const title = c.cards.kind.parking;
  if (parking === null) return cardHtml(lang, "parking", title, null, "", cardErrorHtml(lang, c.parking.error, retry), retry === undefined ? {} : { retry });
  const shown = parkingSitesOf(parking, carParks);
  if (shown === null) return cardHtml(lang, "parking", title, null, freshHtml(lang, parking, now), `<p class="motorway__error">${esc(c.parking.error)}</p>`);
  const rows = shown.sites.map(({ x }) => x);
  const n = rows.length + shown.dbs.reduce((k, db) => k + db.rows.length, 0) + shown.mapped.length;
  // without the mapped car parks neither the number nor "none" is known
  const known = carParks === null ? null : n;
  const list = travelList(lang, you, "parking", "id", rows, shown.sites.map(({ x, index }) => parkingRow(lang, x, index, js, now)));
  const body = [
    parkingChipsHtml(lang, rows, (x) => !parking.stale && hasSpace(readingOf(shownOccupancy(x)))),
    known === 0 ? `<p class="motorway__none">${esc(c.parking.none)}</p>` : rows.length === 0 ? "" : list,
    rows.some((x) => groupOf(x) === 0) ? `<p class="motorway__note">${esc(c.parking.autohofNote)}</p>` : "",
    rows.length === 0 ? "" : creditsFor(lang, parking, creditedFamilies(parking, rows), statedFamilies(rows)),
    sidRoadGateHtml(lang, road, rows.filter((x) => x["termsRequired"] === true).flatMap((x) => nonBlank(x["id"]) ?? [])),
    nearSourceHtml(lang, parking, rows),
    ...shown.dbs.map((db) => shareAlikeBlockHtml(lang, parking, db, now)),
    osmParkingHtml(lang, carParks, shown.mapped, now),
  ];
  return cardHtml(lang, "parking", title, known, freshHtml(lang, parking, now), body.join(""));
}

/** The free lorry space today's assistant example names: a lorry park or rest area with the most free spaces, fresh; none that is not for every lorry. */
export function truckSpaceOf(parking: BlockRead | null, js: readonly LayerJunction[]): { readonly name: string | null; readonly junction: LayerJunction | null; readonly free: number; readonly at: Date; readonly families: ReadonlySet<string>; readonly stated: ReadonlySet<string> } | null {
  if (parking === null || parking.stale) return null;
  const rows = objs(parking.data).flatMap((x) => {
    const occ = isObj(x["occupancy"]) ? x["occupancy"] : {};
    const [free, at] = [num(occ["free"]), nonBlank(occ["observedAt"])];
    if (groupOf(x) === 2 || free === null || free <= 0 || at === null || occ["state"] === "closed" || x["termsRequired"] === true || isReserved(ruleOf(x), "lorry")) return [];
    return [{ name: nonBlank(x["name"]), junction: nearestJunction(js, pointOf(x["location"])), free, at: new Date(at), x }];
  });
  const best = [...rows].sort((a, b) => b.free - a.free)[0];
  if (best === undefined) return null;
  const { x, ...space } = best;
  return { ...space, families: creditedFamilies(parking, [x]), stated: statedFamilies([x]) };
}

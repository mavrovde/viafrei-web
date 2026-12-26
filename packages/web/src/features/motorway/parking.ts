/**
 * The parking card along a motorway (`mwk-parking`): the operators' sites in their groups, the share-alike databases and
 * OpenStreetMap's car parks in blocks of their own. Each row's anchor (`mw-pk<i>`) is the map mark's.
 */
import { esc } from "@viafrei/design";
import { type BlockRead, creditedFamilies, shownOccupancy } from "../../blocks/common.js";
import { BLOCKS_COPY } from "../../blocks/copy.js";
import { cardErrorHtml, cardHtml, type CardRetry, freshHtml } from "../../blocks/motorway-card.js";
import { keptOf, type PageYou, youListHtml } from "../../blocks/motorway-you.js";
import { nearOf, pointOf } from "../../blocks/osm-near.js";
import { sidRoadGateHtml } from "../../lib/sid.js";
import { creditsFor, offerHtml, OSM_FAMILIES } from "../../shared/answer-credits.js";
import { arr, isObj, nonBlank, num } from "../../shared/json.js";
import type { Lang } from "../../site/pages.js";
import { type LayerJunction, listMore, nearestJunction, rowRef } from "./layer-rows.js";
import { parkingChipsHtml } from "./parking-amenities.js";
import { groupOf, osmParkingHtml, parkingRow, readingHtml } from "./parking-rows.js";
import { shareAlikeBlockHtml, shareAlikeDbs, shareAlikeOf } from "./parking-share-alike.js";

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
  const ordered = ([0, 1, 2] as const).flatMap((g) => listed.filter((x) => groupOf(nonBlank(x["kind"]), nonBlank(x["name"])) === g));
  const rows = ordered.map((x) => parkingRow(lang, x, rowsAll.indexOf(x), js, now));
  const alongOf = you === null ? null : new Map(keptOf(you, "parking", ordered.map(rowRef("id"))).map((k) => [k.i, k.d] as const));
  const autohof = ordered.some((x) => groupOf(nonBlank(x["kind"]), nonBlank(x["name"])) === 0) ? `<p class="motorway__note">${esc(c.parking.autohofNote)}</p>` : "";
  const credits = ordered.length === 0 ? "" : creditsFor(lang, parking, creditedFamilies(parking, ordered));
  const gate = sidRoadGateHtml(lang, road, ordered.filter((x) => x["termsRequired"] === true).flatMap((x) => nonBlank(x["id"]) ?? []));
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

/** The free lorry space today's assistant example names: a lorry park or rest area with the most free spaces, fresh. */
export function truckSpaceOf(parking: BlockRead | null, js: readonly LayerJunction[]): { readonly name: string | null; readonly junction: LayerJunction | null; readonly free: number; readonly at: Date; readonly families: ReadonlySet<string> } | null {
  if (parking === null || parking.stale || !Array.isArray(parking.data)) return null;
  const rows = parking.data.filter(isObj).flatMap((x) => {
    const occ = isObj(x["occupancy"]) ? x["occupancy"] : null;
    const free = occ === null ? null : num(occ["free"]);
    const at = occ === null ? null : nonBlank(occ["observedAt"]);
    if (groupOf(nonBlank(x["kind"]), nonBlank(x["name"])) === 2 || free === null || free <= 0 || at === null || occ?.["state"] === "closed" || x["termsRequired"] === true) return [];
    return [{ name: nonBlank(x["name"]), junction: nearestJunction(js, pointOf(x["location"])), free, at: new Date(at), x }];
  });
  const best = [...rows].sort((a, b) => b.free - a.free)[0];
  if (best === undefined) return null;
  const { x, ...space } = best;
  return { ...space, families: creditedFamilies(parking, [x]) };
}

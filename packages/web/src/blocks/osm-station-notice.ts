/**
 * The ODbL notice of a station whose page exists only because a stop was matched to an underground OpenStreetMap
 * station (today's `presentation/osm-station-notice.ts`): the match's credit line, linked to OpenStreetMap's copyright
 * page, and the ODbL 1.0 § 4.6 offer of the matched list, the Impressum of the page's language linked. One notice per
 * fragment, at its end, marked so a fragment never carries two.
 *
 * Which station is matched is the API's to say: `odblDatabases` names "OpenStreetMap" (the station page's `data`, a
 * catalogue entry), the family `osm_underground_stations` credited in `meta.attribution`. The line on a German page is
 * the answer's own attribution text; on every other page today's translation of it (`station.osm.line`), its link and
 * licence unchanged. The offer is the site's words in every language, as the lorry and along offers are: the API's
 * `odblOffer` (German or English, no link) is not printed. A station named so without its credit has no notice to
 * show, so it may not be shown (`osmNoticeOf` says "unshowable").
 */
import { esc } from "@viafrei/design";
import type { Attribution, NowMeta } from "../home/germany-now.js";
import { creditLine } from "../home/tiles-render.js";
import { pathFor, type Lang } from "../site/pages.js";
import { BLOCKS_COPY } from "./copy.js";

/** The match's family, as the API credits it. */
export const OSM_STATION_FAMILY = "osm_underground_stations";
/** The database's name in `odblDatabases`, as the API gives it. */
export const OSM_STATION_DATABASE = "OpenStreetMap";
/** The marker the notice carries, as today's. */
export const OSM_STATION_MARKER = "data-osm-stations";

/** Whether an `odblDatabases` value names the OpenStreetMap match. */
export const namesOsm = (dbs: unknown): boolean => Array.isArray(dbs) && dbs.includes(OSM_STATION_DATABASE);

/** The match's credit: none (nothing named), its attribution, or "unshowable" (named, but the answer does not credit it). */
export function osmNoticeOf(named: boolean, meta: NowMeta): Attribution | null | "unshowable" {
  if (!named) return null;
  return meta.attribution.find((a) => a.family === OSM_STATION_FAMILY) ?? "unshowable";
}

/** The notice: the line in the page's language (the answer's own on a German page), then the offer with the Impressum linked. */
export function osmStationNoticeHtml(lang: Lang, meta: NowMeta, a: Attribution): string {
  const c = BLOCKS_COPY[lang].station.osm;
  const line = creditLine({ lang, meta, heldS: 0 }, lang === "de" ? a : { ...a, text: c.line });
  const [before = "", after = ""] = c.offer.split("{link}");
  const offer = `${esc(before)}<a href="${esc(pathFor("impressum", lang))}">${esc(c.link)}</a>${esc(after)}`;
  return `<div class="credit-osmst" ${OSM_STATION_MARKER}="1">${line}<p class="tile__licence">${offer}</p></div>`;
}

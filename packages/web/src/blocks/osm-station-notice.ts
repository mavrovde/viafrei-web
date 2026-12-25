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
import { creditLines } from "../shared/credit-lines.js";
import { pathFor, type Lang } from "../site/pages.js";
import { stationPath } from "../site/stations.js";
import { BLOCKS_COPY } from "./copy.js";
import { showsOriginal } from "../i18n/original.js";
import { isObj } from "../shared/json.js";

/** The match's family, as the API credits it. */
export const OSM_STATION_FAMILY = "osm_underground_stations";
/** The database's name in `odblDatabases`, as the API gives it. */
const OSM_STATION_DATABASE = "OpenStreetMap";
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
  // one source of a list that prints every source with its notes: unsplit ones are of the others, and stand there
  const named = { ...meta, notes: { condition: [], purpose: [] } };
  const line = creditLines({ lang, meta: named }, [showsOriginal(lang) ? a : { ...a, text: c.line }]).join("");
  const [before = "", after = ""] = c.offer.split("{link}");
  const offer = `${esc(before)}<a href="${esc(pathFor("impressum", lang))}">${esc(c.link)}</a>${esc(after)}`;
  return `<div class="credit-osmst" ${OSM_STATION_MARKER}="1">${line}<p class="tile__licence">${offer}</p></div>`;
}

/** The station slugs a fragment links (`/<lang>/station/<slug>…`), each once, in order (today's `linksOsmDecided` reading). */
export function linkedStationSlugs(lang: Lang, html: string): readonly string[] {
  const prefix = `href="${stationPath(lang, "")}`;
  const out: string[] = [];
  for (let at = html.indexOf(prefix); at !== -1; at = html.indexOf(prefix, at + prefix.length)) {
    const slug = /^[a-z0-9]+(?:-[a-z0-9]+)*/u.exec(html.slice(at + prefix.length, at + prefix.length + 90))?.[0];
    if (slug !== undefined && !out.includes(slug)) out.push(slug);
  }
  return out;
}


/** The slugs of the catalogue's entries the OpenStreetMap match alone decided (their `odblDatabases` name it). */
export function osmDecidedSlugsOf(data: unknown): ReadonlySet<string> {
  const items = isObj(data) && Array.isArray(data["items"]) ? (data["items"] as unknown[]) : [];
  return new Set(items.flatMap((x) => (isObj(x) && typeof x["slug"] === "string" && namesOsm(x["odblDatabases"]) ? [x["slug"]] : [])));
}

/**
 * A fragment linking the page of a station the match alone decided carries the notice once, at its end, before its
 * closing tag (today's `withOsmStationNotice`): unchanged when it carries the notice already or links no such station;
 * null (unshowable) when it links one and the catalogue does not credit the match. `catalogue` is the held station
 * catalogue (`readHeldCatalogue("stations")`): which station is matched, and the match's credit.
 */
export function withLinkedOsmNotice(lang: Lang, html: string, catalogue: { readonly data: unknown; readonly meta: NowMeta }): string | null {
  if (html.includes(OSM_STATION_MARKER)) return html;
  const decided = osmDecidedSlugsOf(catalogue.data);
  const a = osmNoticeOf(
    linkedStationSlugs(lang, html).some((s) => decided.has(s)),
    catalogue.meta,
  );
  if (a === null) return html;
  if (a === "unshowable") return null;
  const notice = osmStationNoticeHtml(lang, catalogue.meta, a);
  const close = /<\/(?:section|article|div)>\s*$/u.exec(html);
  return close === null ? html + notice : html.slice(0, close.index) + notice + html.slice(close.index);
}

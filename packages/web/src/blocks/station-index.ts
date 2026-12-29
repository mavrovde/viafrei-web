/**
 * The station catalogue (`/<lang>/station`) from viafrei-api (viafrei-web#13), today's `renderStationIndex` in the
 * site: the lead with the count, the search, then a search's hits, one Land's full list, or the largest stations
 * (DB categories 1 to 3) of each Land with the link to its full list and count (a group whose key no address takes, the
 * stations without one too, stands there whole: every station is reached by plain links); the register's credits; the ODbL
 * notice once when a station it lists exists only because of the OpenStreetMap match.
 *
 * It reads GET /v1/catalogue/stations, every page (`readHeldCatalogue`): each entry's `name`, `town`, `category`,
 * `municipalityCode` (its first two digits the Land's key, the Land named in the page's language), `land` (the
 * register's name, for an entry without a key), `sourceFamily` (credited from the answer's `meta.attribution`) and
 * `odblDatabases`. No answer is no page (the shell's 503), never an empty catalogue.
 */
import { landNameOf } from "@viafrei/design";
import type { ApiCache } from "../api/cache.js";
// today's escaping, the apostrophe included, so the catalogue is byte for byte today's
import { escQuoted } from "../shared/html.js";
import { isLandKey, STATION_SEARCH_MAX } from "../features/station/choice.js";
import { pathFor, type Lang } from "../site/pages.js";
import { stationPath } from "../site/stations.js";
import { contextOf, sourcesFoot, type BlockRead } from "./common.js";
import { creditsOf } from "../shared/credit-lines.js";
import { BLOCKS_COPY, fill } from "./copy.js";
import { namesOsm, OSM_STATION_FAMILY, osmNoticeOf, osmStationNoticeHtml } from "../features/station/osm-notice.js";
import { readHeldCatalogue } from "../features/search/store.js";
import { isObj, nonEmpty } from "../shared/json.js";

/** The catalogue's first list: the stations of these categories, by Land (today's `STATION_INDEX_LARGEST_MAX_CATEGORY`). */
const STATION_INDEX_LARGEST_MAX_CATEGORY = 3;

/** One station of the catalogue as the index lists it. */
type IndexStation = {
  readonly slug: string;
  readonly name: string;
  readonly town: string | null;
  readonly category: number | null;
  /** The Land's two-digit key from the municipality key; "" when the register states none. */
  readonly landKey: string;
  readonly land: string | null;
  readonly family: string | null;
  readonly osm: boolean;
};
/** What the person asked: a search (`q`, already cleaned), one Land's list (`land`, its key), or neither. */
export type IndexQuery = { readonly q: string; readonly land: string | null };


/** The catalogue's stations (an entry without its slug or name is no station); null when the answer is no catalogue. */
export function indexStationsOf(data: unknown): readonly IndexStation[] | null {
  if (!isObj(data) || !Array.isArray(data["items"])) return null;
  return data["items"].filter(isObj).flatMap((x): IndexStation[] => {
    const slug = nonEmpty(x["slug"]);
    const name = nonEmpty(x["name"]);
    if (slug === null || name === null) return [];
    const ags = nonEmpty(x["municipalityCode"]);
    const category = x["category"];
    return [
      {
        slug,
        name,
        town: nonEmpty(x["town"]),
        category: typeof category === "number" && Number.isInteger(category) ? category : null,
        landKey: ags?.slice(0, 2) ?? "",
        land: nonEmpty(x["land"]),
        family: nonEmpty(x["sourceFamily"]),
        osm: namesOsm(x["odblDatabases"]),
      },
    ];
  });
}

/** Two folds, so "koeln" and "koln" both find Köln: umlauts spelled out, and umlauts dropped (today's `foldWith`). */
const foldWith = (s: string, spell: boolean): string =>
  (spell ? s.toLowerCase().replace(/ä/g, "ae").replace(/ö/g, "oe").replace(/ü/g, "ue") : s.toLowerCase())
    .replace(/ß/g, "ss")
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
const matches = (text: string, q: string): boolean => foldWith(text, true).includes(foldWith(q, true)) || foldWith(text, false).includes(foldWith(q, false));
const byName = (a: IndexStation, b: IndexStation): number => a.name.localeCompare(b.name, "de");
const bySize = (a: IndexStation, b: IndexStation): number => (a.category ?? 9) - (b.category ?? 9) || byName(a, b);

/** The stations a search finds: by name or town (two folds), the largest first (DB category), then by name (today's `searchStations`). */
export const searchIndex = (rows: readonly IndexStation[], q: string): readonly IndexStation[] => rows.filter((r) => matches(r.name, q) || (r.town !== null && matches(r.town, q))).sort(bySize);

/**
 * The catalogue's body. Null when a station it lists is the OpenStreetMap match's and the answer does not credit the
 * match: its notice could not be shown, so neither may the list.
 */
export function renderStationIndex(lang: Lang, r: BlockRead, query: IndexQuery): string | null {
  const rows = indexStationsOf(r.data);
  if (rows === null) return null;
  const c = BLOCKS_COPY[lang].station.index;
  const shown: IndexStation[] = [];
  const link = (x: IndexStation): string => {
    shown.push(x);
    return `<li><a href="${escQuoted(stationPath(lang, x.slug))}" translate="no">${escQuoted(x.name)}</a></li>`;
  };
  const landName = (key: string, fallback: string | null): string => landNameOf(lang, key) ?? fallback ?? "–";
  const index = pathFor("stations", lang);
  const form =
    `<form class="stpage-search" method="get" action="${escQuoted(index)}" role="search">` +
    `<label for="station-q">${escQuoted(c.search)}</label> ` +
    `<input class="sheet__input" id="station-q" name="q" type="search" maxlength="60" value="${escQuoted(query.q)}" autocomplete="off" role="combobox" aria-expanded="false" aria-autocomplete="list" aria-controls="station-q-results">` +
    `<div class="sheet__results" id="station-q-results" aria-live="polite"></div></form>`;
  let body: string;
  if (query.q !== "") {
    const hits = searchIndex(rows, query.q);
    body = hits.length === 0 ? `<p class="stpage__note">${escQuoted(fill(c.none, { q: query.q }))}</p>` : `<p>${escQuoted(fill(c.found, { n: hits.length, q: query.q }))}</p><ul class="stpage-list">${hits.slice(0, STATION_SEARCH_MAX).map(link).join("")}</ul>`;
  } else if (query.land !== null) {
    const key = query.land;
    const mine = rows.filter((x) => x.landKey === key).sort(byName);
    body = `<h2>${escQuoted(fill(c.allIn, { land: landName(key, mine[0]?.land ?? null) }))}</h2><p>${escQuoted(fill(c.count, { n: mine.length }))}</p><ul class="stpage-list stpage-list--cols">${mine.map(link).join("")}</ul>`;
  } else {
    const byLand = new Map<string, IndexStation[]>();
    for (const x of rows) byLand.set(x.landKey, [...(byLand.get(x.landKey) ?? []), x]);
    const sections = [...byLand.entries()]
      .sort((a, b) => a[0].localeCompare(b[0]))
      .map(([key, rs]) => {
        const listed = isLandKey(key);
        const largest = listed ? rs.filter((x) => x.category !== null && x.category <= STATION_INDEX_LARGEST_MAX_CATEGORY).sort(bySize) : [...rs].sort(byName);
        // a group without a key may hold stations of several Länder: named only when they agree
        const [land = null, other] = new Set(rs.map((x) => x.land));
        const name = landName(key, other === undefined ? land : null);
        const all = !listed ? "" : ` <a class="stpage-land__all" href="${escQuoted(index)}?land=${escQuoted(key)}">${escQuoted(fill(c.allIn, { land: name }))} (${escQuoted(fill(c.count, { n: rs.length }))})</a>`;
        return `<section class="stpage-land"><h3>${escQuoted(name)}</h3>${largest.length === 0 ? "" : `<ul class="stpage-list">${largest.map(link).join("")}</ul>`}<p>${all}</p></section>`;
      });
    body = `<h2>${escQuoted(c.largest)}</h2>${sections.join("")}`;
  }
  // the lines the answer credits, as it credits them, by family (today's order); the match's rides in its notice
  const lines = r.meta.attribution.filter((a) => a.family !== OSM_STATION_FAMILY).sort((a, b) => a.family.localeCompare(b.family, "en"));
  const credit = lines.length === 0 ? "" : `<footer class="pcard__foot">${sourcesFoot(lang, creditsOf(contextOf(lang, r), lines))}</footer>`;
  const osm = osmNoticeOf(shown.some((x) => x.osm), r.meta);
  if (osm === "unshowable") return null;
  const notice = osm === null ? "" : osmStationNoticeHtml(lang, r.meta, osm);
  return `<section class="stpage-index" id="station-index"><p class="lead">${escQuoted(fill(c.lead, { n: rows.length }))}</p>${form}${body}${credit}${notice}</section>`;
}

/** The catalogue read, every page, within the caller's time (else the held search's); null when it was not given whole (then there is no page). */
export const readStationIndex = (cache: ApiCache, timeoutMs?: number): Promise<BlockRead | null> => readHeldCatalogue(cache, "stations", timeoutMs === undefined ? {} : { timeoutMs });

/** The API origin whose station catalogue `warmStationIndex` has asked. */
let stationsWarmed: string | null = null;

/**
 * Asks the station catalogue once per process, from its first request (as `warmPlaceIndex` the places), with the held
 * reads' own deadline: a page reads it under its short one, which a cold read of every station misses. Without this a
 * fresh process answered its first station pages that link a neighbour without their cards (`StationNoticeUnread`, prod
 * 2026-12-22, 40 s after a start), and its first place pages waited for it. A failed read leaves it to the next page.
 */
export function warmStationIndex(cache: ApiCache, apiUrl: string): void {
  if (stationsWarmed === apiUrl) return;
  stationsWarmed = apiUrl;
  void readStationIndex(cache);
}

/** Forget the warm-up (tests: each starts from an empty process). */
export function clearStationWarm(): void {
  stationsWarmed = null;
}

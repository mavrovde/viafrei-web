/**
 * The site search's kinds from viafrei-api (viafrei-web#13), answered in the shape the main app's search gave the
 * shell (`lib/site-search.ts` `Results`): one group per kind that found something,
 * each the digest's list items (`place-sug`, `place-opt`, the name and what is said beside it `translate="no"`, a
 * Gemeinde's "show the cards here" slot), the kinds that did not answer in `partial`, and the credit lines of the names
 * shown. The shell's own kinds (the site's pages, the News entries), the ranking of the groups, every word around them
 * and the empty state stay `lib/site-search.ts`'s, unchanged.
 *
 * The reads, each kind within its own deadline and never waited for past it (the digest's rule: a late kind is left
 * out of THAT answer and said, "some results not shown"):
 *
 *  - motorway: the released `listMotorways`, matched in code (the digest's register read);
 *  - exit: `listMotorways` with `with_exits=true` (every road's junctions, the released `MotorwayJunction`),
 *    held an hour like the digest's junction index and matched in code; an interchange links the page of its point on
 *    the motorway first in natural order, the motorways it joins beside it; "a96 karbach" asks the place read for
 *    "karbach" and lists the A96's junctions nearest it;
 *  - road: the catalogue's `roads` (the road pages' ids), held, a typed B, L or S number matched in code;
 *  - station: the catalogue's `stations` with the entry fields `name`, `town`, `category` and
 *    `sourceFamily` (the digest's station index), EVERY page of it (viafrei-web#90: the API answers 1 000 records
 *    unless asked for more), held and matched in code: by name, then by town, the larger station first on a tie;
 *  - place, area, poi: the digest's ONE place list of at most eight (`placeListOf`, viafrei-web#90), from
 *    `listPlaces` (municipalities with `PlaceItem.slug`: the place page, the home's cards at its AGS beside it, its
 *    Kreis and Land said; city districts: the home at the district's point), `listPois` by name with `Poi.id` (the home
 *    at it, `?at=poi:`) and, for a typed street and number, the released `listAddresses` (the home at its POSTCODE,
 *    never at the point: an address is a person's and travels in no URL).
 *
 * The held lists (motorways, junctions, roads, stations) are kept in this module's own cache an hour, read with a
 * longer deadline than the page waits, so a slow first read still lands for the next search. What was typed goes to
 * the API in the per-query reads only, each one read as a visitor's (never stored, `api/cache.ts`), and nowhere else.
 */
import { esc, landNameOf } from "@viafrei/design";
import { createApiCache, siteApiLimiter, type ApiCache, type ApiCacheOptions, type CacheRule } from "../api/cache.js";
import type { ApiGetPath, ApiParams } from "../api/client.js";
import { metaOf, type Attribution } from "../home/germany-now.js";
import { adapterLine, creditLine, type RenderContext } from "../home/tiles-render.js";
import { offerOsmHtml } from "../lib/answer-html.js";
import { compareMotorways, motorwayExitPath, motorwayPath } from "../site/motorways.js";
import type { Lang } from "../site/pages.js";
import { placePath } from "../site/places.js";
import { isRoadId, roadLabelOfId, roadPath, ROAD_LAND_SLUGS } from "../site/roads.js";
import { isStationSlug, stationPath } from "../site/stations.js";
import { CATALOGUE_MAX_PAGES, CATALOGUE_PAGE_LIMIT, nextCursorOf } from "../lib/sitemap-api.js";
import { junctionSlug } from "./motorway-page.js";
import { junctionWordAsks, matchScore, matchScoreOfKey, parseSearchQuery, ROAD_PAGE_KEY, roadRefKey, searchKey, type MatchScore, type SearchQuery } from "../lib/search-query.js";
import type { BlockRead } from "./common.js";
import { heapShareBytes } from "../lib/heap-budget.js";
import { SETTINGS } from "../lib/settings.js";
import { apiLangOf } from "../api/client.js";
import { PLACE_KEY_SCOPE, signedAsk } from "../lib/fragment-ask.js";

/** The searched kinds, in the order a tie is broken by (`lib/site-search.ts` `SEARCHED_KINDS`). */
export const API_SEARCH_KINDS = ["motorway", "road", "place", "station", "exit", "area", "poi"] as const;
export type ApiSearchKind = (typeof API_SEARCH_KINDS)[number];

export const MOTORWAYS_PATH = "/v1/motorways" as const;
export const CATALOGUE_PATH = "/v1/catalogue/{kind}" as const;
/** The held lists: asked at most hourly (the digest's junction index and register), the last good list kept a day. */
export const SEARCH_HELD_RULE: CacheRule = { freshMs: SETTINGS.searchHeldFreshMs, maxStaleMs: SETTINGS.searchHeldMaxStaleMs };
/** A held list's own read deadline: the station list is ~8,500 records; the page never waits this long (`within`). */
export const SEARCH_HELD_TIMEOUT_MS = SETTINGS.searchHeldTimeoutMs;
/** The held lists' heap: the station and junction lists of one language with room, at most; a share of the old space (viafrei-web#116). */
export const SEARCH_API_BUDGET_BYTES = heapShareBytes("search", SETTINGS.searchStoreCeilingBytes);
/** The digest's deadlines per kind: a suggestion list 250 ms, a results page 1 200 ms. */
export const SEARCH_SUGGEST_DEADLINE_MS = SETTINGS.searchSuggestDeadlineMs;
export const SEARCH_RESULTS_DEADLINE_MS = SETTINGS.searchResultsDeadlineMs;
/** The LCL's interchanges: an Autobahnkreuz or an Autobahndreieck; two of one name this close are one (the digest's `SAME_INTERCHANGE_M`). */
const INTERCHANGE_KINDS: ReadonlySet<string> = new Set(["interchange", "triangle"]);
export const SAME_INTERCHANGE_M = 3_000;

/** A search cache: its own heap, the held lists' rule and deadline (`fetchImpl` and `env` for a test's API). */
export function createSearchApiCache(apiUrl: string, o: Pick<ApiCacheOptions, "fetchImpl" | "env" | "now" | "limiter"> = {}): ApiCache {
  return createApiCache({ ...(o.fetchImpl === undefined ? { limiter: siteApiLimiter() } : {}), ...o, baseUrl: apiUrl, budgetBytes: SEARCH_API_BUDGET_BYTES, name: "search", background: true, maxTimeoutMs: SEARCH_HELD_TIMEOUT_MS, defaultRule: SEARCH_HELD_RULE, rules: { [MOTORWAYS_PATH]: SEARCH_HELD_RULE, [CATALOGUE_PATH]: SEARCH_HELD_RULE } });
}

let shared: { readonly url: string; readonly cache: ApiCache } | null = null;
/** The search's own cache per API origin: the held lists never evict a page's reads, nor a page's them. */
export function searchApiCache(apiUrl: string): ApiCache {
  if (shared?.url !== apiUrl) shared = { url: apiUrl, cache: createSearchApiCache(apiUrl) };
  return shared.cache;
}

export type SearchHit = {
  readonly kind: ApiSearchKind;
  readonly name: string;
  readonly where: readonly string[];
  readonly href: string;
  readonly alt?: string;
  readonly score: MatchScore;
  /** The family whose credit the hit's name carries; null for a name no source gave (a road's number). */
  readonly family: string | null;
  /** The read the hit came from, for its credit lines. */
  readonly read: BlockRead | null;
  /**
   * The hit is a row computed from a share-alike database (a postcode's area, from OpenStreetMap's addresses): beside
   * it stands the ODbL § 4.6 offer its read's attribution gives (`shareAlikeOffer`), not only the credit line.
   */
  readonly derived?: true;
  /**
   * #1158: a station's point (`pt:<lat>,<lon>`, `listStations`), in the header's list only: the line then links its
   * page with its point and kind beside it, and the location island keeps it as a station with that page.
   */
  readonly at?: string;
};

export type ApiSearchAsk = { readonly full: false } | { readonly full: true; readonly kind: ApiSearchKind | null; readonly page: number };

/** What the shell's `parseDigest` read from the digest's answer, written directly. */
export type ApiSearchAnswer = {
  readonly groups: readonly { readonly kind: ApiSearchKind; readonly best: number; readonly total: number; readonly items: string }[];
  readonly partial: readonly ApiSearchKind[];
  readonly credits: string;
};

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const arr = (v: unknown): readonly unknown[] => (Array.isArray(v) ? v : []);
const str = (v: unknown): string | null => (typeof v === "string" && v.trim() !== "" ? v.trim() : null);
const num = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? v : null);

const LATE: unique symbol = Symbol("late");
/** `p`, or `LATE` when it has not settled within `ms` (or failed); the timer never holds the process. */
export function within<T>(p: Promise<T>, ms: number): Promise<T | typeof LATE> {
  return new Promise((resolve) => {
    const t = setTimeout(() => resolve(LATE), ms);
    if (typeof t === "object" && "unref" in t) t.unref();
    p.then(
      (v) => {
        clearTimeout(t);
        resolve(v);
      },
      () => {
        clearTimeout(t);
        resolve(LATE);
      },
    );
  });
}

/** The location island's ~500 m cell grid (degrees): a picked point is keyed off it, as 0.11.7's digest keyed it. */
const PICK_CELL_DEG = { lat: 0.005, lon: 0.0075 } as const;
const snapTo = (v: number, step: number): number => Number((Math.round(v / step) * step).toFixed(4));

/**
 * A picked point as the location island keys it (0.11.7's digest `pickKey`): `pt:<lat>,<lon>` at five decimals, nudged
 * off the cell grid by 0.00001° of latitude when it falls on a cell's centre, so the pick names itself and not "near"
 * it; null for no position in range.
 */
export function pointKey(lat: number | null, lon: number | null): string | null {
  if (lat === null || lon === null || Math.abs(lat) >= 100 || Math.abs(lon) >= 1000) return null;
  let la = Number(lat.toFixed(5));
  const lo = Number(lon.toFixed(5));
  if (snapTo(la, PICK_CELL_DEG.lat) === la && snapTo(lo, PICK_CELL_DEG.lon) === lo) la = Number((la + 0.00001).toFixed(5));
  return `pt:${String(la)},${String(lo)}`;
}

/**
 * #1158: the railway stations a query names with their points (`listStations` `q`, `railway`), by their page's path:
 * a station line of the header's list carries its point, so the island keeps it as a station. Null when the read
 * failed or missed `ms`: the lines are then ordinary links. What was typed is the visitor's: never stored.
 */
async function stationPointsOf(lang: Lang, q: SearchQuery, o: ApiSearchOptions, ms: number): Promise<ReadonlyMap<string, string> | null> {
  const r = await within(readTyped(o.cache, lang, "/v1/stations", { q: q.text, railway: true }, ms), ms);
  if (r === LATE || r === null) return null;
  const out = new Map<string, string>();
  for (const x of arr(r.data)) {
    const loc = isObj(x) && isObj(x["location"]) ? x["location"] : null;
    const slug = loc === null || !isObj(x) ? null : str(x["slug"]);
    const at = loc === null ? null : pointKey(num(loc["lat"]), num(loc["lon"]));
    if (slug !== null && isStationSlug(slug) && at !== null && !out.has(stationPath(lang, slug))) out.set(stationPath(lang, slug), at);
  }
  return out;
}

/** The nearest spellings of a search that found nothing, with the read whose credits their names owe. */
export type NearestSpellings = { readonly names: readonly string[]; readonly read: BlockRead };

/**
 * 2.5.8 (AC 4): the names nearest what was typed when the search found nothing — `listMotorways` `q`'s `suggestions`
 * (the junction names nearest its spelling, nearest first; the API caps how many). Asked only for a text (a number
 * names motorways, never a spelling), within `ms`; null when none is given, the read failed or missed the deadline.
 * What was typed is the visitor's, so the answer is never stored.
 */
export async function nearestSpellings(lang: Lang, raw: string, o: ApiSearchOptions, ms: number): Promise<NearestSpellings | null> {
  const text = raw.trim();
  if (text === "" || /\d/u.test(text)) return null;
  const a = await within(o.cache.get<unknown>(MOTORWAYS_PATH, { q: text }, { apiLang: apiLangOf(lang), timeoutMs: ms, visitor: true }), ms);
  if (a === LATE) return null;
  const read = frameOf(a);
  const e: unknown = a.state === "fresh" || a.state === "stale" ? a.envelope : null;
  if (read === null || !isObj(e)) return null;
  const names = [...new Set(arr(e["suggestions"]).flatMap((x) => str(x) ?? []))];
  return names.length === 0 ? null : { names, read };
}

/** A held list: read as the German site (one copy for every language: names and codes only), with its own long deadline. */
async function readHeld<P extends ApiGetPath>(cache: ApiCache, path: P, params: ApiParams<P>): Promise<BlockRead | null> {
  const a = await cache.get<unknown>(path, params, { apiLang: "de", timeoutMs: SEARCH_HELD_TIMEOUT_MS });
  return frameOf(a);
}

/** A per-query read: what was typed is the visitor's, so the answer is never stored. */
async function readTyped<P extends ApiGetPath>(cache: ApiCache, lang: Lang, path: P, params: ApiParams<P>, timeoutMs: number): Promise<BlockRead | null> {
  const a = await cache.get<unknown>(path, params, { apiLang: apiLangOf(lang), timeoutMs, visitor: true });
  return frameOf(a);
}

function frameOf(a: Awaited<ReturnType<ApiCache["get"]>>): BlockRead | null {
  if (a.state !== "fresh" && a.state !== "stale") return null;
  const e = a.envelope;
  if (!isObj(e) || !isObj(e["meta"])) return null;
  const meta = metaOf(e["meta"]);
  return meta === null ? null : { data: e["data"], meta, heldMs: a.ageMs, stale: a.state === "stale" };
}

const byScore = <T extends { readonly score: number; readonly name: string }>(a: T, b: T): number => b.score - a.score || a.name.localeCompare(b.name, "de");

/** One hit per address: the first kept. */
function distinct(hits: readonly SearchHit[]): SearchHit[] {
  const seen = new Set<string>();
  return hits.filter((h) => (seen.has(h.href) ? false : (seen.add(h.href), true)));
}

/** How well a motorway matches a query: named whole 3; its number begun so, or the road a junction query starts with, 2; else 0. */
function motorwayScore(road: string, q: SearchQuery): MatchScore {
  if (road === q.road) return 3;
  if (q.roadPrefix !== null && road.slice(1).startsWith(q.roadPrefix)) return 2;
  return road === q.roadThen?.road ? 2 : 0;
}

/** The motorways a query names: the one named whole first, then those whose number begins so (the digest's `motorwayHits`). */
export function motorwayHits(lang: Lang, r: BlockRead, q: SearchQuery): SearchHit[] {
  const out: SearchHit[] = [];
  for (const row of arr(r.data)) {
    if (!isObj(row)) continue;
    const road = str(row["road"]);
    if (road === null) continue;
    const score = motorwayScore(road, q);
    if (score > 0) out.push({ kind: "motorway", name: road, where: [], href: motorwayPath(lang, road), score, family: str(row["sourceFamily"]), read: r });
  }
  return out.sort((a, b) => b.score - a.score || compareMotorways(a.name, b.name));
}

/** One junction of the held index: the LCL's name without its type word, its road, and for an interchange the roads it joins. */
export type JunctionEntry = {
  readonly road: string;
  readonly number: string | null;
  readonly name: string;
  readonly key: string;
  readonly interchange: boolean;
  readonly lat: number;
  readonly lon: number;
  readonly family: string | null;
  readonly meets: readonly string[];
  readonly canonical: { readonly road: string; readonly number: string | null; readonly name: string };
};

const RAD = Math.PI / 180;
export function metresBetween(a: { readonly lat: number; readonly lon: number }, b: { readonly lat: number; readonly lon: number }): number {
  const dLat = (b.lat - a.lat) * RAD;
  const dLon = (b.lon - a.lon) * RAD;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * RAD) * Math.cos(b.lat * RAD) * Math.sin(dLon / 2) ** 2;
  return 2 * 6_371_000 * Math.asin(Math.min(1, Math.sqrt(h)));
}

/** A junction's name as the LCL writes it, without the type word the register may put before it ("AS Passau-Nord"). */
const bareName = (n: string): string => n.replace(/^(?:AS|AK|AD|AD\.|AK\.)\s+/u, "");

/** The junction index of a `with_exits` answer, each interchange knowing its canonical point and the motorways it joins. */
export function junctionIndex(data: unknown): readonly JunctionEntry[] {
  const rows: Omit<JunctionEntry, "meets" | "canonical">[] = [];
  for (const m of arr(data)) {
    if (!isObj(m)) continue;
    const road = str(m["road"]);
    if (road === null) continue;
    const family = str(m["sourceFamily"]);
    for (const j of arr(m["exits"])) {
      if (!isObj(j)) continue;
      const name = str(j["name"]);
      const lat = num(j["lat"]);
      const lon = num(j["lon"]);
      if (name === null || lat === null || lon === null) continue;
      const bare = bareName(name);
      rows.push({ road, number: str(j["number"]), name: bare, key: searchKey(bare), interchange: INTERCHANGE_KINDS.has(String(j["kind"])), lat, lon, family });
    }
  }
  const ics = rows.filter((r) => r.interchange);
  return rows.map((r) => {
    if (!r.interchange) return { ...r, meets: [r.road], canonical: { road: r.road, number: r.number, name: r.name } };
    const same = ics.filter((o) => o.name === r.name && metresBetween(o, r) <= SAME_INTERCHANGE_M);
    const first = [...same].sort((a, b) => compareMotorways(a.road, b.road))[0] ?? r;
    const meets = [...new Set(same.map((o) => o.road))].sort(compareMotorways);
    return { ...r, meets, canonical: { road: first.road, number: first.number, name: first.name } };
  });
}

function junctionHit(lang: Lang, j: JunctionEntry, score: MatchScore, r: BlockRead): SearchHit {
  const href = motorwayExitPath(lang, j.canonical.road, junctionSlug({ number: j.canonical.number, name: j.canonical.name }));
  const where = j.interchange ? [j.meets.join(" · ")] : [j.number === null ? j.road : `${j.road} (${j.number})`];
  return { kind: "exit", name: j.name, where, href, score, family: j.family, read: r };
}

/** The junctions a query finds (the digest's `junctionHits`). */
export function junctionHits(lang: Lang, index: readonly JunctionEntry[], r: BlockRead, q: SearchQuery, near: { readonly lat: number; readonly lon: number } | null): SearchHit[] {
  if (q.road !== null) return [];
  if (q.roadThen !== null) {
    const { road, rest } = q.roadThen;
    const own = index.filter((j) => j.road === road);
    const named = own.map((j) => ({ j, s: matchScoreOfKey(j.key, rest) })).filter((x) => x.s > 0);
    if (named.length > 0) return distinct(named.map((x) => junctionHit(lang, x.j, x.s, r)).sort(byScore));
    if (near === null) return [];
    return distinct([...own].sort((a, b) => metresBetween(a, near) - metresBetween(b, near)).map((j) => junctionHit(lang, j, 2, r)));
  }
  const keys = q.junction !== null ? q.junctionKeys : q.keys;
  const asks = q.junction === null ? null : junctionWordAsks(q.junction);
  const pool = asks === null ? index : index.filter((j) => j.interchange === (asks === "interchange"));
  return distinct(
    pool
      .map((j) => ({ j, s: matchScoreOfKey(j.key, keys) }))
      .filter((x) => x.s > 0)
      .map((x) => junctionHit(lang, x.j, x.s, r))
      .sort(byScore),
  );
}

/** The Land of a road id's slug (`nw` → its AGS code). */
const landOfRoadSlug = (slug: string): string | null => {
  const i = (ROAD_LAND_SLUGS as readonly string[]).indexOf(slug);
  return i < 0 ? null : String(i + 1).padStart(2, "0");
};

/** A road page's hit for the asked key with its sort text; none when the id is no road page's or its number does not begin so. */
function roadHitOf(lang: Lang, id: string, asked: string): { readonly hit: SearchHit; readonly sort: string }[] {
  if (!isRoadId(id)) return [];
  const parts = id.split("/");
  const road = parts.at(-1) ?? "";
  if (!road.startsWith(asked)) return [];
  const score: MatchScore = road === asked ? 3 : 2;
  const ags = parts.length === 2 ? landOfRoadSlug(parts[0] ?? "") : null;
  const land = ags === null ? null : landNameOf(lang, ags);
  const label = roadLabelOfId(id);
  return [{ hit: { kind: "road", name: label, where: land === null ? [] : [land], href: roadPath(lang, id), score, family: null, read: null }, sort: `${label} ${land ?? ""}` }];
}

/** The Bundes- and Landesstraßen a typed road number names, from the road pages' ids (the digest's `roadHits`). */
export function roadHits(lang: Lang, ids: readonly string[], text: string): SearchHit[] {
  const key = roadRefKey(text);
  if (key === null || !ROAD_PAGE_KEY.test(key)) return [];
  const asked = key.toLowerCase();
  const out = ids.flatMap((id) => roadHitOf(lang, id, asked));
  out.sort((a, b) => b.hit.score - a.hit.score || a.sort.localeCompare(b.sort, "de", { numeric: true }));
  return out.map((x) => x.hit);
}

/** One station of the held index (the catalogue's station records with their fields `name`, `town`, `category`, `sourceFamily`; `name` null is no station). */
type StationEntry = { readonly slug: string; readonly name: string; readonly town: string | null; readonly category: number | null; readonly family: string | null; readonly key: string; readonly townKey: string | null };

export function stationIndex(data: unknown): readonly StationEntry[] {
  const items = isObj(data) ? arr(data["items"]) : [];
  return items.flatMap((x): StationEntry[] => {
    if (!isObj(x)) return [];
    const slug = str(x["slug"]);
    const name = str(x["name"]);
    if (slug === null || name === null || !isStationSlug(slug)) return [];
    const town = str(x["town"]);
    return [{ slug, name, town, category: num(x["category"]), family: str(x["sourceFamily"]), key: searchKey(name), townKey: town === null ? null : searchKey(town) }];
  });
}

/** Whether the catalogue's station entries can be searched: none listed, or at least one carrying its name. */
export function namesStations(data: unknown): boolean {
  const items = isObj(data) ? arr(data["items"]) : [];
  return items.length === 0 || items.some((x) => isObj(x) && str(x["name"]) !== null);
}

/** The stations a query finds: by name, then by town (at most a 1); the larger station first on a tie (the digest's `stationHits`). */
export function stationHits(lang: Lang, index: readonly StationEntry[], r: BlockRead, q: SearchQuery): SearchHit[] {
  return index
    .map((e) => ({ e, s: Math.max(matchScoreOfKey(e.key, q.stationKeys), e.townKey === null ? 0 : Math.min(1, matchScoreOfKey(e.townKey, q.stationKeys))) as MatchScore }))
    .filter((x) => x.s > 0)
    .sort((a, b) => b.s - a.s || (a.e.category ?? 9) - (b.e.category ?? 9) || a.e.name.localeCompare(b.e.name, "de"))
    .map(({ e, s }) => ({ kind: "station", name: e.name, where: e.town === null || e.town === e.name ? [] : [e.town], href: stationPath(lang, e.slug), score: s, family: e.family, read: r }));
}

/** The home at an addressable key (`?at=`), the place sheet's no-script target. */
const homeAt = (lang: Lang, key: string): string => `/${lang}?at=${key}`;

/** The Kreis as the digest said it beside a Gemeinde: none for a kreisfreie Stadt or one named like the place, else the district's name. */
export function kreisOf(kreis: string | null, name: string): string | null {
  if (kreis === null) return null;
  const k = kreis.replace(/^kreisfreie Stadt\s*/u, "").replace(/^Kreis\s+/u, "").trim();
  return k === "" || k === name ? null : k;
}

/** The Gemeinden a query finds (`listPlaces`, municipalities): their page, the home's cards at them beside it. */
export function placeHits(lang: Lang, r: BlockRead, q: SearchQuery): SearchHit[] {
  const out: SearchHit[] = [];
  for (const p of arr(r.data)) {
    if (!isObj(p) || p["kind"] !== "municipality") continue;
    const name = str(p["name"]);
    const slug = str(p["slug"]);
    const ags = str(p["ags"]);
    if (name === null || slug === null || ags === null || !/^\d{8}$/.test(ags)) continue;
    const where = [kreisOf(str(p["kreis"]), name), landNameOf(lang, ags.slice(0, 2))].filter((x): x is string => x !== null);
    out.push({ kind: "place", name, where, href: placePath(lang, slug), alt: homeAt(lang, `ags:${ags}`), score: matchScore(name, q.keys), family: str(p["sourceFamily"]), read: r });
  }
  return distinct(out);
}

/** The points of interest a query names (`listPois`): the home at each (`?at=poi:<id>`), its town beside it. */
export function poiHits(lang: Lang, r: BlockRead, q: SearchQuery): SearchHit[] {
  const out: SearchHit[] = [];
  for (const p of arr(r.data)) {
    if (!isObj(p)) continue;
    const name = str(p["name"]);
    const id = p["id"];
    const key = typeof id === "number" || typeof id === "string" ? String(id) : "";
    if (name === null || !/^[1-9]\d{0,12}$/.test(key)) continue;
    const town = str(p["place"]);
    out.push({ kind: "poi", name, where: town === null ? [] : [town], href: homeAt(lang, `poi:${key}`), score: matchScore(name, q.keys), family: str(p["sourceFamily"]), read: r });
  }
  return distinct(out);
}

/** A typed postcode: its five digits alone, as the API's postcode read takes them (never a prefix, never paged). */
export const POSTCODE_QUERY = /^\d{5}$/u;

/**
 * The postcode a query names (`listPlaces`, kind postcode, at most one row): the digest's area "code town" (the code
 * alone when no town names it), the home at the postcode (`?at=plz:<code>`), ranked as an exact name. A row whose
 * `postcode` is not the five digits asked is not listed.
 */
export function postcodeHits(lang: Lang, r: BlockRead, q: SearchQuery): SearchHit[] {
  const asked = q.text.trim();
  for (const p of arr(r.data)) {
    if (!isObj(p) || p["kind"] !== "postcode") continue;
    const code = str(p["postcode"]);
    if (code === null || code !== asked || code === "00000") continue;
    const town = str(p["name"]);
    const name = town === null || town === code ? code : `${code} ${town}`;
    return [{ kind: "area", name, where: [], href: homeAt(lang, `plz:${code}`), score: 3, family: str(p["sourceFamily"]), read: r, derived: true }];
  }
  return [];
}

/** The addresses a typed street and number find (`listAddresses`): the home at their postcode, never at the point. */
export function addressHits(lang: Lang, r: BlockRead, q: SearchQuery): SearchHit[] {
  const out: SearchHit[] = [];
  const list = isObj(r.data) ? arr(r.data["addresses"]) : [];
  for (const a of list) {
    if (!isObj(a)) continue;
    const street = str(a["street"]);
    const postcode = str(a["postcode"]);
    if (street === null || postcode === null || !/^\d{5}$/.test(postcode) || postcode === "00000") continue;
    const place = str(a["place"]);
    const name = [[street, str(a["number"])].filter((x) => x !== null).join(" "), place].filter((x) => x !== null).join(", ");
    out.push({ kind: "area", name, where: [[postcode, place].filter((x) => x !== null).join(" ")], href: homeAt(lang, `plz:${postcode}`), score: matchScore(name, q.keys), family: str(a["sourceFamily"]), read: r });
  }
  return distinct(out);
}

/** One hit as the digest's list item. */
export function itemHtml(h: SearchHit): string {
  const where = h.where.filter((x) => x.trim() !== "");
  const alt = h.alt === undefined ? "" : ` <a class="ss-alt" href="${esc(h.alt)}"></a>`;
  // a hit's own point is the server's, so it carries the server's signature: the island asks it as it is (`lib/fragment-ask.ts`)
  const g = h.at?.startsWith("pt:") === true ? signedAsk(PLACE_KEY_SCOPE, [h.at]) : {};
  const sig = g.g === undefined ? "" : ` data-g="${g.g}"`;
  return (
    `<li class="place-sug place-sug--${h.kind}"><a class="place-opt" href="${esc(h.href)}"${h.at === undefined ? "" : ` data-at="${esc(h.at)}" data-kind="${h.kind}"${sig}`}>` +
    `<span class="place-opt__name" translate="no">${esc(h.name)}</span>` +
    (where.length === 0 ? "" : ` <span class="place-opt__where">· <span translate="no">${where.map((x) => esc(x)).join(", ")}</span></span>`) +
    `</a>${alt}</li>`
  );
}

/** The credit lines the shown names owe: per read, the attribution of each family its shown hits carry, each line once. */
export function creditsHtml(lang: Lang, hits: readonly SearchHit[]): string {
  const lines: string[] = [];
  const reads = [...new Set(hits.map((h) => h.read).filter((r): r is BlockRead => r !== null))];
  for (const r of reads) {
    const families = new Set(hits.filter((h) => h.read === r && h.family !== null).map((h) => h.family));
    const list: Attribution[] = r.meta.attribution.filter((a) => families.has(a.family));
    const c: RenderContext = { lang, meta: r.meta, heldS: Math.floor(r.heldMs / 1000) };
    for (const a of list) lines.push(creditLine(c, a));
    const sa = list.find((a) => a.shareAlike);
    if (sa !== undefined) lines.push(adapterLine(c, sa));
    // the § 4.6 offer of the share-alike source a derived row came from, where the API's attribution names one
    const derived = new Set(hits.filter((h) => h.read === r && h.derived === true && h.family !== null).map((h) => h.family));
    for (const a of list) if (derived.has(a.family) && a.shareAlike && a.shareAlikeOffer !== null && /^https:\/\//u.test(a.shareAlikeOffer)) lines.push(offerOsmHtml(lang, a.shareAlikeOffer));
  }
  return [...new Set(lines)].join("");
}

/** Whether a hit may be named: its name's family carries its line in the answer it came from (a withheld family's does not). */
export const attributed = (h: SearchHit): boolean => h.family === null || h.read === null || h.read.meta.attribution.some((a) => a.family === h.family);

export type ApiSearchOptions = {
  readonly cache: ApiCache;
  /** The deadline of each kind; the digest's (`SEARCH_SUGGEST_DEADLINE_MS`, `SEARCH_RESULTS_DEADLINE_MS`) by default. */
  readonly deadlineMs?: number;
  /** #1158: the header's list — each station found carries its point (`SearchHit.at`) where `listStations` gives one. */
  readonly stationPoints?: boolean;
};

/** The ask's slice of each kind: a suggestion list's first few, or a results page's page. */
export const SUGGEST_PER_KIND = SETTINGS.searchSuggestPerKind;
export const RESULTS_PER_PAGE = SETTINGS.searchResultsPerPage;

/**
 * The digest's kinds for what was typed, from the API: null when it is no query. A kind whose read failed, was refused
 * or missed its deadline is in `partial`; a kind that answered with nothing is simply absent.
 */
export async function apiSiteSearch(lang: Lang, raw: string, ask: ApiSearchAsk, o: ApiSearchOptions): Promise<ApiSearchAnswer | null> {
  const q = parseSearchQuery(raw);
  if (q === null) return null;
  const ms = o.deadlineMs ?? (ask.full ? SEARCH_RESULTS_DEADLINE_MS : SEARCH_SUGGEST_DEADLINE_MS);
  const want = (k: ApiSearchKind): boolean => !ask.full || ask.kind === null || ask.kind === k;
  const asks = searchAsks(lang, q, o, ms, want);
  const answers = await Promise.all(asks.map((a) => within(a.run(), ms).then((v) => ({ a, v }))));
  const { partial, found } = foundOf(answers, ask, want);
  const groups = API_SEARCH_KINDS.filter((k) => found.has(k)).map((k) => {
    const g = found.get(k) ?? { hits: [], total: 0 };
    return { kind: k, best: g.hits.reduce((m, h) => Math.max(m, h.score), 0), total: g.total, items: g.hits.map(itemHtml).join("") };
  });
  const shown = [...found.values()].flatMap((g) => g.hits);
  return { groups, partial: API_SEARCH_KINDS.filter((k) => partial.includes(k)), credits: shown.length === 0 ? "" : creditsHtml(lang, shown) };
}

/** An ask's hits per kind, and the kinds one of its parts could not answer (`missing`: said, the rest listed). */
type AskAnswer = Partial<Record<ApiSearchKind, SearchHit[]>> & { readonly missing?: readonly ApiSearchKind[] };
type SearchAsk = { readonly kinds: readonly ApiSearchKind[]; readonly run: () => Promise<AskAnswer> };
const need = (r: BlockRead | null): BlockRead => {
  if (r === null) throw new Error("no answer");
  return r;
};

/** The point the place a junction query names lies at ("A9 Allershausen"), for the junctions near it; null without one. */
function placePointOf(near: BlockRead | null): { readonly lat: number; readonly lon: number } | null {
  const g = near === null ? undefined : arr(near.data).find(isObj);
  const loc = g !== undefined && isObj(g["location"]) ? g["location"] : null;
  const lat = loc === null ? null : num(loc["lat"]);
  const lon = loc === null ? null : num(loc["lon"]);
  return lat !== null && lon !== null ? { lat, lon } : null;
}

/** The junctions a query finds, from the held index with exits and, for "A9 Allershausen", the place's point. */
async function exitHitsOf(lang: Lang, q: SearchQuery, o: ApiSearchOptions, ms: number): Promise<SearchHit[]> {
  const [r, near] = await Promise.all([
    readHeld(o.cache, MOTORWAYS_PATH, { with_exits: true }),
    q.roadThen === null ? Promise.resolve(null) : readTyped(o.cache, lang, "/v1/places", { q: q.roadThen.rest[0] ?? "", kind: "municipality", limit: 1 }, ms),
  ]);
  const held = need(r);
  return junctionHits(lang, junctionIndex(held.data), held, q, placePointOf(near));
}

/**
 * Every record of a held catalogue (viafrei-web#90): the API answers 1 000 records unless asked for more, and the
 * station catalogue holds about 8 500, so each page is asked at the contract's largest and every next page followed.
 * Null (the kind missing, never a cut list) when a page is not given or not a catalogue page, when the pages state
 * different totals, or when they do not add up to the stated total. The frame (meta, age) is the first page's.
 */
export async function readHeldCatalogue(cache: ApiCache, kind: "stations" | "roads", o: { readonly timeoutMs?: number } = {}): Promise<BlockRead | null> {
  const items: unknown[] = [];
  const credits: Attribution[] = [];
  let first: BlockRead | null = null;
  let total: number | null = null;
  let cursor: string | undefined;
  for (let page = 0; page < CATALOGUE_MAX_PAGES; page++) {
    const params = { kind, limit: CATALOGUE_PAGE_LIMIT, ...(cursor === undefined ? {} : { cursor }) };
    const a = await cache.get<unknown>(CATALOGUE_PATH, params, { apiLang: "de", timeoutMs: o.timeoutMs ?? SEARCH_HELD_TIMEOUT_MS });
    const r = frameOf(a);
    if (r === null || (a.state !== "fresh" && a.state !== "stale")) return null;
    const d = r.data;
    if (!isObj(d) || !Array.isArray(d["items"]) || typeof d["total"] !== "number" || (total !== null && d["total"] !== total)) return null;
    total = d["total"];
    first ??= r;
    const page: readonly unknown[] = d["items"];
    items.push(...page);
    const e = a.envelope;
    const next = nextCursorOf(isObj(e) && isObj(e["meta"]) ? e["meta"]["page"] : undefined);
    // each page credits the families of its own entries: the list credits every page's, once each
    for (const x of r.meta.attribution) if (!credits.some((y) => y.family === x.family)) credits.push(x);
    if (next === null) return items.length === total ? { ...first, meta: { ...first.meta, attribution: credits }, data: { ...(first.data as Record<string, unknown>), items } } : null;
    cursor = next;
  }
  return null;
}

/** The road pages' ids of the held catalogue. */
async function roadIdsOf(o: ApiSearchOptions): Promise<string[]> {
  const r = need(await readHeldCatalogue(o.cache, "roads"));
  return (isObj(r.data) ? arr(r.data["items"]) : []).flatMap((x) => (isObj(x) && typeof x["slug"] === "string" ? [x["slug"]] : []));
}

/** The digest's place list (`suggestPlaces`): at most eight entries across places, areas and points of interest. */
export const PLACE_SUGGEST_LIMIT = SETTINGS.searchPlaceSuggestLimit;
/** The digest's addresses in that list (`ADDRESS_SUGGEST_LIMIT`). */
export const ADDRESS_SUGGEST_LIMIT = SETTINGS.searchAddressSuggestLimit;
/** The digest's districts in that list (`place-pick.ts` `DISTRICT_SUGGEST_LIMIT`). */
export const DISTRICT_SUGGEST_LIMIT = SETTINGS.searchDistrictSuggestLimit;
/** The digest's points of interest in that list (`place-pick.ts` `POI_SUGGEST_LIMIT`). */
export const POI_SUGGEST_LIMIT = SETTINGS.searchPoiSuggestLimit;
/** The kinds the place list answers, as the digest's one read answers them. */
const PLACE_LIST_KINDS: readonly ApiSearchKind[] = ["place", "area", "poi"];
/** The digest's ranks (`rankSuggestions`): an address, a Gemeinde named exactly, a district named exactly, a prefix, the rest. */
const RANK = { address: 0, town: 1, exact: 2, prefix: 3, fuzzy: 4 } as const;

/** How many city districts the district read asks: the API's largest `limit` for `listPlaces`, so the five listed are chosen from more. */
export const DISTRICT_ASK_LIMIT = SETTINGS.searchDistrictAskLimit;

/** Whether a query asks for city districts at all (the digest's `suggestDistricts`): three letters at least, not digits alone. */
export function asksDistricts(q: SearchQuery): boolean {
  const folded = searchKey(q.text);
  return folded.length >= 3 && !/^\d+$/u.test(folded);
}

/**
 * The city districts a query names (`listPlaces`, kind locality), as the digest's `suggestDistricts` lists them:
 * "name, town", the home's cards for the district (`?at=dst:<geonameid>`, the digest's pick key, whose cards are
 * titled with the district). Only a name that IS the text or begins with it is a district match (the API also answers
 * names holding the text as a part, which the digest never listed). Exact names first, then the larger district (the
 * digest ranks namesakes by their Gemeinde's population, which a district row does not carry; its own population is
 * the nearest the API gives), else the API's order; five at most.
 *
 * The key is `PlaceItem.geonameId`, which the API gives every city district and only those: a locality without it is
 * no city district (an island, kind locality too) and is not one the district list offers.
 */
export function districtHits(lang: Lang, r: BlockRead, q: SearchQuery): SearchHit[] {
  const out: { readonly hit: SearchHit; readonly population: number; readonly i: number }[] = [];
  for (const p of arr(r.data)) {
    if (!isObj(p) || p["kind"] !== "locality") continue;
    const name = str(p["name"]);
    const id = p["geonameId"];
    const key = typeof id === "number" && Number.isInteger(id) ? String(id) : "";
    if (name === null || !/^[1-9]\d{0,9}$/.test(key)) continue;
    const score = matchScore(name, q.keys);
    if (score < 2) continue;
    const town = str(p["partOf"]);
    const label = town === null || town === name ? name : `${name}, ${town}`;
    const hit: SearchHit = { kind: "area", name: label, where: [], href: homeAt(lang, `dst:${key}`), score, family: str(p["sourceFamily"]), read: r };
    out.push({ hit, population: num(p["population"]) ?? -1, i: out.length });
  }
  const ranked = out.sort((a, b) => b.hit.score - a.hit.score || b.population - a.population || a.i - b.i).map((x) => x.hit);
  return distinct(ranked).slice(0, DISTRICT_SUGGEST_LIMIT);
}

/**
 * The digest's place list for what was typed (viafrei-web#90, `suggestPlaces` + `placeHits`): ONE ranked list of at
 * most eight, split into places, areas and points of interest. Its order is the digest's: the addresses an
 * address-shaped query finds, a Gemeinde named exactly, a district named exactly, the Gemeinden and districts the name
 * begins, then the points of interest (one named exactly ranks with the exact names while no Gemeinde begins with the
 * text), then every other Gemeinde; stable inside a rank. A point of interest bearing a listed Gemeinde's very name is
 * not offered beside it, and a query of one word offers a point of interest only by its exact name, as the digest's
 * nationwide read. So a town's name ("Berlin") lists the town and its districts, never 25 same-named shops.
 * The sizes are the digest's: towns by prefix 8, districts 5, points of interest 3, addresses 3.
 *
 * As the digest bounds each part on its own: the towns not answering leave all three kinds missing (the ask fails);
 * the districts, the points of interest or the addresses not answering leave that part out and its kind in `missing`
 * (the page says some results are not shown), the rest listed.
 *
 * Deliberately not the digest's: its list also ranks railway stations as fuzzy entries, which its results page then
 * dropped for the station kind's own group (the catalogue's here).
 *
 * A typed postcode (five digits alone) also asks the API's postcode read (`listPlaces` kind postcode, limit 1, never
 * paged or prefixed) and lists its one row as an area ranked with the exact names, deduplicated against an address's
 * area at the same postcode; the read not answering leaves the areas missing.
 */
async function placeListOf(lang: Lang, q: SearchQuery, o: ApiSearchOptions, ms: number): Promise<AskAnswer> {
  const addressShaped = /\d/u.test(q.text) && q.text.length >= 5;
  const postcodeShaped = POSTCODE_QUERY.test(q.text.trim());
  const districtShaped = asksDistricts(q);
  const [towns, districts, pois, addresses, postcodes] = await Promise.all([
    readTyped(o.cache, lang, "/v1/places", { q: q.text, kind: "municipality", limit: PLACE_SUGGEST_LIMIT }, ms),
    districtShaped ? readTyped(o.cache, lang, "/v1/places", { q: q.text, kind: "locality", limit: DISTRICT_ASK_LIMIT }, ms) : Promise.resolve(null),
    readTyped(o.cache, lang, "/v1/pois", { name: q.text, limit: POI_SUGGEST_LIMIT }, ms),
    addressShaped ? readTyped(o.cache, lang, "/v1/addresses", { q: q.text, limit: ADDRESS_SUGGEST_LIMIT }, ms) : Promise.resolve(null),
    postcodeShaped ? readTyped(o.cache, lang, "/v1/places", { q: q.text.trim(), kind: "postcode", limit: 1 }, ms) : Promise.resolve(null),
  ]);
  const townHits = placeHits(lang, need(towns), q);
  const missing: ApiSearchKind[] = [];
  const part = (r: BlockRead | null, kind: ApiSearchKind): BlockRead | null => {
    if (r === null) missing.push(kind);
    return r;
  };
  const addressRead = addressShaped ? part(addresses, "area") : null;
  const postcodeRead = postcodeShaped ? part(postcodes, "area") : null;
  const districtRead = districtShaped ? part(districts, "area") : null;
  const poiRead = part(pois, "poi");
  const ranked: { readonly h: SearchHit; readonly rank: number }[] = [];
  if (addressRead !== null) for (const h of addressHits(lang, addressRead, q)) ranked.push({ h, rank: RANK.address });
  for (const h of townHits) if (h.score === 3) ranked.push({ h, rank: RANK.town });
  if (postcodeRead !== null) {
    // the digest's dedupe key: one area per postcode, an address's area at it kept first
    const listed = new Set(ranked.map((x) => x.h.href));
    for (const h of postcodeHits(lang, postcodeRead, q)) if (!listed.has(h.href)) ranked.push({ h, rank: RANK.exact });
  }
  if (districtRead !== null) for (const h of districtHits(lang, districtRead, q)) ranked.push({ h, rank: h.score === 3 ? RANK.exact : RANK.prefix });
  const prefixTowns = townHits.filter((h) => h.score === 2);
  for (const h of prefixTowns) ranked.push({ h, rank: RANK.prefix });
  const townNames = new Set(townHits.filter((h) => h.score >= 2).map((h) => searchKey(h.name)));
  // one word nationwide is a point of interest's exact name only (the digest's `POI_EXACT_SQL`): "Berlin" lists no "Berlin Imbiss"
  const oneWord = !/\s/u.test(q.text.trim());
  for (const h of poiRead === null ? [] : poiHits(lang, poiRead, q)) {
    if (townNames.has(searchKey(h.name)) || (oneWord && h.score !== 3)) continue;
    ranked.push({ h, rank: h.score === 3 && prefixTowns.length === 0 ? RANK.exact : RANK.fuzzy });
  }
  for (const h of townHits) if (h.score < 2) ranked.push({ h, rank: RANK.fuzzy });
  const list = ranked
    .map((x, i) => ({ ...x, i }))
    .sort((a, b) => a.rank - b.rank || a.i - b.i)
    .slice(0, PLACE_SUGGEST_LIMIT)
    .map((x) => x.h);
  return { place: list.filter((h) => h.kind === "place"), area: list.filter((h) => h.kind === "area"), poi: list.filter((h) => h.kind === "poi"), missing };
}

/** One read per kind wanted, each written as that kind's hits. */
function searchAsks(lang: Lang, q: SearchQuery, o: ApiSearchOptions, ms: number, want: (k: ApiSearchKind) => boolean): SearchAsk[] {
  const asks: SearchAsk[] = [];
  if (want("motorway")) asks.push({ kinds: ["motorway"], run: async () => ({ motorway: motorwayHits(lang, need(await readHeld(o.cache, MOTORWAYS_PATH, {})), q) }) });
  if (want("road")) asks.push({ kinds: ["road"], run: async () => ({ road: roadHits(lang, await roadIdsOf(o), q.text) }) });
  if (want("exit")) asks.push({ kinds: ["exit"], run: async () => ({ exit: await exitHitsOf(lang, q, o, ms) }) });
  // #1158: the stations' points, asked beside the held catalogue (never after it), for the header's list only
  const pointsOf = want("station") && o.stationPoints === true ? stationPointsOf(lang, q, o, ms) : Promise.resolve(null);
  if (want("station")) asks.push({ kinds: ["station"], run: async () => {
    const r = need(await readHeldCatalogue(o.cache, "stations"));
    // a catalogue whose entries carry no name (`CatalogueEntry.name` null on every entry) finds nothing: missing, never guessed
    if (!namesStations(r.data)) throw new Error("the stations' catalogue names no station");
    const hits = stationHits(lang, stationIndex(r.data), r, q);
    const points = hits.length > 0 ? await pointsOf : null;
    return { station: points === null ? hits : hits.map((h): SearchHit => {
      const at = points.get(h.href);
      return at === undefined ? h : { ...h, at };
    }) };
  } });
  // places, areas and points of interest: the digest's ONE place list (viafrei-web#90), asked once for any of them
  if (PLACE_LIST_KINDS.some(want)) asks.push({ kinds: PLACE_LIST_KINDS, run: () => placeListOf(lang, q, o, ms) });
  return asks;
}

/** The kinds found, each page's hits with its total, and the kinds whose read did not answer in time. */
function foundOf(answers: readonly { readonly a: SearchAsk; readonly v: AskAnswer | symbol }[], ask: ApiSearchAsk, want: (k: ApiSearchKind) => boolean): { readonly partial: readonly ApiSearchKind[]; readonly found: ReadonlyMap<ApiSearchKind, { readonly hits: readonly SearchHit[]; readonly total: number }> } {
  const partial: ApiSearchKind[] = [];
  const found = new Map<ApiSearchKind, { readonly hits: readonly SearchHit[]; readonly total: number }>();
  for (const { a, v } of answers) {
    if (typeof v === "symbol") {
      partial.push(...a.kinds.filter(want));
      continue;
    }
    const missing: readonly ApiSearchKind[] = v.missing ?? [];
    partial.push(...missing.filter(want));
    // the place list answers places, areas and points of interest at once: only the kinds wanted are kept
    for (const k of a.kinds.filter(want)) {
      const all = (v[k] ?? []).filter(attributed);
      const from = ask.full ? (Math.max(1, ask.page) - 1) * RESULTS_PER_PAGE : 0;
      const hits = all.slice(from, from + (ask.full ? RESULTS_PER_PAGE : SUGGEST_PER_KIND));
      if (hits.length > 0) found.set(k, { hits, total: all.length });
    }
  }
  return { partial, found };
}

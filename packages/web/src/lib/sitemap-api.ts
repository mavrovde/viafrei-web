/**
 * The sitemaps' lists from viafrei-api (viafrei-web#13): the same files, the same
 * addresses and the same lastmod as the digest's lists give them (`site/sitemaps.ts` writes both), read from
 * GET /v1/catalogue/{kind} (places, exits, stations, roads, states) and the released GET /v1/motorways.
 *
 * - **What is listed**: the de and en files robots.txt names, nothing else (viafrei-web#49): the place, motorway, exit, station,
 *   road and Land files and the index. The charging, fuel and stop files (owner 2026-12-21) read their kinds one part
 *   at a time through their own cache (`sitemap-parts.ts`), never through this one.
 * - **The days**: an exit's is the Europe/Berlin day its live state last moved (the digest's exit register), a
 *   station's, road's and Land's the UTC day its record last changed (the digest's lists); the place and motorway
 *   files keep their template's day. A record without one (`lastModified: null`) gives the template's day or none.
 * - **The site's own cache** (the owner's decision 12): one cache for these lists alone, so a page's reads never evict
 *   them and they never evict a page's. A list is asked at most every `CATALOGUE_RULE.freshMs` (hours), revalidated by
 *   its ETag, and kept for `maxStaleMs` while the API fails; its heap is bounded by `SITEMAP_API_BUDGET_BYTES`. The API
 *   reads the exits live, so the hours are the site's (owner decision). A list read with the deadline the digest's
 *   lists had (`SITEMAP_API_TIMEOUT_MS`): no visitor waits on a sitemap.
 * - **Failing**: a list the API does not give (and the cache no longer holds) is null, and the route answers what the
 *   digest's path answers then: the last body this process built, else the 503 (`sitemap-held.ts`). A list whose
 *   pages do not add up to the stated total, or with a record the page rules refuse, is no list: never a shorter
 *   urlset, which would tell an index that pages had gone.
 * - **Skipped, not refused**: an exit record that is not `<road>/<segment>` in the register's shape is skipped and
 *   the rest of the exit file stands, as the digest's exit register skips a malformed line (`exitEntriesOf`); so are a
 *   place slug no place page takes (`placeSlugsOf`) and a motorway that is no road number (`readMotorwayRoads`). The station, road and Land files refuse their whole list for one bad record.
 */
import { createApiCache, siteApiLimiter, type ApiCache, type CacheRule } from "../api/cache.js";
import { heapShareBytes } from "./heap-budget.js";
import { STATES, isStateSlug } from "../site/states.js";
import { isPlaceSlug } from "../site/places.js";
import { isStationSlug } from "../site/stations.js";
import { isRoadId } from "../site/roads.js";
import { MOTORWAY_NUMBER } from "../site/motorways.js";
import { berlinDay } from "../site/lastmod-map.js";
import { PLACE_SITEMAP_MIN_POPULATION } from "../site/discovery.js";
import { EXIT_SEGMENT, type ExitRegisterEntry } from "./motorway.js";
import { codeUnitOrder } from "./text-scan.js";
import { SETTINGS } from "./settings.js";

/** The catalogue's kinds read whole through this cache; the parted kinds (charging, fuel, stops) are `sitemap-parts.ts`'s. */
export type SitemapCatalogueKind = "places" | "exits" | "stations" | "roads" | "states";
export const CATALOGUE_PATH = "/v1/catalogue/{kind}" as const;
export const MOTORWAYS_PATH = "/v1/motorways" as const;

/** Asked at most every three hours; the last good list kept a day while the API fails. */
export const CATALOGUE_RULE: CacheRule = { freshMs: SETTINGS.catalogueFreshMs, maxStaleMs: SETTINGS.catalogueMaxStaleMs };
/** The lists' own heap: every list of every kind at once (the stations' ~8,500 records are about 0.6 MB of JSON), with room, at most; a share of the old space (viafrei-web#116). */
export const SITEMAP_API_BUDGET_BYTES = heapShareBytes("sitemap", SETTINGS.sitemapStoreCeilingBytes);
/** The digest's lists were read with 8 s (`INDEX_TIMEOUT_MS`); the API's are given the same. */
export const SITEMAP_API_TIMEOUT_MS = SETTINGS.sitemapApiTimeoutMs;
/** The most the API gives in one page, and the most pages followed (a cursor that never ends is no list). */
export const CATALOGUE_PAGE_LIMIT = SETTINGS.cataloguePageLimit;
export const CATALOGUE_MAX_PAGES = SETTINGS.catalogueMaxPages;

let shared: { readonly url: string; readonly cache: ApiCache } | null = null;

/**
 * The sitemaps' own cache per API origin, for the life of the process. One process's: web runs one replica today;
 * should web run several replicas, each would hold and refresh its own copy at its own times, so a page served by one
 * and a file served by another could stand on two reads up to `CATALOGUE_RULE.freshMs` apart. Within one process
 * they read one list.
 */
export function sitemapApiCache(apiUrl: string): ApiCache {
  if (shared?.url !== apiUrl) {
    shared = {
      url: apiUrl,
      cache: createApiCache({ baseUrl: apiUrl, budgetBytes: SITEMAP_API_BUDGET_BYTES, name: "sitemap", limiter: siteApiLimiter(), background: true, maxTimeoutMs: SITEMAP_API_TIMEOUT_MS, defaultRule: CATALOGUE_RULE, rules: { [CATALOGUE_PATH]: CATALOGUE_RULE, [MOTORWAYS_PATH]: CATALOGUE_RULE } }),
    };
  }
  return shared.cache;
}

/** One record of the catalogue as the API states it. */
export type CatalogueRow = { readonly slug: string; readonly lastModified: string | null };

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
/** An instant the API states (RFC 3339 with its zone), or null; anything else is no instant. */
const INSTANT = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?(?:Z|[+-]\d{2}:\d{2})$/;
const instantOf = (v: unknown): Date | null | undefined => {
  if (v === null) return null;
  if (typeof v !== "string" || !INSTANT.test(v)) return undefined;
  const d = new Date(v);
  return Number.isNaN(d.getTime()) ? undefined : d;
};

/** One catalogue page's rows with the catalogue's total; null when the page is not of that kind or a row is malformed. */
export function cataloguePageOf(d: unknown, kind: string): { readonly total: number; readonly rows: readonly CatalogueRow[] } | null {
  if (!isObj(d) || d["kind"] !== kind || !Array.isArray(d["items"]) || typeof d["total"] !== "number" || !Number.isInteger(d["total"]) || d["total"] < 0) return null;
  const rows: CatalogueRow[] = [];
  for (const it of d["items"]) {
    if (!isObj(it) || typeof it["slug"] !== "string" || it["slug"] === "") return null;
    const at = instantOf(it["lastModified"]);
    if (at === undefined) return null;
    rows.push({ slug: it["slug"], lastModified: at === null ? null : at.toISOString() });
  }
  return { total: d["total"], rows };
}

/** The next page's cursor, or null when the answer says there is none. */
export const nextCursorOf = (p: unknown): string | null => (isObj(p) && p["hasMore"] === true && typeof p["nextCursor"] === "string" && p["nextCursor"] !== "" ? p["nextCursor"] : null);

/**
 * Every record of `kind`, following the catalogue's cursor; null when a page is not given, is not the kind asked, holds
 * a record without a slug or with a lastModified that is no instant, or when the pages do not add up to the stated
 * total. The language is not part of the answer (slugs and instants): one read serves both sitemap languages.
 */
export async function readCatalogue(cache: ApiCache, kind: SitemapCatalogueKind, timeoutMs: number = SITEMAP_API_TIMEOUT_MS): Promise<readonly CatalogueRow[] | null> {
  const rows: CatalogueRow[] = [];
  let cursor: string | undefined;
  let total: number | null = null;
  for (let page = 0; page < CATALOGUE_MAX_PAGES; page++) {
    const params = { kind, limit: CATALOGUE_PAGE_LIMIT, ...(cursor === undefined ? {} : { cursor }), ...(kind === "places" ? { min_population: PLACE_SITEMAP_MIN_POPULATION } : {}) };
    // the stations are asked as the station pages ask them (`readHeldCatalogue`: German), so one held answer serves both
    const a = await cache.get<unknown, typeof CATALOGUE_PATH>(CATALOGUE_PATH, params, { timeoutMs, ...(kind === "stations" ? { apiLang: "de" as const } : {}) });
    if (a.state !== "fresh" && a.state !== "stale") return null;
    const got = cataloguePageOf(a.envelope.data, kind);
    if (got === null || (total !== null && got.total !== total)) return null;
    total = got.total;
    for (const row of got.rows) rows.push(row);
    const next = nextCursorOf((a.envelope.meta as { readonly page?: unknown }).page);
    if (next === null) return rows.length === total ? rows : null;
    cursor = next;
  }
  return null;
}

/** The UTC day of an instant (the digest's station, road and Land lists: `toISOString().slice(0, 10)`). */
const utcDay = (iso: string | null): string | null => (iso === null ? null : iso.slice(0, 10));

/** The place file's slugs, in the catalogue's order (largest first); null for none (the digest's rule: no empty file). */
export function placeSlugsOf(rows: readonly CatalogueRow[]): readonly string[] | null {
  const slugs = rows.map((r) => r.slug).filter(isPlaceSlug);
  return slugs.length === 0 ? null : slugs;
}

/**
 * The exit file's entries: `<road>/<segment>` read as the digest's register reads its lines (a record in no such
 * shape is left out, never guessed), the day the Berlin day of the record's last change.
 */
export function exitEntriesOf(rows: readonly CatalogueRow[]): readonly ExitRegisterEntry[] {
  const out: ExitRegisterEntry[] = [];
  for (const r of rows) {
    const [road, segment, ...rest] = r.slug.split("/");
    const upper = (road ?? "").toUpperCase();
    if (segment === undefined || rest.length > 0 || !MOTORWAY_NUMBER.test(upper) || !EXIT_SEGMENT.test(segment)) continue;
    out.push({ road: upper, slug: segment, day: r.lastModified === null ? null : berlinDay(new Date(r.lastModified)) });
  }
  return out;
}

/** The exit entries of the last whole exit catalogue this process read: what the exit file and the pages fall back to. */
let heldExits: readonly ExitRegisterEntry[] | null = null;
/** The API origin whose exit catalogue `warmExitCatalogue` has asked. */
let warmed: string | null = null;
/** The warm-up's next try. */
let warmTimer: NodeJS.Timeout | undefined;

/** The exit list, `held` when the catalogue gave none now and this is the last one this process read whole. */
export type ExitList = { readonly entries: readonly ExitRegisterEntry[]; readonly held: boolean };

/**
 * The exit list the exit file and the exit pages' robots BOTH read (viafrei-web#13 review): the catalogue's, else
 * (a failure past the cache's day, a 4xx, a malformed or short list, a list with no exit in it: the motorways have
 * exits, so an empty one is an answer gone wrong and would take every exit page out of an index) the last list this process read whole, held for
 * the life of the process as the exit file's last body is (`sitemap-held.ts`); null when the process never read one.
 * One list for both, so a page is never noindex while the file still lists it, nor the reverse.
 */
export async function readExits(cache: ApiCache, timeoutMs: number = SITEMAP_API_TIMEOUT_MS): Promise<ExitList | null> {
  const rows = await readCatalogue(cache, "exits", timeoutMs);
  const entries = rows === null ? [] : exitEntriesOf(rows);
  if (entries.length > 0) {
    heldExits = entries;
    return { entries, held: false };
  }
  // a 200 that gave no list is kept for the rule's fresh hours like any answer: dropped, so the next read asks the API
  cache.forget(CATALOGUE_PATH, { kind: "exits", limit: CATALOGUE_PAGE_LIMIT }, {});
  return heldExits === null ? null : { entries: heldExits, held: true };
}

/**
 * What the exit list says of an exit page: it lists it, it does not, or nobody can say yet. "unknown" is never "not
 * listed": a page dropped from an index because this process has not read the list is a page lost for nothing.
 */
export type ExitVerdict = "listed" | "unlisted" | "unknown";

/**
 * What the exit list (`readExits`) says of `<road>/<segment>`: the exit page's robots (viafrei-web#13), from the list
 * the exit file reads. "unknown" when no list answers within `timeoutMs` and the process holds none: the exit file is
 * a 503 then, and so is the page for a client that is no person (`exitUndecidedFor`). The page is `no-store`; the
 * exit file is sent with `max-age=3600` (`XML_HEADERS`), so a copy of the file a reader kept can trail the page's
 * list by at most that hour.
 */
export async function exitVerdict(cache: ApiCache, road: string, segment: string, timeoutMs: number = SITEMAP_API_TIMEOUT_MS): Promise<ExitVerdict> {
  const list = await readExits(cache, timeoutMs);
  if (list === null) return "unknown";
  const upper = road.toUpperCase();
  return list.entries.some((e) => e.road === upper && e.slug === segment) ? "listed" : "unlisted";
}

/** The pause between two tries of the exit list's warm-up, while the process holds none. */
export const EXITS_WARM_PAUSE_MS = SETTINGS.exitsWarmPauseMs;

/**
 * Asks the exit catalogue from the process's first request (the readiness probe's, before any visitor), with the
 * list's own deadline: an exit page reads the list under the page's short deadline, which a cold read of the whole
 * catalogue misses. A read that gives no list is asked again after `EXITS_WARM_PAUSE_MS`, one at a time, until the
 * process holds one (this read's, a page's or the exit file's); then it ends. Idempotent per API origin.
 */
export function warmExitCatalogue(apiUrl: string): void {
  if (warmed === apiUrl) return;
  warmed = apiUrl;
  clearTimeout(warmTimer);
  const ask = async (): Promise<void> => {
    if (heldExits === null) await readExits(sitemapApiCache(apiUrl)).catch(() => null);
    if (heldExits !== null || warmed !== apiUrl) return;
    warmTimer = setTimeout(() => void ask(), EXITS_WARM_PAUSE_MS);
    warmTimer.unref();
  };
  void ask();
}

/** Forget the held exit list and the warm-up (tests: each starts from an empty process). */
export function clearHeldExits(): void {
  heldExits = null;
  warmed = null;
  clearTimeout(warmTimer);
}

/** The station file's entries; null when a record is no station page or none is listed (the digest's list: one bad line, no list). */
export function stationEntriesOf(rows: readonly CatalogueRow[]): readonly { readonly slug: string; readonly day: string | null }[] | null {
  if (rows.length === 0 || rows.some((r) => !isStationSlug(r.slug))) return null;
  return rows.map((r) => ({ slug: r.slug, day: utcDay(r.lastModified) }));
}

/** The road file's entries; null when a record is no road page or none is listed. */
export function roadEntriesOf(rows: readonly CatalogueRow[]): readonly { readonly id: string; readonly day: string | null }[] | null {
  if (rows.length === 0 || rows.some((r) => !isRoadId(r.slug))) return null;
  return rows.map((r) => ({ id: r.slug, day: utcDay(r.lastModified) }));
}

/** The Land file's sixteen in their official order; null unless the catalogue gives exactly the sixteen. */
export function stateEntriesOf(rows: readonly CatalogueRow[]): readonly { readonly slug: string; readonly day: string | null }[] | null {
  if (rows.length !== STATES.length || new Set(rows.map((r) => r.slug)).size !== STATES.length || rows.some((r) => !isStateSlug(r.slug))) return null;
  const order = new Map(STATES.map((s, i) => [s.slug, i]));
  return [...rows].sort((a, b) => (order.get(a.slug) ?? 0) - (order.get(b.slug) ?? 0)).map((r) => ({ slug: r.slug, day: utcDay(r.lastModified) }));
}

/** The motorway file's roads from GET /v1/motorways (by road number, as the register lists them); null for none. */
export async function readMotorwayRoads(cache: ApiCache, timeoutMs: number = SITEMAP_API_TIMEOUT_MS): Promise<readonly string[] | null> {
  const a = await cache.get<unknown, typeof MOTORWAYS_PATH>(MOTORWAYS_PATH, {}, { apiLang: "de", timeoutMs });
  if ((a.state !== "fresh" && a.state !== "stale") || !Array.isArray(a.envelope.data)) return null;
  const roads = a.envelope.data.flatMap((m: unknown) => (isObj(m) && typeof m["road"] === "string" && MOTORWAY_NUMBER.test(m["road"]) ? [m["road"]] : []));
  return roads.length === 0 ? null : roads;
}

/** The newest day of a file's entries, or null when none is known (the index's lastmod of the file). */
export const newestOf = (xs: readonly { readonly day: string | null }[] | null): string | null =>
  xs === null ? null : (xs.map((x) => x.day).filter((d): d is string => d !== null).sort(codeUnitOrder).at(-1) ?? null);

/** The kinds the index reads to date its files (the place and motorway files keep their template's day); `site`: the cache the station pages hold the stations in. */
export async function readIndexDays(cache: ApiCache, site: ApiCache = cache): Promise<{ readonly exits: string | null; readonly stations: string | null; readonly roads: string | null; readonly states: string | null }> {
  const [exits, stations, roads, states] = await Promise.all([readCatalogue(cache, "exits"), readCatalogue(site, "stations"), readCatalogue(cache, "roads"), readCatalogue(cache, "states")]);
  return {
    exits: exits === null ? null : newestOf(exitEntriesOf(exits)),
    stations: stations === null ? null : newestOf(stationEntriesOf(stations)),
    roads: roads === null ? null : newestOf(roadEntriesOf(roads)),
    states: states === null ? null : newestOf(stateEntriesOf(states)),
  };
}

/** Forget the sitemaps' cache (tests: each starts from an empty process). */
export function clearSitemapApiCache(): void {
  shared = null;
}

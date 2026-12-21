/**
 * The parted sitemaps (owner 2026-12-21): every charging site page and every stop page around a station that answers
 * 200, in de and en, from viafrei-api's GET /v1/catalogue/{kind} (kinds `charging`, `stops`; `fuel` is read and written
 * the same way but served by no route while #1167 S1 stands, see `SITEMAP_PART_KINDS`). The shape is `site/sitemaps.ts`'s rule: `/sitemap-<kind>-<lang>.xml` is always an index of the numbered
 * urlset parts `/sitemap-<kind>-<lang>-<n>.xml`, and `/sitemap-index.xml` names the parts, never the kind index.
 *
 * - **One part, one read**: part n is the catalogue page of `SITEMAP_PART_MAX_URLS` records at the catalogue's cursor
 *   `(n - 1) * SITEMAP_PART_MAX_URLS` (the catalogue's cursor is the offset of a page's first record: its
 *   `meta.page.nextCursor` is the page's offset plus its records). The charging list alone is some 84,000 records, far
 *   more than the sitemaps' list cache holds on the production heap, so no list is ever read whole: a part costs one
 *   page's heap, and the kind index one record's (it reads the total from a page of one).
 * - **Their own cache** (`SITEMAP_PARTS_STORE_BYTES`): a part's page is never kept in the cache the other sitemap
 *   lists and the exit pages' robots read (`sitemap-api.ts`), so it never evicts them; a page larger than this cache is
 *   served and not kept. The same freshness rule as the other lists (`CATALOGUE_RULE`).
 * - **Never an empty urlset**: a page not given, not of the kind, malformed, of no record, short of what its total
 *   says, or a part over `SITEMAP_PART_MAX_BYTES` is no file: the last body this process built for that address, else
 *   the 503 with Retry-After (`sitemap-held.ts`). A part past the last one the total gives is a 404.
 * - **Skipped, not refused**: a record whose slug no page of its kind takes (a charging or fuel slug `isEnergySlug`
 *   refuses; a stop that is not `<station slug>/<stop key>` as the stop page reads its address) is left out and the
 *   rest of the part stands, as the exit file skips a malformed exit (`exitEntriesOf`): one odd record never takes
 *   thousands of pages out of a sitemap.
 * - **The days**: a record's lastmod is the UTC day of its `lastModified` (a charging site's is already a day); a
 *   record without one has none. A kind index and `/sitemap-index.xml` date a part by the newest day of the last body
 *   this process built for it (the warm-up builds every part at boot), else name it without a lastmod.
 */
import { createApiCache, siteApiLimiter, type ApiCache } from "../api/cache.js";
import type { Lang } from "../site/pages.js";
import { energyPath, isEnergySlug } from "../site/energy.js";
import { isStationSlug, stationPath } from "../site/stations.js";
import { STOP_KEY } from "../blocks/station-page.js";
import { isLang } from "../i18n/index.js";
import { readEnv } from "./env.js";
import { SITEMAP_LANGS, SITEMAP_PART_KINDS, isSitemapLang, partLangXml, partSitemap, sitemapIndexXml, newestDay, type SitemapPartKind } from "../site/sitemaps.js";
import { CATALOGUE_PATH, CATALOGUE_RULE, SITEMAP_API_TIMEOUT_MS, cataloguePageOf, type CatalogueRow } from "./sitemap-api.js";
import { sitemapAnswer, SITEMAP_RETRY_AFTER_S } from "./sitemap-held.js";
import { SETTINGS } from "./settings.js";

/** The most addresses one part lists (the protocol's 50,000 at most). */
export const SITEMAP_PART_MAX_URLS = SETTINGS.sitemapPartMaxUrls;
/** The most bytes one part may have uncompressed (the protocol's 50 MB at most). */
export const SITEMAP_PART_MAX_BYTES = SETTINGS.sitemapPartMaxBytes;
/** The heap the parts' own catalogue cache may hold. */
export const SITEMAP_PARTS_STORE_BYTES = SETTINGS.sitemapPartsStoreBytes;

let shared: { readonly url: string; readonly cache: ApiCache } | null = null;

/** The parts' own cache per API origin, for the life of the process (`sitemapApiCache`'s twin, apart from it). */
export function sitemapPartsCache(apiUrl: string): ApiCache {
  if (shared?.url !== apiUrl) {
    shared = {
      url: apiUrl,
      cache: createApiCache({ baseUrl: apiUrl, budgetBytes: SITEMAP_PARTS_STORE_BYTES, name: "sitemap-parts", limiter: siteApiLimiter(), background: true, maxTimeoutMs: SITEMAP_API_TIMEOUT_MS, defaultRule: CATALOGUE_RULE, rules: { [CATALOGUE_PATH]: CATALOGUE_RULE } }),
    };
  }
  return shared.cache;
}

/** One catalogue page of a parted kind: its records and the catalogue's total. */
export type PartPage = { readonly total: number; readonly rows: readonly CatalogueRow[] };

/**
 * The catalogue page of `kind` of at most `limit` records from record `offset`; null when the page is not given, is
 * not of the kind, is malformed, or holds fewer records than its total says lie there (never a shorter list).
 */
export async function readPartPage(cache: ApiCache, kind: SitemapPartKind, offset: number, limit: number, timeoutMs: number = SITEMAP_API_TIMEOUT_MS): Promise<PartPage | null> {
  const params = { kind, limit, ...(offset === 0 ? {} : { cursor: String(offset) }) };
  const a = await cache.get<unknown, typeof CATALOGUE_PATH>(CATALOGUE_PATH, params, { timeoutMs });
  if (a.state !== "fresh" && a.state !== "stale") return null;
  const got = cataloguePageOf(a.envelope.data, kind);
  if (got === null || got.rows.length !== Math.max(0, Math.min(limit, got.total - offset))) return null;
  return got;
}

/** How many parts `total` records make at `size` a part. */
export const partCountOf = (total: number, size: number = SITEMAP_PART_MAX_URLS): number => Math.ceil(total / size);

/** A stop page's address (`/<lang>/station/<slug>/stop/<key>`), as `stationStopPath` writes it. */
const stopPath = (lang: Lang, slug: string, key: string): `/${string}` => `${stationPath(lang, slug)}/stop/${key}`;

/** The page address of one record of `kind` in each language, or null when no page of the kind takes its slug. */
export function partPathOf(kind: SitemapPartKind, slug: string): ((l: Lang) => string) | null {
  if (kind === "stops") {
    const [station, key, ...rest] = slug.split("/");
    if (station === undefined || key === undefined || rest.length > 0 || !isStationSlug(station) || !STOP_KEY.test(key)) return null;
    return (l) => stopPath(l, station, key);
  }
  return isEnergySlug(slug) ? (l) => energyPath(kind, l, slug) : null;
}

/** A part's entries: each record a page of the kind takes, in the catalogue's order, dated by its UTC day. */
export function partEntriesOf(kind: SitemapPartKind, rows: readonly CatalogueRow[]): readonly { readonly pathOf: (l: Lang) => string; readonly day: string | null }[] {
  return rows.flatMap((r) => {
    const pathOf = partPathOf(kind, r.slug);
    return pathOf === null ? [] : [{ pathOf, day: r.lastModified === null ? null : r.lastModified.slice(0, 10) }];
  });
}

/** The newest day of each part this process built (`<kind>-<n>`: the same in both languages), and each kind's last total. */
const partDays = new Map<string, string | null>();
const lastTotals = new Map<SitemapPartKind, number>();

/**
 * The range guard's two steps (`sitemapPart`), switches only the tests' mutants turn off, each proven to be what keeps a
 * part past the end from reaching the API: `knownTotal`, the 404 from the last total this process read, asking
 * nothing; `readTotal`, the one-record read of the total when none is known.
 */
const partGuards = { knownTotal: true, readTotal: true };
/** Tests only: turn a guard step off (a mutant); called with nothing, both are on again. */
export function setPartGuardsForTest(g: Partial<typeof partGuards> = {}): void {
  partGuards.knownTotal = g.knownTotal ?? true;
  partGuards.readTotal = g.readTotal ?? true;
}
/** Tests only: drop the parts' cache and keep the totals read (a process whose cached copies have expired). */
export function forgetPartsCacheForTest(): void {
  shared = null;
}

/** The held body's key of a kind index, and of one of its parts. */
export const partedKey = (kind: SitemapPartKind, lang: Lang): string => `sitemap-${kind}-${lang}`;
export const partKey = (kind: SitemapPartKind, lang: Lang, n: number): string => `sitemap-${kind}-${lang}-${String(n)}`;

/**
 * The catalogue's total of `kind` (a page of one record), remembered as its last total; else the last total this
 * process read; null when it never read one.
 */
export async function readPartTotal(cache: ApiCache, kind: SitemapPartKind): Promise<number | null> {
  const page = await readPartPage(cache, kind, 0, 1);
  if (page !== null && page.total > 0) lastTotals.set(kind, page.total);
  return lastTotals.get(kind) ?? null;
}

/** The parts of `kind` in `lang` an index names, each dated by the last body built for it. */
export function partFiles(kind: SitemapPartKind, lang: Lang, total: number, size: number = SITEMAP_PART_MAX_URLS): readonly { readonly path: `/${string}`; readonly lastmod: string | null }[] {
  return Array.from({ length: partCountOf(total, size) }, (_, i) => ({ path: partSitemap(kind, lang, i + 1), lastmod: partDays.get(`${kind}-${String(i + 1)}`) ?? null }));
}

/** Every part of every parted kind in the sitemap languages, for `/sitemap-index.xml`: a kind never read is left out. */
export async function allPartFiles(apiUrl: string, size: number = SITEMAP_PART_MAX_URLS): Promise<readonly { readonly path: `/${string}`; readonly lastmod: string | null }[]> {
  const cache = sitemapPartsCache(apiUrl);
  const totals = await Promise.all(SITEMAP_PART_KINDS.map(async (k) => [k, await readPartTotal(cache, k)] as const));
  return totals.flatMap(([k, total]) => (total === null ? [] : SITEMAP_LANGS.flatMap((l) => partFiles(k, l, total, size))));
}

/**
 * The answer for `/sitemap-<kind>-<lang>.xml`: the index of the kind's parts, from the catalogue's total read now,
 * else the last index this process built, else the 503. A total of 0 is no list: never an index of no part.
 */
export async function sitemapPartedIndex(kind: SitemapPartKind, lang: Lang, apiUrl: string, size: number = SITEMAP_PART_MAX_URLS): Promise<Response> {
  const page = await readPartPage(sitemapPartsCache(apiUrl), kind, 0, 1);
  if (page !== null && page.total > 0) lastTotals.set(kind, page.total);
  const xml = page === null || page.total === 0 ? null : sitemapIndexXml(partFiles(kind, lang, page.total, size));
  return sitemapAnswer(partedKey(kind, lang), xml, SITEMAP_RETRY_AFTER_S);
}

/**
 * The answer for `/sitemap-<kind>-<lang>-<n>.xml`: the part built from its catalogue page read now (and kept), else
 * the last body this process built for it (degraded), else the 503; a 404 for a part past the last one.
 */
export async function sitemapPart(kind: SitemapPartKind, lang: Lang, n: number, apiUrl: string, size: number = SITEMAP_PART_MAX_URLS): Promise<Response> {
  const cache = sitemapPartsCache(apiUrl);
  // The range guard (security review 2026-12-21): the part number is the client's, up to six digits, and each part is
  // a read of its own offset, kept in the cache. A part past the last one the known total gives is a 404 BEFORE the
  // API is asked, so no client makes the site ask the API, or fill its caches, with offsets past the list. With no
  // total known yet, the total is read first from the one-record page (one key for every part number); with none given,
  // no part can be told in range: the held body (only ever built for a part in range) else the 503, the offset unasked.
  let known = partGuards.knownTotal ? lastTotals.get(kind) : undefined;
  if (known === undefined && partGuards.readTotal) {
    const total = await readPartTotal(cache, kind);
    if (total === null) return sitemapAnswer(partKey(kind, lang, n), null, SITEMAP_RETRY_AFTER_S);
    known = total;
  }
  if (known !== undefined && n > partCountOf(known, size)) return new Response(null, { status: 404 });
  const page = await readPartPage(cache, kind, (n - 1) * size, size);
  if (page !== null && page.total > 0 && n > partCountOf(page.total, size)) return new Response(null, { status: 404 });
  const entries = page === null ? [] : partEntriesOf(kind, page.rows);
  let xml = entries.length === 0 ? null : partLangXml(lang, entries);
  if (xml !== null && Buffer.byteLength(xml, "utf8") > SITEMAP_PART_MAX_BYTES) xml = null;
  if (xml !== null && page !== null) {
    lastTotals.set(kind, page.total);
    partDays.set(`${kind}-${String(n)}`, newestDay(entries.map((e) => e.day)));
  }
  return sitemapAnswer(partKey(kind, lang, n), xml, SITEMAP_RETRY_AFTER_S);
}

/** The boot warm-up of one parted kind in one language: its index, then every part its total gives. */
export async function warmParted(kind: SitemapPartKind, lang: Lang, apiUrl: string, size: number = SITEMAP_PART_MAX_URLS): Promise<{ readonly files: number; readonly held: number }> {
  let files = 1;
  let held = (await sitemapPartedIndex(kind, lang, apiUrl, size)).status === 200 ? 1 : 0;
  const total = lastTotals.get(kind) ?? 0;
  for (let n = 1; n <= partCountOf(total, size); n++) {
    files += 1;
    if ((await sitemapPart(kind, lang, n, apiUrl, size)).status === 200) held += 1;
  }
  return { files, held };
}

/**
 * The part a parted route's `[file]` names: `<lang>` (the kind index, n 0) or `<lang>-<n>` with n a whole number from
 * 1, no leading zero; null for anything else (the route's 404).
 */
export function partFileOf(file: string): { readonly lang: string; readonly n: number } | null {
  const m = /^([a-z]{2})(?:-([1-9]\d{0,5}))?$/u.exec(file);
  return m === null ? null : { lang: m[1] ?? "", n: m[2] === undefined ? 0 : Number(m[2]) };
}

/** Forget the parts' cache, totals and days (tests: each starts from an empty process). */
export function clearSitemapParts(): void {
  shared = null;
  partDays.clear();
  lastTotals.clear();
  setPartGuardsForTest();
}

/**
 * The GET of `/sitemap-<kind>-[file].xml`: the kind index for `<lang>`, part n for `<lang>-<n>`; a 404 before the API
 * is asked for a language other than de and en (`SITEMAP_LANGS`) or a file name in neither shape.
 */
export function partedRoute(kind: SitemapPartKind): (ctx: { readonly params: Readonly<Record<string, string | undefined>> }) => Promise<Response> {
  return async ({ params }) => {
    const f = partFileOf(params["file"] ?? "");
    if (f === null || !isLang(f.lang) || !isSitemapLang(f.lang)) return new Response(null, { status: 404 });
    const apiUrl = readEnv().apiUrl;
    return f.n === 0 ? sitemapPartedIndex(kind, f.lang, apiUrl) : sitemapPart(kind, f.lang, f.n, apiUrl);
  };
}

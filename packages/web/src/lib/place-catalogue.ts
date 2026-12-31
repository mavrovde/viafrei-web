/**
 * Every Gemeinde's place page from GET /v1/catalogue/places with `min_population=0` (Release A, owner 2026-12-10):
 * its slug, its name and its official key (AGS). One list serves the typed-name lookup of a place page (#739), the
 * name of a page whose cards were late, the one-hop 301 of a pre-#892 address naming a Gemeinde key, and a place key
 * `ags:` turned into its page. Read through the sitemaps' cache (its own heap share, `heapShareSitemap`), kept as the
 * catalogue rule says (`CATALOGUE_RULE`): a refresh that does not answer keeps the list the cache holds.
 */
import type { ApiCache } from "../api/cache.js";
import { CATALOGUE_MAX_PAGES, CATALOGUE_PAGE_LIMIT, CATALOGUE_PATH, SITEMAP_API_TIMEOUT_MS, type EnergyCounts, energyCountsOf, nextCursorOf, sitemapApiCache } from "./sitemap-api.js";
import { readWithin } from "./failed-reads.js";
import { SETTINGS } from "./settings.js";
import { PLACE_SITEMAP_MIN_POPULATION } from "../site/place-threshold.js";
import { isPlaceSlug } from "../site/places.js";
import { isObj } from "../shared/json.js";

/** One place page of the catalogue: its slug, its name, its Gemeinde key and what we know there to charge and to fill up at. */
export type PlaceIndexEntry = { readonly slug: string; readonly name: string; readonly ags: string | null } & EnergyCounts;

/** The list asks every Gemeinde, not the sitemap's largest (the proposed `min_population=0`). */
const PLACE_INDEX_MIN_POPULATION = 0;


function entriesOf(d: unknown): { readonly total: number; readonly rows: readonly PlaceIndexEntry[] } | null {
  if (!isObj(d) || d["kind"] !== "places" || !Array.isArray(d["items"]) || typeof d["total"] !== "number") return null;
  const rows: PlaceIndexEntry[] = [];
  for (const it of d["items"]) {
    if (!isObj(it) || typeof it["slug"] !== "string" || it["slug"] === "") return null;
    const code = typeof it["municipalityCode"] === "string" && /^\d{8}$/u.test(it["municipalityCode"]) ? it["municipalityCode"] : null;
    // a place without a name is listed under its slug's words, never left out (its page exists)
    const name = typeof it["name"] === "string" && it["name"].trim() !== "" ? it["name"].trim() : it["slug"];
    rows.push({ slug: it["slug"], name, ags: code, ...energyCountsOf(it) });
  }
  return { total: d["total"], rows };
}

/** Every place page, following the catalogue's cursor; null when a page did not arrive or the pages do not add up. */
async function readPlaceIndex(cache: ApiCache, timeoutMs: number = SITEMAP_API_TIMEOUT_MS, minPopulation: number = PLACE_INDEX_MIN_POPULATION): Promise<readonly PlaceIndexEntry[] | null> {
  const rows: PlaceIndexEntry[] = [];
  let cursor: string | undefined;
  let total: number | null = null;
  for (let page = 0; page < CATALOGUE_MAX_PAGES; page++) {
    const params = { kind: "places", limit: CATALOGUE_PAGE_LIMIT, min_population: minPopulation, ...(cursor === undefined ? {} : { cursor }) };
    const a = await cache.get<unknown, typeof CATALOGUE_PATH>(CATALOGUE_PATH, params, { timeoutMs });
    if (a.state !== "fresh" && a.state !== "stale") return null;
    const got = entriesOf(a.envelope.data);
    if (got === null || (total !== null && got.total !== total)) return null;
    total = got.total;
    rows.push(...got.rows);
    const next = nextCursorOf((a.envelope.meta as { readonly page?: unknown }).page);
    if (next === null) return rows.length === total ? rows : null;
    cursor = next;
  }
  return null;
}

/**
 * The places of a Land the sitemaps list, those of `PLACE_SITEMAP_MIN_POPULATION` people or more, by name (viafrei-web#358). The very list the place sitemap reads, held in the same
 * cache: a Land page asks the API for it only where no sitemap has yet. Null when it did not arrive.
 */
export async function placesOfLand(cache: ApiCache, code: string, timeoutMs?: number): Promise<readonly PlaceIndexEntry[] | null> {
  const listed = await readPlaceIndex(cache, timeoutMs, PLACE_SITEMAP_MIN_POPULATION);
  return listed === null ? null : listed.filter((e) => e.ags?.startsWith(code) === true && isPlaceSlug(e.slug)).sort((a, b) => a.name.localeCompare(b.name, "de"));
}

/** The page slug of a Gemeinde key (`ags:05315000` or `05315000`); undefined when the list did not arrive, null for none. */
export async function slugOfAgs(cache: ApiCache, ags: string, timeoutMs?: number): Promise<string | null | undefined> {
  const code = ags.startsWith("ags:") ? ags.slice(4) : ags;
  const index = await readPlaceIndex(cache, timeoutMs);
  if (index === null) return undefined;
  return index.find((e) => e.ags === code)?.slug ?? null;
}

/** The Gemeinde key of a place page's slug (`ags:05315000`); undefined when the list did not arrive, null for no such page or no key. */
export async function agsOfSlug(cache: ApiCache, slug: string, timeoutMs?: number): Promise<string | null | undefined> {
  const index = await readPlaceIndex(cache, timeoutMs);
  if (index === null) return undefined;
  const code = index.find((e) => e.slug === slug)?.ags ?? null;
  return code === null ? null : `ags:${code}`;
}

/** The whole index's own read deadline (the places sitemap's: it lists every Gemeinde). */
const PLACE_INDEX_READ_MS = SETTINGS.sitemapPlacesIndexTimeoutMs;

/** Per cache (one per API origin): the last whole place index read, and the read under way (one at a time). */
type HeldIndex = { entries: readonly PlaceIndexEntry[] | null; read: Promise<readonly PlaceIndexEntry[] | null> | null };
let held = new WeakMap<ApiCache, HeldIndex>();
/** The API origin whose index `warmPlaceIndex` has asked. */
let indexWarmed: string | null = null;

/** One read of the whole index at a time, with the index's own long deadline; a whole answer replaces the held one. */
function refreshPlaceIndex(index: ApiCache): { readonly h: HeldIndex; readonly read: Promise<readonly PlaceIndexEntry[] | null> } {
  let h = held.get(index);
  if (h === undefined) {
    h = { entries: null, read: null };
    held.set(index, h);
  }
  const box = h;
  box.read ??= readPlaceIndex(index, PLACE_INDEX_READ_MS)
    .then((entries) => {
      if (entries !== null) box.entries = entries;
      return box.entries;
    })
    .finally(() => {
      box.read = null;
    });
  return { h: box, read: box.read };
}

/**
 * Every place page with its name and key (`lib/place-catalogue.ts`). Each call asks the catalogue again in the
 * background (its cache rule decides whether that reaches the API), so the index stays fresh; a process that holds
 * one answers with it at once, a cold one waits for the read under way, `timeoutMs` at most when given.
 */
export async function cachedPlaceIndex(index: ApiCache, timeoutMs?: number): Promise<readonly PlaceIndexEntry[] | null> {
  const { h, read } = refreshPlaceIndex(index);
  if (h.entries !== null) return h.entries;
  return timeoutMs === undefined ? read : readWithin(`${CATALOGUE_PATH} places`, read, timeoutMs);
}

/**
 * Asks the place index once per process, from its first request (as `warmExitList` the exit list): a cold
 * replica's first late place page then finds the index held, never a 50 000-place read inside a page's budget.
 */
export function warmPlaceIndex(apiUrl: string): void {
  if (indexWarmed === apiUrl) return;
  indexWarmed = apiUrl;
  void refreshPlaceIndex(sitemapApiCache(apiUrl)).read;
}

/** Forget the held indexes and the warm-up (tests: each starts from an empty process). */
export function clearHeldPlaceIndex(): void {
  held = new WeakMap();
  indexWarmed = null;
}

/**
 * The key of a place page's slug from the HELD index alone (`ags:05315000`), never waiting: a process that holds the
 * index answers at once (and asks it again in the background, as `cachedPlaceIndex`); a cold one answers undefined
 * while its first read is under way. null: the index holds no such page or no key for it.
 */
export function heldAgsOfSlug(index: ApiCache, slug: string): string | null | undefined {
  const { h } = refreshPlaceIndex(index);
  if (h.entries === null) return undefined;
  const code = h.entries.find((e) => e.slug === slug)?.ags ?? null;
  return code === null ? null : `ags:${code}`;
}

/** The official key of a place by its page's slug, eight digits, from the held index, a cold process waiting `timeoutMs` for it; undefined when it did not arrive, null for no such page or no key. */
export async function keyOfTown(index: ApiCache, slug: string, timeoutMs: number): Promise<string | null | undefined> {
  const entries = await cachedPlaceIndex(index, timeoutMs);
  return entries === null ? undefined : (entries.find((e) => e.slug === slug)?.ags ?? null);
}

/** What we know to charge and to fill up at in a place, from the held index alone, never waiting; {} where it does not say. */
export function heldCountsOfSlug(index: ApiCache, slug: string): EnergyCounts {
  const town = refreshPlaceIndex(index).h.entries?.find((e) => e.slug === slug);
  return town === undefined ? {} : energyCountsOf(town);
}

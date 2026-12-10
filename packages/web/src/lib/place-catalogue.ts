/**
 * Every Gemeinde's place page from GET /v1/catalogue/places with `min_population=0` (Release A, owner 2026-12-10):
 * its slug, its name and its official key (AGS). One list serves the typed-name lookup of a place page (#739), the
 * name of a page whose cards were late, the one-hop 301 of a pre-#892 address naming a Gemeinde key, and a place key
 * `ags:` turned into its page. Read through the sitemaps' cache (its own heap share, `heapShareSitemap`), kept as the
 * catalogue rule says (`CATALOGUE_RULE`): a refresh that does not answer keeps the list the cache holds.
 */
import type { ApiCache } from "../api/cache.js";
import { CATALOGUE_MAX_PAGES, CATALOGUE_PAGE_LIMIT, CATALOGUE_PATH, SITEMAP_API_TIMEOUT_MS, nextCursorOf } from "./sitemap-api.js";

/** One place page of the catalogue: its slug, its name and its Gemeinde key. */
export type PlaceIndexEntry = { readonly slug: string; readonly name: string; readonly ags: string | null };

/** The list asks every Gemeinde, not the sitemap's largest (the proposed `min_population=0`). */
export const PLACE_INDEX_MIN_POPULATION = 0;

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);

function entriesOf(d: unknown): { readonly total: number; readonly rows: readonly PlaceIndexEntry[] } | null {
  if (!isObj(d) || d["kind"] !== "places" || !Array.isArray(d["items"]) || typeof d["total"] !== "number") return null;
  const rows: PlaceIndexEntry[] = [];
  for (const it of d["items"]) {
    if (!isObj(it) || typeof it["slug"] !== "string" || it["slug"] === "") return null;
    const code = typeof it["municipalityCode"] === "string" && /^\d{8}$/u.test(it["municipalityCode"]) ? it["municipalityCode"] : null;
    // a place without a name is listed under its slug's words, never left out (its page exists)
    const name = typeof it["name"] === "string" && it["name"].trim() !== "" ? it["name"].trim() : it["slug"];
    rows.push({ slug: it["slug"], name, ags: code });
  }
  return { total: d["total"], rows };
}

/** Every place page, following the catalogue's cursor; null when a page did not arrive or the pages do not add up. */
export async function readPlaceIndex(cache: ApiCache, timeoutMs: number = SITEMAP_API_TIMEOUT_MS): Promise<readonly PlaceIndexEntry[] | null> {
  const rows: PlaceIndexEntry[] = [];
  let cursor: string | undefined;
  let total: number | null = null;
  for (let page = 0; page < CATALOGUE_MAX_PAGES; page++) {
    const params = { kind: "places", limit: CATALOGUE_PAGE_LIMIT, min_population: PLACE_INDEX_MIN_POPULATION, ...(cursor === undefined ? {} : { cursor }) };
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

/**
 * How the search reads viafrei-api. The held lists (motorways, junctions, roads, stations) are kept in a cache of the
 * search's own, so they never evict a page's reads, nor a page's them. What was typed goes to the API in the per-query
 * reads only, each one read as a visitor's (never stored), and nowhere else.
 */
import { type ApiCache, type ApiCacheOptions, createApiCache, siteApiLimiter } from "../../api/cache.js";
import { type ApiGetPath, apiLangOf, type ApiParams } from "../../api/client.js";
import type { BlockRead } from "../../blocks/common.js";
import { type Attribution, metaOf } from "../../shared/answer-meta.js";
import { withDeadline } from "../../lib/fill.js";
import { CATALOGUE_MAX_PAGES, CATALOGUE_PAGE_LIMIT, nextCursorOf } from "../../lib/sitemap-api.js";
import { isObj } from "../../shared/json.js";
import type { Lang } from "../../site/pages.js";
import { SEARCH_API_BUDGET_BYTES, SEARCH_HELD_RULE, SEARCH_HELD_TIMEOUT_MS } from "./limits.js";

export const MOTORWAYS_PATH = "/v1/motorways" as const;
const CATALOGUE_PATH = "/v1/catalogue/{kind}" as const;

export type SearchApi = {
  readonly cache: ApiCache;
  /** The deadline of each kind; the ask's own by default (`limits.ts`). */
  readonly deadlineMs?: number;
  /** #1158: the header's list: each station found carries its point (`Hit.at`) where `listStations` gives one. */
  readonly stationPoints?: boolean;
};

/** A search cache: its own heap, the held lists' rule and deadline (`fetchImpl` and `env` for a test's API). */
export function createSearchApiCache(apiUrl: string, o: Pick<ApiCacheOptions, "fetchImpl" | "env" | "now" | "limiter"> = {}): ApiCache {
  return createApiCache({ ...(o.fetchImpl === undefined ? { limiter: siteApiLimiter() } : {}), ...o, baseUrl: apiUrl, budgetBytes: SEARCH_API_BUDGET_BYTES, name: "search", background: true, maxTimeoutMs: SEARCH_HELD_TIMEOUT_MS, defaultRule: SEARCH_HELD_RULE, rules: { [MOTORWAYS_PATH]: SEARCH_HELD_RULE, [CATALOGUE_PATH]: SEARCH_HELD_RULE } });
}

let shared: { readonly url: string; readonly cache: ApiCache } | null = null;
/** The search's one cache per API origin. */
export function searchApiCache(apiUrl: string): ApiCache {
  if (shared?.url !== apiUrl) shared = { url: apiUrl, cache: createSearchApiCache(apiUrl) };
  return shared.cache;
}

/** `p`, or null when it failed or has not settled within `ms`: what came too late is left out. */
export const inTime = <T>(p: Promise<T>, ms: number): Promise<T | null> => withDeadline(p.catch(() => null), ms, null);

/** The answer of a read; without one the kind that needs it fails, and is said missing. */
export function need(r: BlockRead | null): BlockRead {
  if (r === null) throw new Error("no answer");
  return r;
}

type Answered = Awaited<ReturnType<ApiCache["get"]>>;
/** The envelope of an answer, fresh or kept; null without one. */
export function envelopeOf(a: Answered): Readonly<Record<string, unknown>> | null {
  return (a.state === "fresh" || a.state === "stale") && isObj(a.envelope) ? a.envelope : null;
}
export function readOf(a: Answered): BlockRead | null {
  const e = envelopeOf(a);
  if (e === null || !isObj(e["meta"]) || (a.state !== "fresh" && a.state !== "stale")) return null;
  const meta = metaOf(e["meta"]);
  return meta === null ? null : { data: e["data"], meta, heldMs: a.ageMs, stale: a.state === "stale" };
}

/** A held list: read as the German site (one copy for every language: names and codes only), with its own long deadline. */
const readHeld = async <P extends ApiGetPath>(cache: ApiCache, path: P, params: ApiParams<P>, timeoutMs = SEARCH_HELD_TIMEOUT_MS): Promise<Answered> => cache.get<unknown>(path, params, { apiLang: "de", timeoutMs });

/** The motorways, with every junction of each when asked. */
export const readHeldMotorways = async (cache: ApiCache, withExits: boolean): Promise<BlockRead | null> => readOf(await readHeld(cache, MOTORWAYS_PATH, withExits ? { with_exits: true } : {}));

/** A per-query read: what was typed is the visitor's, so the answer is never stored. */
export const readTyped = async <P extends ApiGetPath>(cache: ApiCache, lang: Lang, path: P, params: ApiParams<P>, timeoutMs: number): Promise<BlockRead | null> =>
  readOf(await cache.get<unknown>(path, params, { apiLang: apiLangOf(lang), timeoutMs, visitor: true }));

/**
 * Every record of a held catalogue (viafrei-web#90): the API answers 1 000 records unless asked for more, and the
 * station catalogue holds about 8 500, so each page is asked at the contract's largest and every next page followed.
 * Null (the kind missing, never a cut list) when a page is not given or not a catalogue page, when the pages state
 * different totals, or when they do not add up to the stated total. The frame (meta, age) is the first page's; its
 * attribution every page's, for each page credits the families of its own entries.
 */
export async function readHeldCatalogue(cache: ApiCache, kind: "stations" | "roads", o: { readonly timeoutMs?: number } = {}): Promise<BlockRead | null> {
  const items: unknown[] = [];
  const credits = new Map<string, Attribution>();
  let first: BlockRead | null = null;
  let total: number | null = null;
  let cursor: string | undefined;
  for (let page = 0; page < CATALOGUE_MAX_PAGES; page++) {
    const a = await readHeld(cache, CATALOGUE_PATH, { kind, limit: CATALOGUE_PAGE_LIMIT, ...(cursor === undefined ? {} : { cursor }) }, o.timeoutMs);
    const r = readOf(a);
    const d = r?.data;
    if (r === null || !isObj(d) || !Array.isArray(d["items"]) || typeof d["total"] !== "number" || (total !== null && d["total"] !== total)) return null;
    total = d["total"];
    first ??= r;
    items.push(...(d["items"] as readonly unknown[]));
    for (const x of r.meta.attribution) if (!credits.has(x.family)) credits.set(x.family, x);
    const meta = envelopeOf(a)?.["meta"];
    const next = nextCursorOf(isObj(meta) ? meta["page"] : undefined);
    if (next === null) return items.length === total ? { ...first, meta: { ...first.meta, attribution: [...credits.values()] }, data: { ...(first.data as Record<string, unknown>), items } } : null;
    cursor = next;
  }
  return null;
}

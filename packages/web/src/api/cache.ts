/**
 * The site's own cache of viafrei-api reads (viafrei-web#52; the owner's decision 12 in #55). It sits in addition
 * to the API's ETags and cache headers and to the edge. The heap budget and the staleness rules the digest held
 * live here now.
 *
 * - **Fresh** (younger than its rule's `freshMs`): served from the heap with no API call.
 * - **Expired**: revalidated with `If-None-Match`. A 304 keeps the copy and restarts its clock; a 200 replaces it.
 * - **The API fails or misses its deadline**: the last good copy is served as `stale` with its age, as long as
 *   it is no older than the rule's `maxStaleMs`. Past that, and with no copy at all, the answer is `error`, and
 *   the card shows its error state.
 * - **Heap budget**: every entry is counted by its serialised size plus its key. At the budget the least recently
 *   used entries are evicted first, so the cache never grows past it. An entry larger than the whole budget is
 *   served but not kept.
 * - **Keys**: the site language (all 22, not only the API's `lang`) plus the exact request URL. An omitted
 *   parameter and a `0` are different URLs, so different keys. The stored envelope is the API's own, so a `null`
 *   stays `null` and a `0` stays `0`.
 * - **Per-visitor reads** (`visitor: true`, or a path whose rule is `"never"`, such as a position or the
 *   consent-gated occupancy): fetched every time, never stored, never served from the heap.
 * - **Concurrent reads of one key** share one API call.
 *
 * Server side only, like `client.ts`, whose URL and header rules it reuses. The page's own response headers are
 * not set here. The page reads `ageMs` and keeps the headers the edge reads today, so this cache never hands the
 * edge a page it believes is newer than it is.
 */
import { API_MAX_TIMEOUT_MS, apiHeaders, apiUrlOf, type ApiEnvelope, type ApiFetch, type ApiGetPath, type ApiLang, type ApiParams } from "./client.js";
import type { Lang } from "../site/pages.js";

/** How long a copy is served without asking (`freshMs`), and how old the last good copy may be when the API fails. */
export type CacheRule = { readonly freshMs: number; readonly maxStaleMs: number };
/** A path whose answers are never kept: per visitor, or consent-gated. */
export type CachePolicy = CacheRule | "never";

export const DEFAULT_RULE: CacheRule = { freshMs: 30_000, maxStaleMs: 10 * 60_000 };
/** 64 MiB of serialised answers: about a tenth of the web pod's memory limit. */
export const DEFAULT_BUDGET_BYTES = 64 * 1024 * 1024;
/** What one entry costs beyond its body and key: the entry object, the map slot and the ETag. */
export const ENTRY_OVERHEAD_BYTES = 256;

export type CachedAnswer<T> =
  | { readonly state: "fresh"; readonly envelope: ApiEnvelope<T>; readonly ageMs: number }
  | { readonly state: "stale"; readonly envelope: ApiEnvelope<T>; readonly ageMs: number }
  | { readonly state: "error" };

export type CachedReadOptions = {
  /** The page's language: part of the key, so a German copy never answers an English page. */
  readonly siteLang: Lang;
  /** The API's own `lang` parameter, for an operation that takes it. */
  readonly apiLang?: ApiLang;
  readonly timeoutMs?: number;
  /** A per-visitor read: never stored, never served from the heap. */
  readonly visitor?: boolean;
};

export type ApiCacheOptions = {
  readonly baseUrl: string;
  readonly fetchImpl?: ApiFetch;
  readonly env?: Readonly<Record<string, string | undefined>>;
  readonly budgetBytes?: number;
  readonly rules?: Readonly<Partial<Record<ApiGetPath, CachePolicy>>>;
  readonly defaultRule?: CacheRule;
  readonly now?: () => number;
};

export type ApiCache = {
  readonly get: <T, P extends ApiGetPath = ApiGetPath>(path: P, params: ApiParams<P> | undefined, o: CachedReadOptions) => Promise<CachedAnswer<T>>;
  readonly stats: () => { readonly entries: number; readonly bytes: number; readonly budgetBytes: number; readonly apiCalls: number };
};

type Entry = { envelope: ApiEnvelope<unknown>; etag: string | null; storedAt: number; readonly bytes: number };
type Read = { readonly kind: "ok"; readonly envelope: ApiEnvelope<unknown>; readonly etag: string | null; readonly bytes: number } | { readonly kind: "not-modified" } | { readonly kind: "fail" };

function checkRule(path: string, r: CacheRule): void {
  if (!(r.freshMs >= 0) || !(r.maxStaleMs >= r.freshMs)) throw new Error(`api cache: the rule of ${path} needs 0 <= freshMs <= maxStaleMs`);
}

/** The key of one read: the site language, then the exact URL the API is asked. */
export function cacheKey(siteLang: Lang, url: string): string {
  return `${siteLang} ${url}`;
}

export function createApiCache(o: ApiCacheOptions): ApiCache {
  const fetchImpl: ApiFetch = o.fetchImpl ?? ((url, init) => fetch(url, init));
  const env = o.env ?? process.env;
  const now = o.now ?? Date.now;
  const budgetBytes = o.budgetBytes ?? DEFAULT_BUDGET_BYTES;
  if (!(budgetBytes > 0)) throw new Error("api cache: the heap budget must be above zero");
  const defaultRule = o.defaultRule ?? DEFAULT_RULE;
  checkRule("the default", defaultRule);
  for (const [p, r] of Object.entries<CachePolicy | undefined>(o.rules ?? {})) if (r !== undefined && r !== "never") checkRule(p, r);
  const entries = new Map<string, Entry>();
  const inflight = new Map<string, Promise<CachedAnswer<unknown>>>();
  let bytes = 0;
  let apiCalls = 0;

  const drop = (key: string): void => {
    const e = entries.get(key);
    if (e === undefined) return;
    entries.delete(key);
    bytes -= e.bytes;
  };
  const store = (key: string, e: Entry): void => {
    drop(key);
    if (e.bytes > budgetBytes) return;
    for (const oldest of entries.keys()) {
      if (bytes + e.bytes <= budgetBytes) break;
      drop(oldest);
    }
    entries.set(key, e);
    bytes += e.bytes;
  };
  const touch = (key: string, e: Entry): void => {
    entries.delete(key);
    entries.set(key, e);
  };

  const read = async (url: string, etag: string | null, timeoutMs: number): Promise<Read> => {
    apiCalls++;
    const headers = apiHeaders(env);
    if (etag !== null) headers["if-none-match"] = etag;
    try {
      const res = await fetchImpl(url, { headers, signal: AbortSignal.timeout(timeoutMs) });
      if (res.status === 304) return etag === null ? { kind: "fail" } : { kind: "not-modified" };
      if (res.status < 200 || res.status > 299) return { kind: "fail" };
      if (!(res.headers.get("content-type") ?? "").includes("json")) return { kind: "fail" };
      const body: unknown = await res.json();
      if (body === null || typeof body !== "object" || !("data" in body)) return { kind: "fail" };
      return { kind: "ok", envelope: body, etag: res.headers.get("etag"), bytes: Buffer.byteLength(JSON.stringify(body)) };
    } catch {
      return { kind: "fail" };
    }
  };

  const answer = async (key: string, url: string, rule: CacheRule, timeoutMs: number): Promise<CachedAnswer<unknown>> => {
    const held = entries.get(key);
    if (held !== undefined && now() - held.storedAt <= rule.freshMs) {
      touch(key, held);
      return { state: "fresh", envelope: held.envelope, ageMs: now() - held.storedAt };
    }
    const r = await read(url, held?.etag ?? null, timeoutMs);
    if (r.kind === "ok") {
      store(key, { envelope: r.envelope, etag: r.etag, storedAt: now(), bytes: r.bytes + key.length * 2 + ENTRY_OVERHEAD_BYTES });
      return { state: "fresh", envelope: r.envelope, ageMs: 0 };
    }
    const last = entries.get(key);
    if (last === undefined) return { state: "error" };
    if (r.kind === "not-modified") {
      last.storedAt = now();
      touch(key, last);
      return { state: "fresh", envelope: last.envelope, ageMs: 0 };
    }
    const age = now() - last.storedAt;
    return age <= rule.maxStaleMs ? { state: "stale", envelope: last.envelope, ageMs: age } : { state: "error" };
  };

  return {
    get: async <T, P extends ApiGetPath = ApiGetPath>(path: P, params: ApiParams<P> | undefined, opt: CachedReadOptions): Promise<CachedAnswer<T>> => {
      const url = apiUrlOf(o.baseUrl, path, params, opt.apiLang);
      const timeoutMs = Math.min(opt.timeoutMs ?? API_MAX_TIMEOUT_MS, API_MAX_TIMEOUT_MS);
      const policy = o.rules?.[path] ?? defaultRule;
      if (opt.visitor === true || policy === "never") {
        const r = await read(url, null, timeoutMs);
        return (r.kind === "ok" ? { state: "fresh", envelope: r.envelope, ageMs: 0 } : { state: "error" }) as CachedAnswer<T>;
      }
      const key = cacheKey(opt.siteLang, url);
      const running = inflight.get(key);
      if (running !== undefined) return (await running) as CachedAnswer<T>;
      const p = answer(key, url, policy, timeoutMs).finally(() => inflight.delete(key));
      inflight.set(key, p);
      return (await p) as CachedAnswer<T>;
    },
    stats: () => ({ entries: entries.size, bytes, budgetBytes, apiCalls }),
  };
}

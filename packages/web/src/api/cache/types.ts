/** What a caller of the cache hands in and gets back: the read's options, the answer, and the cache itself. */
import type { ApiEnvelope, ApiFetch, ApiGetPath, ApiLang, ApiParams } from "../client.js";
import type { Env } from "../../lib/process-env.js";
import type { ReadFailure } from "../../lib/failed-reads.js";
import type { ApiLimiter } from "./limiter.js";
import type { CachePolicy, CacheRule } from "./rule.js";

/** A part's last good answer (`CacheRule.partsOf`) and its age. */
export type HeldPart = { readonly value: unknown; readonly ageMs: number };

export type CachedAnswer<T> =
  | {
      readonly state: "fresh";
      readonly envelope: ApiEnvelope<T>;
      readonly ageMs: number;
      /** A `partsOf` path: each part's last good answer, no older than the rule's `maxStaleMs`. */
      readonly parts?: Readonly<Record<string, HeldPart>>;
    }
  | { readonly state: "stale"; readonly envelope: ApiEnvelope<T>; readonly ageMs: number; readonly parts?: Readonly<Record<string, HeldPart>> }
  /**
   * The API holds nothing under the address. `said`: by a problem of its own (`answerOfGone`), not by a 404 that may be
   * anybody's (an error page in front of it); `gone`: by its 410, the address named something once.
   */
  | { readonly state: "not-found"; readonly said?: true; readonly gone?: true }
  /** `why`: noted by the cache itself (`lib/failed-reads.ts`); no reader decides by it. */
  | { readonly state: "error"; readonly why?: ReadFailure | "given-up" };

export type CachedReadOptions = {
  /** The API's own `lang` parameter, for an operation that takes it: part of the URL, so of the key. */
  readonly apiLang?: ApiLang;
  readonly timeoutMs?: number;
  /** A per-visitor read: never stored, never served from the heap. */
  readonly visitor?: boolean;
  /** The one read the page cannot stand without: a 429 with no copy held is asked again (`ESSENTIAL_RETRIES`). It starts first, too. */
  readonly essential?: boolean;
  /** A read of the page's own (a place's lookup, its whereabouts): started before any card read when calls queue. */
  readonly first?: boolean;
  /**
   * This caller gives the read up when `signal` aborts (a place fill whose point turned out failed, far or a border's):
   * it is answered at once as a missed read (the copy held within the rule's stale time, else an error). The API read
   * itself, queued or in flight, is dropped only when every caller waiting on it gave it up: a read another page joined
   * (single-flight) runs on for that page. An answer that already landed is stored as any other.
   */
  readonly signal?: AbortSignal;
  /** Asked ahead on a guess: a caller that needs the answer asks again itself, so a failure here is not yet one of the page. */
  readonly guess?: true;
  /** The API permits the read costs at the key's admission (`ApiLimiter`; default 1): the bundled cards' share. */
  readonly permits?: number;
  /**
   * A refresh ahead of expiry (the home's national reads, `home/national-keeper.ts`): the API is asked when no copy is
   * held or the held copy has this much or less of its fresh time left (with its ETag, in the page's own lane); a copy
   * with more left is answered without asking. A failed ask leaves the held copy as it was.
   */
  readonly aheadMs?: number;
  /**
   * How long this read may wait for a permit and call, when longer than its call (`crawlerWaitMs`): a motorway's whole
   * list (`readConditionsPages`, web 0.12.13) waits in its lane's queue through what is left of the list's own deadline,
   * as a verified crawler's read waits through its page budget; its call, once it holds a permit, still ends at
   * `maxTimeoutMs`. Waiting holds no permit, and the lanes' order and shares stay as they are.
   */
  readonly waitMs?: number;
  /**
   * The call tells the API how long it has (`TellDeadline`): for an answer the API composes of parts, where a part not
   * ready in time is that part's failure in a 200. Without it the API's clock starts later than this read's (which began
   * with the wait for its permit), so the read is given up just before the answer and every ready part is thrown away.
   */
  readonly tell?: TellDeadline;
};

/**
 * How a read tells the API its deadline: the parameter with its bounds, and the time kept for the answer's way back.
 * `cut`: whether an answer lacks a part for that deadline alone. Such an answer is its caller's only: it is not kept,
 * and a reader with more time left that shared its call asks again (the key names no deadline).
 */
export type TellDeadline = { readonly param: string; readonly minMs: number; readonly maxMs: number; readonly returnMs: number; readonly cut: (envelope: ApiEnvelope<unknown>) => boolean };

export type ApiCacheOptions = {
  readonly baseUrl: string;
  readonly fetchImpl?: ApiFetch;
  readonly env?: Env;
  /** An explicit budget, bytes: it may only lower the one derived from the heap limit (`apiCacheBudgetBytes`). */
  readonly budgetBytes?: number;
  /** The old space the budget is derived from (default: this process's, `OLD_SPACE_BYTES`). */
  readonly oldSpaceBytes?: number;
  /** The cache's name in its log lines (the boot line and the eviction lines); a cache without one logs nothing. */
  readonly name?: string;
  readonly rules?: Readonly<Partial<Record<ApiGetPath, CachePolicy>>>;
  readonly defaultRule?: CacheRule;
  readonly now?: () => number;
  /** The pause before an essential read is asked again (tests); default a timer. */
  readonly sleep?: (ms: number) => Promise<void>;
  /** The heap in use, bytes, written on the cache's lines (default: V8's `used_heap_size`). */
  readonly heapUsed?: () => number;
  /** Whether a named cache writes its answers by route (`api_cache_routes`); `WEB_API_CACHE_ROUTES_LINE` by default. */
  readonly routesLine?: boolean;
  /**
   * The longest deadline a read of this cache may have (default and at most for the page caches: `API_MAX_TIMEOUT_MS`).
   * Only a cache no visitor waits on sets more: the sitemaps' lists (`lib/sitemap-api.ts`), read with the deadline the
   * digest's lists had (8 s), whose answer is then kept for hours.
   */
  readonly maxTimeoutMs?: number;
  /** The limiter of the key this cache reads with (default: one of its own, `maxInFlight` calls). */
  readonly limiter?: ApiLimiter;
  /**
   * A cache of held lists no visitor waits on (the sitemaps', the search's): its stored reads are the limiter's
   * `background` lane. A per-visitor read through it (the search's typed asks and suggestions) never is: a visitor
   * waits on it, so it is a card read, or the page's own.
   */
  readonly background?: boolean;
  /** The calls in flight of the cache's own limiter, when it is handed none (default `API_MAX_IN_FLIGHT`). */
  readonly maxInFlight?: number;
  /**
   * The share of the heap budget, percent, that pinned entries (`ApiCache.pin`) may hold together (default
   * `PIN_SHARE_PERCENT`): an answer of a pinned key that would pass it is kept as any other, evictable, and logged.
   */
  readonly pinPercent?: number;
  /** The share of the heap budget, percent, one route's entries may hold together (default `ROUTE_QUOTA_PERCENT`). */
  readonly routeQuotaPercent?: number;
  /** The stale shelf's bytes for the evicted copies of the `keepStale` routes (default `STALE_SHELF_BYTES`; 0: none). */
  readonly staleShelfBytes?: number;
  /** What of an answer of `path` is kept and handed on (default: all of it). It must keep what every reader of `path` reads. */
  readonly trim?: (path: ApiGetPath, envelope: ApiEnvelope<unknown>) => ApiEnvelope<unknown>;
};

export type ApiCache = {
  readonly get: <T, P extends ApiGetPath = ApiGetPath>(path: P, params: ApiParams<P> | undefined, o: CachedReadOptions) => Promise<CachedAnswer<T>>;
  readonly stats: () => { readonly entries: number; readonly bytes: number; readonly budgetBytes: number; readonly apiCalls: number; readonly pinned: number; readonly pinnedBytes: number; readonly shelved: number; readonly shelfBytes: number };
  /**
   * Pins one exact key (the URL `get` reads with these arguments): its answer is never evicted by the heap budget while
   * the pinned entries stay within their share (`ApiCacheOptions.pinPercent`). The home's keeper pins its own keys, one
   * per read and API language (`home/national-keeper.ts`); no other key is pinned, so a crawler's never are.
   */
  readonly pin: <P extends ApiGetPath>(path: P, params: ApiParams<P> | undefined, o: { readonly apiLang?: ApiLang }) => void;
  /** Whether a copy of this exact key is held and still inside its fresh time (the keeper's test for a `holdByAnswer` read). */
  readonly holds: <P extends ApiGetPath>(path: P, params: ApiParams<P> | undefined, o: { readonly apiLang?: ApiLang }) => boolean;
  /** Drops the copy of this exact key: its reader found a 200 that does not hold what it must, so the next read asks again. */
  readonly forget: <P extends ApiGetPath>(path: P, params: ApiParams<P> | undefined, o: { readonly apiLang?: ApiLang }) => void;
};

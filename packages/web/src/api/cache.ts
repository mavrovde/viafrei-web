/**
 * The site's own cache of viafrei-api reads (viafrei-web#52; the owner's decision 12 in #55). It sits in addition
 * to the API's ETags and cache headers and to the edge. The heap budget and the staleness rules the digest held
 * live here now.
 *
 * - **Fresh** (younger than its rule's `freshMs`): served from the heap with no API call.
 * - **Expired**: revalidated with `If-None-Match`. A 304 keeps the copy and restarts its clock; a 200 replaces it.
 * - **The API fails or misses its deadline** (a network error, a 5xx, a 408 or a 429): the last good copy is
 *   served as `stale` with its age, as long as it is no older than the rule's `maxStaleMs`. Past that, and with
 *   no copy at all, the answer is `error`, and the card shows its error state.
 * - **A definitive 4xx** (any other than 408 and 429): the copy is dropped, never served stale. A 404
 *   answers `not-found`, and so does a 410 whose body is the API's own problem `gone` (with `gone` beside it: the
 *   address names no page any more); every other 4xx, a 410 of anybody else's among them, answers `error`. Neither is kept: the next ask reads the API again, so a station open again is a page at once.
 * - **Heap budget** (viafrei-web#116): `HEAP_SHARES.api` of the process's old space (`lib/heap-budget.ts`), never
 *   above `DEFAULT_BUDGET_BYTES`; an explicit `budgetBytes` may only lower it. On the production flags (a 96 MiB old
 *   space) that is 15.36 MiB. `stats()` is logged once when a named cache is made (info) and, at warn, when entries
 *   are evicted at the budget (at most one line a minute, counting the evictions since the last), so a later heap
 *   failure can be read from the logs. Each entry is counted as the heap it holds. That is its serialised size times
 *   `HEAP_FACTOR`, plus its key and `ENTRY_OVERHEAD_BYTES`. The factor is measured on fixture-shaped envelopes
 *   (`test/api-cache.test.ts`, AC2). At the budget the least recently used entries are evicted first, so the
 *   cache never grows past it. An entry larger than the whole budget is served but not kept.
 * - **Route quota and stale shelf** (2026-12-16 final round): one route's entries hold at most `ROUTE_QUOTA_PERCENT` of
 *   the budget, its own oldest evicted first, so a large route cannot evict the others' reads; the evicted copy of a
 *   `keepStale` route stays on a shelf of `STALE_SHELF_BYTES` beside the budget until its stale time ends, and is taken
 *   back by the next read of its key. Both off by default (100 %, 0 bytes).
 * - **Keys**: the exact request URL, and nothing else. A read whose answer depends on the language carries the API's
 *   `lang` in its URL (`apiLang`), so a German copy never answers a request that asks `lang=en`; a read without `lang`
 *   has a body in no language, the same for every page. So the 21 site languages that ask `lang=en` share one read,
 *   where each language was a key, and a read, of its own. An omitted parameter and a `0` are different URLs, so
 *   different keys. The stored envelope is the API's own, so a `null`
 *   stays `null` and a `0` stays `0`.
 * - **Per-visitor reads** are fetched every time, never stored and never served from the heap. A read is per
 *   visitor when it passes `visitor: true` (a position the visitor gave), carries `accept_terms` (either value: the
 *   consent-gated occupancy), or reads a path in `NEVER_CACHED`.
 * - **An essential read** (`essential: true`: the one read a page cannot stand without, a charging site's own) that
 *   the API refuses with a 429 while no copy is held is asked again, `ESSENTIAL_RETRIES` times at most, after
 *   `ESSENTIAL_RETRY_PAUSE_MS` times the attempt, all attempts and pauses within the caller's one deadline: the API's admission refuses a burst, not the read, so the page is a
 *   moment slower rather than a 503. Every other outcome is answered at once, as for any read.
 * - **At most `maxInFlight` API permits at once** (a read holds 1, a bundled card read `PLACE_CARDS_BUNDLE_PERMITS`; default `API_MAX_IN_FLIGHT`, 4: the site key's share of the API's
 *   admission), across every cache that is handed the same `limiter` (`siteApiLimiter`: the site's, the search's and
 *   the sitemaps' caches, one key). The rest wait in three lanes, each read under its own deadline: a read marked
 *   `first` or `essential` (the page's own: a charging site's, a place's lookup and whereabouts) starts before any card
 *   read, and a card read before a `background` cache's (the sitemaps' and the search's held lists; a verified crawler's read of one is its page's own, `storedLane`), which hold at most
 *   `BACKGROUND_MAX_IN_FLIGHT` permits at once. A read, queued or not, that cannot start with `LIMITER_MIN_START_MS` of its deadline left fails at once, as any failed
 *   read does: its stale copy, else its card's error; the page still answers. A held fresh copy never queues.
 * - **A permit covers the API's call alone** (2026-12-22): it is held from the request sent to the answer's head
 *   (status and headers) read, and goes back before the body is read, decompressed, parsed, trimmed and measured, which
 *   is this process's work on its one event loop, not the API's. The page's line says what each part took
 *   (`lib/page-timing.ts`: the permit wait, the call, the body's read, and the permit held past the head, 0). The
 *   bodies read so are bounded across the process (`WEB_API_BODIES_OPEN_MAX`: one more keeps its permit until it is
 *   read).
 * - **A verified crawler's read** (the request's class `search`, `lib/agent-class.ts`) waits for its permit through what is
 *   left of ITS page budget (#1310: the caller's `timeoutMs`, `withinBudget`), not through the cache's `maxTimeoutMs`:
 *   behind a full limiter its page was otherwise a 503 with nothing held (`lib/degraded.ts`). The API call itself, once
 *   started, still gets at most `maxTimeoutMs`, the API's own hard deadline (`crawlerWaitMs`). Everyone else's read is as
 *   before: its wait and its call within `min(timeoutMs, maxTimeoutMs)`.
 *   A call of the crawler's page's OWN read (`first` or `essential`) that ends unanswered (that deadline passed, or the
 *   connection failed) while no held copy can answer is asked again inside what is left of the budget, at most
 *   `CRAWLER_READ_RETRIES` times, each ask one `crawler_read_again` line: one missed call no longer decides a page
 *   that has six seconds left (prod 2026-12-22, ten exit pages refused to verified crawlers).
 *   The accepted trade-off (2026-12-13): a crawler's queued read holds its first-in-first-out place in its lane for up
 *   to its whole budget, and a person's read gets no priority over it. The site's mixed probe (verified crawlers and
 *   persons together, 80 in flight, 2 000 pages each) measured it: persons 0 503s before and after, degraded person
 *   pages 312 → 31, a person's station page p95 5.65 s → 4.35 s; crawlers 324 503s → 0, at a crawler station page p95
 *   of 12.2 s. A crawler whose client is gone leaves the queue at once: the request's signal (`currentRequestSignal`,
 *   the adapter aborts it when the socket closes) is handed to the limiter with the crawler's read.
 *   A crawler that joins a shorter read of the same key (a person's) which misses does not take that miss as its own:
 *   with budget left it reads the key itself, once, within what is left.
 * - **Retry-After**: an essential read's next attempt waits at least the refusal's `Retry-After`; when that is longer
 *   than what is left of the deadline, the read fails at once instead of waiting to fail.
 * - **Each 429 and 503** is counted on the request's page line by the API's problem type (`lib/api-problems.ts`).
 * - **Trimmed answers** (`trim`, the site cache's `trimSiteAnswer`): what is kept, and handed to the renderer, is the
 *   answer less the parts no renderer of the site reads, so the budget holds more of what pages re-read.
 * - **Concurrent reads of one key** share one API call, and with it the FIRST caller's deadline. A later caller
 *   with a shorter `timeoutMs` waits as long as the first one does, never longer than `API_MAX_TIMEOUT_MS` (a cache's own `maxTimeoutMs`);
 *   one whose own deadline ends before a verified crawler's longer wait does waits only its own, then is answered as a
 *   failed read: the copy held within the rule's stale time, else an error.
 *
 * Server side only, like `client.ts`, whose URL and header rules it reuses. The page's own response headers are
 * not set here. The page reads `ageMs` and keeps the headers the edge reads today, so this cache never hands the
 * edge a page it believes is newer than it is.
 *
 * Its parts stand in `cache/`, one concern each, and this file is the one door to them:
 *  - decisions, pure, the time handed in: `rule.ts` and `site-rules.ts` (how long, and what never), `freshness.ts`,
 *    `held-answer.ts`, `heap.ts` (what is counted, who makes room), `limiter-queue.ts` (whose turn), `deadlines.ts`,
 *    `outcome.ts` (what a status means), and the pauses of `again.ts`;
 *  - state: `store.ts` and `shelf.ts` (the copies), `limiter.ts` (the permits), `flights.ts` (one read per key);
 *  - work: `call.ts` (one API call), `stored-read.ts` (one read and what it keeps), `lines.ts` (the log), and
 *    `create.ts`, which puts them together.
 */
export { ESSENTIAL_RETRIES, ESSENTIAL_RETRY_PAUSE_MS, ESSENTIAL_MIN_ATTEMPT_MS, CRAWLER_READ_RETRIES } from "./cache/again.js";
export { apiBodiesOpen } from "./cache/call.js";
export { cacheKey, createApiCache } from "./cache/create.js";
export { LIMITER_MIN_START_MS, LIMITER_LATE_START_MS, storedLane, crawlerWaitMs } from "./cache/deadlines.js";
export { cacheControlOf, answerHoldMs } from "./cache/freshness.js";
export { DEFAULT_BUDGET_BYTES, ROUTE_QUOTA_PERCENT, STALE_SHELF_BYTES, apiCacheBudgetBytes, HEAP_FACTOR, ENTRY_OVERHEAD_BYTES } from "./cache/heap.js";
export type { ApiLane } from "./cache/limiter-queue.js";
export { API_MAX_IN_FLIGHT, API_MAX_IN_FLIGHT_ENV, LIMITER_WIDE_BYPASS_MS, BACKGROUND_MAX_IN_FLIGHT, createApiLimiter, maxInFlightOf, siteApiLimiter, type ApiLimiter } from "./cache/limiter.js";
export { EVICTION_LOG_INTERVAL_MS, ROUTE_OUTCOMES } from "./cache/lines.js";
export { isDefinitive4xx, retryAfterMsOf } from "./cache/outcome.js";
export { DEFAULT_RULE, NEVER_CACHED, CONSENT_PARAM, cacheClassOf, type CacheRule } from "./cache/rule.js";
export { SITE_CACHE_RULES } from "./cache/site-rules.js";
export type { CachedAnswer, CachedReadOptions, TellDeadline, ApiCacheOptions, ApiCache } from "./cache/types.js";

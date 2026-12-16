/**
 * The site's operational settings: every limit, cap, timeout, queue bound and threshold the server works under, each
 * read from its environment variable, today's value its default, validated once at boot (`readEnv` calls
 * `readSettings` on the process's environment, and so does this module when it is first imported). The modules keep
 * their own names for the values (`LIMITER_MIN_START_MS`, `SEARCH_HELD_TIMEOUT_MS`, ...), each `SETTINGS.<key>`.
 *
 * A value is an integer (milliseconds, seconds, bytes or a count, as its variable's name says) or, for a `frac`, a
 * decimal between 0 and 1. A value out of its range, or settings that do not fit together (`crossChecks`), stop the
 * start with the variable named. `docs/settings.md` lists them all (a test keeps it equal to this one).
 *
 * This module imports only the design leaf's idle timeouts (their defaults live there), so any module may read it.
 */
import { HEADERS_TIMEOUT_MS, KEEP_ALIVE_TIMEOUT_MS, UPSTREAM_IDLE_MS } from "@viafrei/design/http-idle";

export type SettingKind = "int" | "frac";
export type SettingSpec = {
  readonly env: string;
  readonly def: number;
  readonly kind: SettingKind;
  readonly min: number;
  readonly max: number;
  readonly doc: string;
  /** Where it is read: the file and the name it is known by there. */
  readonly usedIn: string;
};

export const SETTING_SPECS = {
  apiCardFairShare: { env: "WEB_API_CARD_FAIR_SHARE", def: 1, kind: "int", min: 0, max: 1, usedIn: "api/cache.ts `API_CARD_FAIR_SHARE` (on at 1)", doc: "1: the limiter's card lane starts first the queued card read of the page holding the fewest card permits, so a page of one card read (charging, place) does not wait out another page's burst (a station page's); 0: first in, first out, as before (the rollback)." },
  limiterMinStartMs: { env: "WEB_LIMITER_MIN_START_MS", def: 200, kind: "int", min: 20, max: 2000, usedIn: "api/cache.ts `LIMITER_MIN_START_MS`", doc: "A queued read waits for a permit at most its deadline less this, so a read granted in time still has this long to run (the site key's measured storage time: p50 89 ms, p90 184 ms)." },
  limiterWideBypassMs: { env: "WEB_LIMITER_WIDE_BYPASS_MS", def: 250, kind: "int", min: 0, max: 2000, usedIn: "api/cache.ts `LIMITER_WIDE_BYPASS_MS`", doc: "How long a queued read that does not fit in the permits free (a bundle of several) at the head of the queue lets reads behind it that do fit start past it; after that no read behind it starts until it has, so the permits coming back are reserved for it. 0: strictly first in, first out (the rollback)." },
  limiterLateStartMs: { env: "WEB_LIMITER_LATE_START_MS", def: 50, kind: "int", min: 5, max: 500, usedIn: "api/cache.ts `LIMITER_LATE_START_MS`", doc: "A read granted late (its grant delayed past the queued wait by a stalled event loop) with this or less left of its deadline is refused unstarted and counted as `limiter`; below `WEB_LIMITER_MIN_START_MS`, so a read granted a little late still runs." },
  backgroundMaxInFlight: { env: "WEB_BACKGROUND_MAX_IN_FLIGHT", def: 1, kind: "int", min: 1, max: 10, usedIn: "api/cache.ts `BACKGROUND_MAX_IN_FLIGHT`", doc: "Permits the held lists (sitemaps', search's) may hold at once; below VIAFREI_API_MAX_IN_FLIGHT." },
  essentialRetries: { env: "WEB_ESSENTIAL_RETRIES", def: 2, kind: "int", min: 0, max: 10, usedIn: "api/cache.ts `ESSENTIAL_RETRIES`", doc: "How often an essential read refused with a 429 is asked again, and the pause before attempt n (n times this)." },
  essentialRetryPauseMs: { env: "WEB_ESSENTIAL_RETRY_PAUSE_MS", def: 250, kind: "int", min: 25, max: 2500, usedIn: "api/cache.ts `ESSENTIAL_RETRY_PAUSE_MS`", doc: "Pause before essential attempt n is n times this, or the refusal's Retry-After when longer." },
  essentialMinAttemptMs: { env: "WEB_ESSENTIAL_MIN_ATTEMPT_MS", def: 250, kind: "int", min: 25, max: 2500, usedIn: "api/cache.ts `ESSENTIAL_MIN_ATTEMPT_MS`", doc: "The least time an essential read's next attempt is given: with less left of the caller's deadline, none is made." },
  apiCacheCeilingBytes: { env: "WEB_API_CACHE_CEILING_BYTES", def: 67_108_864, kind: "int", min: 6_710_887, max: 671_088_640, usedIn: "api/cache.ts `DEFAULT_BUDGET_BYTES`", doc: "The most held heap a cache may have, whatever the heap limit: the fixed budget before viafrei-web#116." },
  apiCachePinPercent: { env: "WEB_API_CACHE_PIN_PERCENT", def: 5, kind: "int", min: 1, max: 25, usedIn: "api/cache.ts `PIN_SHARE_PERCENT`", doc: "The share of a cache's heap budget, percent, its pinned entries (the home's national reads) may hold together; an answer past it is kept evictable. The cache's total can pass its budget by at most this cap." },
  homeKeepAheadMs: { env: "WEB_HOME_KEEP_AHEAD_MS", def: 10_000, kind: "int", min: 1000, max: 60_000, usedIn: "home/national-keeper.ts `KEEP_AHEAD_MS`", doc: "The home's national reads are asked again when their copy has this much or less of its fresh time left; the keeper looks every half of it. Below WEB_API_DEFAULT_FRESH_MS." },
  evictionLogIntervalMs: { env: "WEB_EVICTION_LOG_INTERVAL_MS", def: 60_000, kind: "int", min: 6000, max: 600_000, usedIn: "api/cache.ts `EVICTION_LOG_INTERVAL_MS`", doc: "At most one eviction line a minute per cache; each counts the evictions since the last. Also the interval of the cache's answers-by-route line (WEB_API_CACHE_ROUTES_LINE)." },
  apiDefaultFreshMs: { env: "WEB_API_DEFAULT_FRESH_MS", def: 30_000, kind: "int", min: 3000, max: 300_000, usedIn: "api/cache.ts `DEFAULT_RULE`", doc: "An API answer is served without asking for this long (the default rule)." },
  apiDefaultMaxStaleMs: { env: "WEB_API_DEFAULT_MAX_STALE_MS", def: 600_000, kind: "int", min: 60_000, max: 6_000_000, usedIn: "api/cache.ts `DEFAULT_RULE`", doc: "The last good copy is served this long when the API fails (the default rule)." },
  drivingRulesFreshMs: { env: "WEB_DRIVING_RULES_FRESH_MS", def: 21_600_000, kind: "int", min: 2_160_000, max: 216_000_000, usedIn: "api/cache.ts `SITE_CACHE_RULES`", doc: "/v1/driving-rules: served without asking for this long." },
  drivingRulesMaxStaleMs: { env: "WEB_DRIVING_RULES_MAX_STALE_MS", def: 86_400_000, kind: "int", min: 8_640_000, max: 864_000_000, usedIn: "api/cache.ts `SITE_CACHE_RULES`", doc: "/v1/driving-rules: last good copy kept this long." },
  locationFreshMs: { env: "WEB_LOCATION_FRESH_MS", def: 21_600_000, kind: "int", min: 2_160_000, max: 216_000_000, usedIn: "api/cache.ts `SITE_CACHE_RULES`", doc: "/v1/location at a page's own point (reference data: town, Land, junction, zone): served without asking for this long; a visitor's own point is never kept." },
  locationMaxStaleMs: { env: "WEB_LOCATION_MAX_STALE_MS", def: 86_400_000, kind: "int", min: 8_640_000, max: 864_000_000, usedIn: "api/cache.ts `SITE_CACHE_RULES`", doc: "/v1/location at a page's own point: last good copy kept this long." },
  stationsNearFreshMs: { env: "WEB_STATIONS_NEAR_FRESH_MS", def: 3_600_000, kind: "int", min: 360_000, max: 36_000_000, usedIn: "api/cache.ts `SITE_CACHE_RULES`", doc: "/v1/stations (the station page's stations near its point: the station register's names, points, modes and slugs, nothing live) served without asking for this long; the default rule's 30 s re-asked it on every view of a page in each language past that." },
  stationsNearMaxStaleMs: { env: "WEB_STATIONS_NEAR_MAX_STALE_MS", def: 21_600_000, kind: "int", min: 2_160_000, max: 216_000_000, usedIn: "api/cache.ts `SITE_CACHE_RULES`", doc: "/v1/stations: last good copy kept this long." },
  speedCamerasFreshMs: { env: "WEB_SPEED_CAMERAS_FRESH_MS", def: 3_600_000, kind: "int", min: 360_000, max: 36_000_000, usedIn: "api/cache.ts `SITE_CACHE_RULES`", doc: "/v1/speed-cameras: served without asking for this long." },
  speedCamerasMaxStaleMs: { env: "WEB_SPEED_CAMERAS_MAX_STALE_MS", def: 21_600_000, kind: "int", min: 2_160_000, max: 216_000_000, usedIn: "api/cache.ts `SITE_CACHE_RULES`", doc: "/v1/speed-cameras: last good copy kept this long." },
  parkingFreshMs: { env: "WEB_PARKING_FRESH_MS", def: 120_000, kind: "int", min: 12_000, max: 1_200_000, usedIn: "api/cache.ts `SITE_CACHE_RULES`", doc: "/v1/parking-options and a motorway's parking-options (sites with their occupancy): served without asking for this long. Measured 2026-12-16: the feeds write every 2 to 5 min, a site's free count changes every 11 min at the median (every 6.7 min at the quarter)." },
  chargingFreshMs: { env: "WEB_CHARGING_FRESH_MS", def: 120_000, kind: "int", min: 12_000, max: 1_200_000, usedIn: "api/cache.ts `SITE_CACHE_RULES`", doc: "/v1/charging-options and a motorway's charging (sites with their points' status): served without asking for this long. Measured 2026-12-16: the status feeds write every 1 to 16 min, 10 % of the sites change a status within an hour." },
  conditionsFreshMs: { env: "WEB_CONDITIONS_FRESH_MS", def: 120_000, kind: "int", min: 12_000, max: 1_200_000, usedIn: "api/cache.ts `SITE_CACHE_RULES`", doc: "A motorway's conditions: served without asking for this long. Measured 2026-12-16: the Autobahn GmbH sweep runs every 5.3 min a road, a road's reports change hourly at the median (every 6 min at the busiest tenth)." },
  placeCardsFreshMs: { env: "WEB_PLACE_CARDS_FRESH_MS", def: 120_000, kind: "int", min: 12_000, max: 1_200_000, usedIn: "api/cache.ts `SITE_CACHE_RULES`", doc: "/v1/place-cards (the bundled card read): served without asking for at most this long, and never past the answer's own max-age." },
  parkingMaxStaleMs: { env: "WEB_PARKING_MAX_STALE_MS", def: 600_000, kind: "int", min: 60_000, max: 6_000_000, usedIn: "api/cache.ts `SITE_CACHE_RULES`", doc: "/v1/parking-options and a motorway's parking-options: the last good copy is served this long when the API fails." },
  chargingMaxStaleMs: { env: "WEB_CHARGING_MAX_STALE_MS", def: 600_000, kind: "int", min: 60_000, max: 6_000_000, usedIn: "api/cache.ts `SITE_CACHE_RULES`", doc: "/v1/charging-options and a motorway's charging: the last good copy is served this long when the API fails." },
  conditionsMaxStaleMs: { env: "WEB_CONDITIONS_MAX_STALE_MS", def: 600_000, kind: "int", min: 60_000, max: 6_000_000, usedIn: "api/cache.ts `SITE_CACHE_RULES`", doc: "A motorway's conditions: the last good copy is served this long when the API fails." },
  placeCardsMaxStaleMs: { env: "WEB_PLACE_CARDS_MAX_STALE_MS", def: 600_000, kind: "int", min: 60_000, max: 6_000_000, usedIn: "api/cache.ts `SITE_CACHE_RULES`", doc: "/v1/place-cards: the last good bundle, and each card's last good answer, served this long when the API fails." },
  placeCardsBareFreshMs: { env: "WEB_PLACE_CARDS_BARE_FRESH_MS", def: 30_000, kind: "int", min: 3000, max: 300_000, usedIn: "api/cache.ts `SITE_CACHE_RULES`", doc: "/v1/place-cards answered no-store with a card that answered (one unversioned card makes the API say no-store): kept this long, as each card's single read was before." },
  siteListsFreshMs: { env: "WEB_SITE_LISTS_FRESH_MS", def: 3_600_000, kind: "int", min: 360_000, max: 36_000_000, usedIn: "api/cache.ts `SITE_CACHE_RULES`", doc: "A motorway's car parks (OpenStreetMap's sites along the road, no live field): served without asking for this long. The list of sites changes rarely; the occupancy is in the parking options." },
  siteListsMaxStaleMs: { env: "WEB_SITE_LISTS_MAX_STALE_MS", def: 21_600_000, kind: "int", min: 2_160_000, max: 216_000_000, usedIn: "api/cache.ts `SITE_CACHE_RULES`", doc: "A motorway's car parks: the last good copy is served this long when the API fails." },
  cardRetry: { env: "WEB_CARD_RETRY", def: 1, kind: "int", min: 0, max: 1, usedIn: "lib/motorway-retry-href.ts `CARD_RETRY_ON`", doc: "1: a motorway card (parking, charging) whose read failed with no copy held carries its fragment's address and the browser asks it again (`lib/motorway-retry.ts`); crawlers and clients without script read the error as before. 0: off, the card as before (the rollback)." },
  cardRetryFirstWaitMs: { env: "WEB_CARD_RETRY_FIRST_WAIT_MS", def: 1500, kind: "int", min: 250, max: 10_000, usedIn: "lib/motorway-retry-href.ts `CARD_RETRY_WAITS_MS` (the first)", doc: "The browser's wait before its first ask of a failed motorway card, from the script's start." },
  cardRetryTries: { env: "WEB_CARD_RETRY_TRIES", def: 2, kind: "int", min: 1, max: 3, usedIn: "lib/motorway-retry-href.ts `CARD_RETRY_WAITS_MS` (how many)", doc: "How often the browser asks a failed motorway card at most, a page view; a 4xx answer ends the asks at once." },
  cardRetryBackoffPercent: { env: "WEB_CARD_RETRY_BACKOFF_PERCENT", def: 250, kind: "int", min: 100, max: 500, usedIn: "lib/motorway-retry-href.ts `CARD_RETRY_WAITS_MS` (each after the first)", doc: "Each wait after the first is the one before times this, percent (1500 ms then 3750 ms by default)." },
  cardRetryTimeoutMs: { env: "WEB_CARD_RETRY_TIMEOUT_MS", def: 2000, kind: "int", min: 200, max: 20_000, usedIn: "pages/fragment/motorway-card.ts `CARD_RETRY_TIMEOUT_MS`", doc: "The fragment's read deadline (its page's reads, through the site cache and limiter), within the request's own page budget." },
  apiCacheRoutesLine: { env: "WEB_API_CACHE_ROUTES_LINE", def: 1, kind: "int", min: 0, max: 1, usedIn: "api/cache.ts `ROUTES_LINE_ON`", doc: "1: a named API cache writes its answers by route, held entries and bytes and the process's heap use (`api_cache_routes`) at most every WEB_EVICTION_LOG_INTERVAL_MS. 0: no such line." },
  readTimeoutCeilingMs: { env: "WEB_READ_TIMEOUT_CEILING_MS", def: 2_000, kind: "int", min: 200, max: 20_000, usedIn: "lib/env.ts `MAX_TILE_TIMEOUT_MS`, `MAX_PLACE_TIMEOUT_MS`", doc: "The most WEB_TILE_TIMEOUT_MS and WEB_PLACE_TIMEOUT_MS may say (#1166: the edge proxy outlasts it by far); their default when unset, if lower than 2 s." },
  apiMaxTimeoutMs: { env: "WEB_API_MAX_TIMEOUT_MS", def: 2000, kind: "int", min: 200, max: 20_000, usedIn: "api/client.ts `API_MAX_TIMEOUT_MS`", doc: "The site's two-second ceiling (#1166), the API's own hard deadline as well." },
  heapShareApi: { env: "WEB_HEAP_SHARE_API", def: 0.16, kind: "frac", min: 0.016, max: 1.0, usedIn: "lib/heap-budget.ts `HEAP_SHARES.api`", doc: "The site API cache's share of the old space." },
  heapShareSearch: { env: "WEB_HEAP_SHARE_SEARCH", def: 0.06, kind: "frac", min: 0.006, max: 1.0, usedIn: "lib/heap-budget.ts `HEAP_SHARES.search`", doc: "The search's held lists' share of the old space." },
  heapShareSitemap: { env: "WEB_HEAP_SHARE_SITEMAP", def: 0.06, kind: "frac", min: 0.006, max: 1.0, usedIn: "lib/heap-budget.ts `HEAP_SHARES.sitemap`", doc: "The sitemaps' held lists' share of the old space." },
  heapHeadroomFraction: { env: "WEB_HEAP_HEADROOM_FRACTION", def: 0.6, kind: "frac", min: 0.06, max: 0.9, usedIn: "lib/heap-budget.ts `HEAP_HEADROOM_FRACTION`", doc: "The least part of the old space the stores together leave to everything else." },
  podMemoryHeadroomFraction: { env: "WEB_POD_MEMORY_HEADROOM_FRACTION", def: 0.3, kind: "frac", min: 0.03, max: 0.9, usedIn: "lib/heap-budget.ts `POD_MEMORY_HEADROOM`", doc: "With an explicit --max-old-space-size and a container memory limit, the part of the limit the whole V8 heap (old space and young generation) must leave free: refused at start otherwise." },
  liveMaxFraction: { env: "WEB_LIVE_MAX_FRACTION", def: 0.8, kind: "frac", min: 0.08, max: 1.0, usedIn: "scripts/place-heap-load.ts `LIVE_MAX_FRACTION`", doc: "The most of the old space the heap may hold after a full collection, every store full." },
  searchHeldTimeoutMs: { env: "WEB_SEARCH_HELD_TIMEOUT_MS", def: 8000, kind: "int", min: 800, max: 80_000, usedIn: "blocks/site-search.ts `SEARCH_HELD_TIMEOUT_MS`", doc: "A held list's own read deadline: the station list is ~8,500 records; the page never waits this long (`within`)." },
  searchSuggestDeadlineMs: { env: "WEB_SEARCH_SUGGEST_DEADLINE_MS", def: 250, kind: "int", min: 25, max: 2500, usedIn: "blocks/site-search.ts `SEARCH_SUGGEST_DEADLINE_MS`", doc: "The digest's deadlines per kind: a suggestion list 250 ms, a results page 1 200 ms." },
  searchResultsDeadlineMs: { env: "WEB_SEARCH_RESULTS_DEADLINE_MS", def: 1200, kind: "int", min: 120, max: 12_000, usedIn: "blocks/site-search.ts `SEARCH_RESULTS_DEADLINE_MS`", doc: "How long the results page waits for its reads." },
  searchHeldFreshMs: { env: "WEB_SEARCH_HELD_FRESH_MS", def: 3_600_000, kind: "int", min: 360_000, max: 36_000_000, usedIn: "blocks/site-search.ts `SEARCH_HELD_RULE`", doc: "The search's held lists: asked at most this often." },
  searchHeldMaxStaleMs: { env: "WEB_SEARCH_HELD_MAX_STALE_MS", def: 86_400_000, kind: "int", min: 8_640_000, max: 864_000_000, usedIn: "blocks/site-search.ts `SEARCH_HELD_RULE`", doc: "The search's held lists: the last good list kept this long." },
  sitemapApiTimeoutMs: { env: "WEB_SITEMAP_API_TIMEOUT_MS", def: 8000, kind: "int", min: 800, max: 80_000, usedIn: "lib/sitemap-api.ts `SITEMAP_API_TIMEOUT_MS`", doc: "The digest's lists were read with 8 s (`INDEX_TIMEOUT_MS`); the API's are given the same." },
  catalogueFreshMs: { env: "WEB_CATALOGUE_FRESH_MS", def: 10_800_000, kind: "int", min: 1_080_000, max: 108_000_000, usedIn: "lib/sitemap-api.ts `CATALOGUE_RULE`", doc: "The sitemaps' catalogues: asked at most this often." },
  catalogueMaxStaleMs: { env: "WEB_CATALOGUE_MAX_STALE_MS", def: 86_400_000, kind: "int", min: 8_640_000, max: 864_000_000, usedIn: "lib/sitemap-api.ts `CATALOGUE_RULE`", doc: "The sitemaps' catalogues: the last good list kept this long." },
  cataloguePageLimit: { env: "WEB_CATALOGUE_PAGE_LIMIT", def: 50_000, kind: "int", min: 5000, max: 500_000, usedIn: "lib/sitemap-api.ts `CATALOGUE_PAGE_LIMIT`", doc: "The most the API gives in one page, and the most pages followed (a cursor that never ends is no list)." },
  catalogueMaxPages: { env: "WEB_CATALOGUE_MAX_PAGES", def: 20, kind: "int", min: 2, max: 200, usedIn: "lib/sitemap-api.ts `CATALOGUE_MAX_PAGES`", doc: "The most catalogue pages one list reads." },
  sitemapPlacesIndexTimeoutMs: { env: "WEB_SITEMAP_PLACES_INDEX_TIMEOUT_MS", def: 8000, kind: "int", min: 800, max: 80_000, usedIn: "pages/sitemap-places.xml.ts `INDEX_TIMEOUT_MS`", doc: "The digest's index can take longer than one tile: it lists every town." },
  pageHeldMaxBytes: { env: "WEB_PAGE_HELD_MAX_BYTES", def: 8_388_608, kind: "int", min: 838_861, max: 83_886_080, usedIn: "lib/page-held.ts `PAGE_HELD_MAX_BYTES`", doc: "Held crawler pages, gzip, in all." },
  pageHeldEntryMaxBytes: { env: "WEB_PAGE_HELD_ENTRY_MAX_BYTES", def: 1_048_576, kind: "int", min: 104_858, max: 10_485_760, usedIn: "lib/page-held.ts `PAGE_HELD_ENTRY_MAX_BYTES`", doc: "One held crawler page, gzip, at most." },
  sitemapHeldMax: { env: "WEB_SITEMAP_HELD_MAX", def: 2000, kind: "int", min: 200, max: 20_000, usedIn: "lib/sitemap-held.ts `SITEMAP_HELD_MAX`", doc: "Bound of the held bodies: every sitemap address of every language and part, with room to spare." },
  sitemapHeldMaxBytes: { env: "WEB_SITEMAP_HELD_MAX_BYTES", def: 4_194_304, kind: "int", min: 419_431, max: 41_943_040, usedIn: "lib/sitemap-held.ts `SITEMAP_HELD_MAX_BYTES`", doc: "Held sitemap bodies, gzip, in all." },
  sitemapHeldEntryMaxBytes: { env: "WEB_SITEMAP_HELD_ENTRY_MAX_BYTES", def: 1_048_576, kind: "int", min: 104_858, max: 10_485_760, usedIn: "lib/sitemap-held.ts `SITEMAP_HELD_ENTRY_MAX_BYTES`", doc: "One held sitemap body, gzip, at most." },
  sitemapWarmReadyMs: { env: "WEB_SITEMAP_WARM_READY_MS", def: 30_000, kind: "int", min: 3000, max: 120_000, usedIn: "lib/sitemap-warm.ts `SITEMAP_WARM_READY_MS`", doc: "The longest a fresh process answers `/healthz` 503 while it builds the de and en sitemap files from the API's lists (the boot warm-up); past it the process is ready anyway and logs `sitemap_warm_timeout`." },
  pageBudgetMs: { env: "WEB_PAGE_BUDGET_MS", def: 2000, kind: "int", min: 200, max: 20_000, usedIn: "lib/page-budget.ts `PAGE_BUDGET_MS`", doc: "A person's page budget." },
  crawlerPageBudgetMs: { env: "WEB_CRAWLER_PAGE_BUDGET_MS", def: 8000, kind: "int", min: 800, max: 80_000, usedIn: "lib/page-budget.ts `CRAWLER_PAGE_BUDGET_MS`", doc: "A verified crawler's page budget." },
  placePageBudgetMs: { env: "WEB_PLACE_PAGE_BUDGET_MS", def: 2000, kind: "int", min: 200, max: 20_000, usedIn: "lib/place-page.ts `PLACE_PAGE_BUDGET_MS`", doc: "A place page's budget." },
  placePageCardsMs: { env: "WEB_PLACE_PAGE_CARDS_MS", def: 1200, kind: "int", min: 120, max: 12_000, usedIn: "lib/place-page.ts `PLACE_PAGE_CARDS_MS`", doc: "How long a place page's first render waits for its cards before it renders them as loading (#1166)." },
  placeIndexReserveMs: { env: "WEB_PLACE_INDEX_RESERVE_MS", def: 400, kind: "int", min: 40, max: 4000, usedIn: "lib/place-page.ts `PLACE_INDEX_RESERVE_MS`", doc: "The part of the budget kept for the name index when the cards are late (the digest holds it in memory: no pool)." },
  placeCardsBundlePermits: { env: "WEB_PLACE_CARDS_BUNDLE_PERMITS", def: 4, kind: "int", min: 1, max: 40, usedIn: "blocks/place-cards.ts `PLACE_CARDS_BUNDLE_PERMITS`", doc: "The API permits one bundled card read (`listPlaceCards`) holds of the site key's VIAFREI_API_MAX_IN_FLIGHT; it must equal the API's effective `admission.cards_inflight` (when that is 0, half the key's per-key in-flight cap). The default 4 mirrors prod's per-key cap 8 with cards_inflight 0 (half of 8); the API's own default per-key cap, 4, would give 2. The API takes the permits one by one up to that number, so the site's count is a safe upper bound. At most VIAFREI_API_MAX_IN_FLIGHT; equal to it is valid but slow, so keep VIAFREI_API_MAX_IN_FLIGHT at least twice it." },
  placeCardsBundle: { env: "WEB_PLACE_CARDS_BUNDLE", def: 1, kind: "int", min: 0, max: 1, usedIn: "blocks/place-cards.ts `PLACE_CARDS_BUNDLE` (on at 1)", doc: "1: the place, charging and station pages read their cards in one bundled read (`listPlaceCards`, viafrei-api 2.9.0 or later); 0: one read per card, as before (the rollback, no release needed, and the setting for an API older than 2.9.0)." },
  cardsMinMs: { env: "WEB_CARDS_MIN_MS", def: 250, kind: "int", min: 25, max: 2500, usedIn: "lib/place-first.ts `CARDS_MIN_MS`", doc: "The least time the cards get, ms: a warm digest answers in well under 10." },
  panelDeadlineMs: { env: "WEB_PANEL_DEADLINE_MS", def: 500, kind: "int", min: 50, max: 5000, usedIn: "lib/fill.ts `PANEL_DEADLINE_MS`", doc: "A page panel's read deadline." },
  searchPageTimeoutMs: { env: "WEB_SEARCH_PAGE_TIMEOUT_MS", def: 1500, kind: "int", min: 150, max: 15_000, usedIn: "lib/search-page.ts `SEARCH_PAGE_TIMEOUT_MS`", doc: "The search page's read deadline." },
  headerSuggestTimeoutMs: { env: "WEB_HEADER_SUGGEST_TIMEOUT_MS", def: 300, kind: "int", min: 30, max: 3000, usedIn: "lib/header-suggest.ts `HEADER_SUGGEST_TIMEOUT_MS`", doc: "The header suggestions' read deadline." },
  spotTimeoutMs: { env: "WEB_SPOT_TIMEOUT_MS", def: 1500, kind: "int", min: 150, max: 15_000, usedIn: "lib/spot.ts `SPOT_TIMEOUT_MS`", doc: "Under the island's 2 s, with the digest's own deadlines (connect 500 ms, statement 800 ms) inside it." },
  sidDeadlineMs: { env: "WEB_SID_DEADLINE_MS", def: 2000, kind: "int", min: 200, max: 20_000, usedIn: "lib/sid.ts `SID_DEADLINE_MS`", doc: "The visitor waits at most this long (owner 2026-10-26, the two-second ceiling)." },
  placeAsksSsrMs: { env: "WEB_PLACE_ASKS_SSR_MS", def: 400, kind: "int", min: 40, max: 4000, usedIn: "lib/place-asks.ts `PLACE_ASKS_SSR_MS`", doc: "How long a first render waits for a place's answers, ms; the background fill waits longer." },
  placeAsksFillMs: { env: "WEB_PLACE_ASKS_FILL_MS", def: 2500, kind: "int", min: 250, max: 25_000, usedIn: "lib/place-asks.ts `PLACE_ASKS_FILL_MS`", doc: "How long the place questions' fill waits." },
  liveMapReadMs: { env: "WEB_LIVE_MAP_READ_MS", def: 600, kind: "int", min: 60, max: 6000, usedIn: "blocks/live-map.ts `LIVE_MAP_READ_MS`", doc: "How long a Land page waits for the live map's reads before it draws the base map instead (the main app's `LIVE_MAP_READ_MS`)." },
  aroundListMax: { env: "WEB_AROUND_LIST_MAX", def: 30, kind: "int", min: 3, max: 300, usedIn: "blocks/motorway-around.ts `AROUND_LIST_MAX`", doc: "At most this many items in a motorway's around list (the count line counts every one)." },
  aroundMinMs: { env: "WEB_AROUND_MIN_MS", def: 250, kind: "int", min: 25, max: 2500, usedIn: "lib/motorway-around.ts `AROUND_MIN_MS`", doc: "The least time worth reading a motorway's surroundings." },
  placeBusyRefillMs: { env: "WEB_PLACE_BUSY_REFILL_MS", def: 2000, kind: "int", min: 200, max: 20_000, usedIn: "lib/fragment-route.ts `PLACE_BUSY_REFILL_MS`", doc: "#1184: how long the placeholder of a refused fill waits before it asks again (the filler's own floor)." },
  fragmentMaxBodyBytes: { env: "WEB_FRAGMENT_MAX_BODY_BYTES", def: 512, kind: "int", min: 52, max: 5120, usedIn: "lib/fragment-route.ts `MAX_BODY`", doc: "The largest fragment request body." },
  sidMaxBodyBytes: { env: "WEB_SID_MAX_BODY_BYTES", def: 2048, kind: "int", min: 205, max: 20_480, usedIn: "lib/sid.ts `MAX_BODY`", doc: "The largest SID request body." },
  fuelRefreshBgMs: { env: "WEB_FUEL_REFRESH_BG_MS", def: 1500, kind: "int", min: 150, max: 15_000, usedIn: "lib/fuel-refresh.ts `FUEL_REFRESH_BG_MS`", doc: "How long a background request (the island's POST) waits for it: just over viafrei-api's own 1 200 ms deadline for the source." },
  fuelFillMinMs: { env: "WEB_FUEL_FILL_MIN_MS", def: 2000, kind: "int", min: 200, max: 20_000, usedIn: "lib/fuel-refresh.ts `FUEL_FILL_MIN_MS`", doc: "The fuel fill's least wait." },
  fuelFillMaxMs: { env: "WEB_FUEL_FILL_MAX_MS", def: 300_000, kind: "int", min: 30_000, max: 3_000_000, usedIn: "lib/fuel-refresh.ts `FUEL_FILL_MAX_MS`", doc: "The longest wait between two re-reads of a pending card, ms." },
  fuelFillHeadMaxMs: { env: "WEB_FUEL_FILL_HEAD_MAX_MS", def: 60_000, kind: "int", min: 6000, max: 600_000, usedIn: "lib/fuel-refresh.ts `FUEL_FILL_HEAD_MAX_MS`", doc: "The head's back-off ceiling: one key spacing, within which the head's own request is sent." },
  fuelFillRetryMs: { env: "WEB_FUEL_FILL_RETRY_MS", def: 30_000, kind: "int", min: 3000, max: 300_000, usedIn: "lib/fuel-refresh.ts `FUEL_FILL_RETRY_MS`", doc: "Our own process unreachable or answering 5xx (a restart): the re-read waits this long." },
  fuelFillMarginMs: { env: "WEB_FUEL_FILL_MARGIN_MS", def: 1500, kind: "int", min: 150, max: 15_000, usedIn: "lib/fuel-refresh.ts `FUEL_FILL_MARGIN_MS`", doc: "Added to the queue's ETA: the request's own time to be sent and stored." },
  geoipRecheckMs: { env: "WEB_GEOIP_RECHECK_MS", def: 3_600_000, kind: "int", min: 360_000, max: 36_000_000, usedIn: "location/geoip.ts `GEOIP_RECHECK_MS`", doc: "How often the shared reader looks whether the monthly refresh replaced the file (a rename keeps the old inode open)." },
  tryItMaxAgeMs: { env: "WEB_TRY_IT_MAX_AGE_MS", def: 86_400_000, kind: "int", min: 8_640_000, max: 864_000_000, usedIn: "lib/try-it.ts `TRY_IT_MAX_AGE_MS`", doc: "The page's own ceiling (#992 \"no example answer older than 24 h\"); the MCP side's is far shorter." },
  tryItMaxBytes: { env: "WEB_TRY_IT_MAX_BYTES", def: 64_000, kind: "int", min: 6400, max: 640_000, usedIn: "lib/try-it.ts `TRY_IT_MAX_BYTES`", doc: "The largest result the page prints; a bigger one is not shown rather than cut (a cut JSON is not a response)." },
  verifiedTtlMs: { env: "WEB_CRAWLER_VERIFIED_TTL_MS", def: 86_400_000, kind: "int", min: 8_640_000, max: 604_800_000, usedIn: "overload/crawler-verify.ts `VERIFIED_TTL_MS`", doc: "A verified crawler's verdict is kept this long." },
  unverifiedTtlMs: { env: "WEB_CRAWLER_UNVERIFIED_TTL_MS", def: 3_600_000, kind: "int", min: 360_000, max: 86_400_000, usedIn: "overload/crawler-verify.ts `UNVERIFIED_TTL_MS`", doc: "A refused crawler claim's verdict is kept this long." },
  unknownTtlMs: { env: "WEB_CRAWLER_UNKNOWN_TTL_MS", def: 60_000, kind: "int", min: 6000, max: 3_600_000, usedIn: "overload/crawler-verify.ts `UNKNOWN_TTL_MS`", doc: "An undecided verdict (lookup failed) is kept this long." },
  verdictMax: { env: "WEB_CRAWLER_VERDICT_MAX", def: 50_000, kind: "int", min: 5000, max: 500_000, usedIn: "overload/crawler-verify.ts `VERDICT_MAX`", doc: "Crawler verdicts kept, count." },
  lookupTimeoutMs: { env: "WEB_CRAWLER_LOOKUP_TIMEOUT_MS", def: 500, kind: "int", min: 50, max: 5000, usedIn: "overload/crawler-verify.ts `LOOKUP_TIMEOUT_MS`", doc: "A crawler's DNS lookup deadline." },
  rangesRefreshMs: { env: "WEB_CRAWLER_RANGES_REFRESH_MS", def: 86_400_000, kind: "int", min: 8_640_000, max: 864_000_000, usedIn: "overload/crawler-verify.ts `RANGES_REFRESH_MS`", doc: "A range file is fetched at most once a day; a failed fetch is tried again after an hour." },
  rangesRetryMs: { env: "WEB_CRAWLER_RANGES_RETRY_MS", def: 3_600_000, kind: "int", min: 360_000, max: 36_000_000, usedIn: "overload/crawler-verify.ts `RANGES_RETRY_MS`", doc: "A failed ranges read is asked again after this." },
  tripWindowMs: { env: "WEB_TRIP_WINDOW_MS", def: 10_000, kind: "int", min: 1000, max: 600_000, usedIn: "overload/trip.ts `TRIP_WINDOW_MS`", doc: "How long one client's count runs." },
  tripLimit: { env: "WEB_TRIP_LIMIT", def: 4, kind: "int", min: 1, max: 100, usedIn: "overload/trip.ts `TRIP_LIMIT`", doc: "Requests one client may make in a trip window under pressure." },
  tripMaxClients: { env: "WEB_TRIP_MAX_CLIENTS", def: 20_000, kind: "int", min: 2000, max: 200_000, usedIn: "overload/trip.ts `TRIP_MAX_CLIENTS`", doc: "The most clients counted at once; past it the oldest count is dropped." },
  tripFlushMs: { env: "WEB_TRIP_FLUSH_MS", def: 3_600_000, kind: "int", min: 360_000, max: 36_000_000, usedIn: "overload/trip.ts `TRIP_FLUSH_MS`", doc: "How often the counts are written: hourly aggregates only (#1184 P9)." },
  pressureMinIntervalMs: { env: "WEB_PRESSURE_MIN_INTERVAL_MS", def: 1000, kind: "int", min: 100, max: 10_000, usedIn: "overload/pressure.ts `PRESSURE_MIN_INTERVAL_MS`", doc: "The pressure reading is taken at most this often." },
  pressureTimeoutMs: { env: "WEB_PRESSURE_TIMEOUT_MS", def: 250, kind: "int", min: 25, max: 2500, usedIn: "overload/pressure.ts `PRESSURE_TIMEOUT_MS`", doc: "The pressure reading's deadline." },
  passMaxAgeS: { env: "WEB_PASS_MAX_AGE_S", def: 43_200, kind: "int", min: 4320, max: 86_400, usedIn: "overload/pass.ts `PASS_MAX_AGE_S`", doc: "P3: the most a pass is accepted after its signed issue time \u2014 twelve hours." },
  passMaxUses: { env: "WEB_PASS_MAX_USES", def: 600, kind: "int", min: 60, max: 6000, usedIn: "overload/pass.ts `PASS_MAX_USES`", doc: "P5: how many pages one pass may carry while the overload lasts; a person reads far fewer in twelve hours." },
  challengeTtlS: { env: "WEB_CHALLENGE_TTL_S", def: 600, kind: "int", min: 60, max: 3600, usedIn: "overload/pass.ts `CHALLENGE_TTL_S`", doc: "How long a challenge may be solved after it was issued." },
  powBits: { env: "WEB_POW_BITS", def: 12, kind: "int", min: 10, max: 20, usedIn: "overload/pass.ts `POW_BITS`", doc: "The challenge's proof-of-work difficulty, bits." },
  passMemoryMax: { env: "WEB_PASS_MEMORY_MAX", def: 50_000, kind: "int", min: 5000, max: 500_000, usedIn: "overload/pass.ts `PASS_MEMORY_MAX`", doc: "Bounds of the two in-memory maps (P5, P9's bound)." },
  challengeRetryAfterS: { env: "WEB_CHALLENGE_RETRY_AFTER_S", def: 60, kind: "int", min: 6, max: 600, usedIn: "overload/challenge.ts `RETRY_AFTER_S`", doc: "The challenge page's Retry-After." },
  challengeGuardS: { env: "WEB_CHALLENGE_GUARD_S", def: 30, kind: "int", min: 3, max: 300, usedIn: "overload/challenge.ts `GUARD_S`", doc: "How long after the challenge's server second its reload guard still stops the page (#1205): the reload right after the answer, never a later visit. Handed to the script as `data-guard`." },
  apiMaxInFlight: { env: "VIAFREI_API_MAX_IN_FLIGHT", def: 4, kind: "int", min: 1, max: 40, usedIn: "api/cache.ts `API_MAX_IN_FLIGHT` (default), `maxInFlightOf`", doc: "API permits in flight across the site's caches (a bundled card read holds WEB_PLACE_CARDS_BUNDLE_PERMITS, any other read 1): the site key's share of the API's admission." },
  tileTimeoutMs: { env: "WEB_TILE_TIMEOUT_MS", def: 2000, kind: "int", min: 200, max: 20_000, usedIn: "lib/env.ts `readEnv` (`tileTimeoutMs`)", doc: "A tile's read deadline; at most WEB_READ_TIMEOUT_CEILING_MS (#1166)." },
  placeTimeoutMs: { env: "WEB_PLACE_TIMEOUT_MS", def: 2000, kind: "int", min: 200, max: 20_000, usedIn: "lib/env.ts `readEnv` (`placeTimeoutMs`)", doc: "A place read's deadline; at most WEB_READ_TIMEOUT_CEILING_MS (#1166)." },
  upstreamIdleMs: { env: "WEB_UPSTREAM_IDLE_MS", def: UPSTREAM_IDLE_MS, kind: "int", min: 9000, max: 280_000, usedIn: "server/entry.ts (checked against the keep-alive)", doc: "What the proxy in front keeps an idle upstream connection for; the keep-alive must outlast it (`@viafrei/design/http-idle`)." },
  keepAliveTimeoutMs: { env: "WEB_KEEP_ALIVE_TIMEOUT_MS", def: KEEP_ALIVE_TIMEOUT_MS, kind: "int", min: 12_000, max: 290_000, usedIn: "server/entry.ts `withIdleTimeouts`", doc: "How long the server keeps an idle keep-alive connection: above WEB_UPSTREAM_IDLE_MS." },
  headersTimeoutMs: { env: "WEB_HEADERS_TIMEOUT_MS", def: HEADERS_TIMEOUT_MS, kind: "int", min: 12_500, max: 299_000, usedIn: "server/entry.ts `withIdleTimeouts`", doc: "How long the server waits for a request's headers: above the keep-alive, below Node's 300 s requestTimeout." },
  searchStoreCeilingBytes: { env: "WEB_SEARCH_STORE_CEILING_BYTES", def: 25_165_824, kind: "int", min: 2_516_583, max: 251_658_240, usedIn: "blocks/site-search.ts `SEARCH_API_BUDGET_BYTES` (ceiling)", doc: "The most held heap the search's store may have, whatever its share." },
  sitemapStoreCeilingBytes: { env: "WEB_SITEMAP_STORE_CEILING_BYTES", def: 25_165_824, kind: "int", min: 2_516_583, max: 251_658_240, usedIn: "lib/sitemap-api.ts `SITEMAP_API_BUDGET_BYTES` (ceiling)", doc: "The most held heap the sitemaps' store may have, whatever its share." },
  newsPageLimit: { env: "WEB_NEWS_PAGE_LIMIT", def: 100, kind: "int", min: 10, max: 1000, usedIn: "blocks/news-traffic.ts `NEWS_PAGE_LIMIT`", doc: "Closures asked per page of the news read." },
  newsMaxPages: { env: "WEB_NEWS_MAX_PAGES", def: 3, kind: "int", min: 1, max: 30, usedIn: "blocks/news-traffic.ts `NEWS_MAX_PAGES`", doc: "Pages of the news read at most." },
  roadSituationsRead: { env: "WEB_ROAD_SITUATIONS_READ", def: 200, kind: "int", min: 20, max: 200, usedIn: "blocks/road-page.ts `ROAD_SITUATIONS_READ`", doc: "Rows a road page reads (listRoadSituations limit), newest first: 200, the API's most, so the page lists every reading it holds (2026-12-15; 40 before, the main app's bound)." },
  motorwayIndexSummaryRoads: { env: "WEB_MOTORWAY_INDEX_SUMMARY_ROADS", def: 6, kind: "int", min: 1, max: 30, usedIn: "blocks/motorway-index.ts `SUMMARY_ROADS_MAX`", doc: "Motorways the index's summary names per line, the rest as +N (the main app's SUMMARY_ROADS_MAX)." },
  motorwayIndexDescriptionMax: { env: "WEB_MOTORWAY_INDEX_DESCRIPTION_MAX", def: 158, kind: "int", min: 80, max: 300, usedIn: "blocks/motorway-index.ts `INDEX_DESCRIPTION_MAX`", doc: "The longest description the index's summary writes (the main app's SEO_DESCRIPTION_MAX); a longer one leaves the catalogue's." },
  motorwayPagerPagesMax: { env: "WEB_MOTORWAY_PAGER_PAGES_MAX", def: 10, kind: "int", min: 1, max: 99, usedIn: "blocks/motorway-pager.ts `MOTORWAY_PAGER_PAGES_MAX`", doc: "The most pages of a motorway's conditions the whole list reads by the API's cursor (a card's `?<card>=N`, its fold's steps, a stretch, a search), the later ones asked ahead (`WEB_MOTORWAY_CONDITIONS_CONCURRENCY`)." },
  motorwayConditionsLimit: { env: "WEB_MOTORWAY_CONDITIONS_LIMIT", def: 100, kind: "int", min: 10, max: 100, usedIn: "blocks/motorway-pager.ts `MOTORWAY_CONDITIONS_LIMIT`", doc: "Situations per page of a motorway's whole list (the API's `limit`, at most 100), read page after page by the cursor, up to `WEB_MOTORWAY_PAGER_PAGES_MAX`, so every card lists every situation it holds." },
  motorwayWholeListBudgetMs: { env: "WEB_MOTORWAY_WHOLE_LIST_BUDGET_MS", def: 8000, kind: "int", min: 2000, max: 9_000, usedIn: "blocks/motorway-pager.ts `MOTORWAY_WHOLE_LIST_BUDGET_MS`", doc: "The deadline of a motorway's whole list of conditions (a card's `?<card>=N`, its fold's steps, a stretch, a search), measured from the start of the page's read: the pages past the first get what is left of it, not of the page's own budget (prod 2026-12-16: the second page of A7's list was given up at the two seconds, and the opened card stayed cut). At most 9 s: the whole page stays under the landing's 12 s proxy timeout, with the reads written after the list." },
  motorwayConditionsFirstLimit: { env: "WEB_MOTORWAY_CONDITIONS_FIRST_LIMIT", def: 20, kind: "int", min: 10, max: 100, usedIn: "blocks/motorway-pager.ts `MOTORWAY_CONDITIONS_FIRST_LIMIT`", doc: "Situations the road page and an exit page ask in their one conditions read (the API's `limit`; 20, web 0.12.8's read and the API's default): web 0.12.9/0.12.10 read the whole list on every page and took the motorway pages' p90 from about 1.5 to 3 s; the rest stands behind each card's fold, the card's `?<card>=N` page, which reads the whole list." },
  stationBoardRows: { env: "WEB_STATION_BOARD_ROWS", def: 40, kind: "int", min: 4, max: 40, usedIn: "blocks/station-page.ts `STATION_BOARD_ROWS`", doc: "Departures (and arrivals) a station page's board asks (listStationDepartures limit): 40, the API's most (`transit.board_max_rows`) and 0.11.7's BOARD_MAX_ROWS, so the board holds the hour's window whole and the fold past its first ten holds every row its summary counts." },
  motorwayConditionsConcurrency: { env: "WEB_MOTORWAY_CONDITIONS_CONCURRENCY", def: 4, kind: "int", min: 1, max: 10, usedIn: "blocks/motorway-pager.ts `MOTORWAY_CONDITIONS_CONCURRENCY`", doc: "Later pages of a motorway's conditions a page asks at once, ahead of the cursor chain, as far as the answer's counts reach (web 0.12.10: read one after another, 429 ms each, they doubled the motorway pages' p90); each is taken only when the chain names its cursor, all within the request's deadline; 1 reads them one after another." },
  stationParkingRows: { env: "WEB_STATION_PARKING_ROWS", def: 100, kind: "int", min: 10, max: 100, usedIn: "blocks/station-page.ts `STATION_PARKING_LIMIT`", doc: "Parking sites a station page asks of `/v1/parking-options` within its 500 m ring (its `limit`): 100, the API's most, so the parking half lists every one, the first three open and the rest in a fold (review of #200; was a read of 5 and a list of 3)." },
  stationBoardSteps: { env: "WEB_STATION_BOARD_STEPS", def: 10, kind: "int", min: 1, max: 100, usedIn: "blocks/station-board-more.ts `STATION_BOARD_STEPS`", doc: "Folds a station board's window past its first read opens, one on-demand read of `WEB_STATION_BOARD_ROWS` each (`/fragment/more?card=board`, 2026-12-15): 10, so a window of up to 440 rows lists every one; past it the rest is counted." },
  motorwaySpeedRows: { env: "WEB_MOTORWAY_SPEED_ROWS", def: 200, kind: "int", min: 20, max: 200, usedIn: "blocks/motorway-page.ts `MOTORWAY_SPEED_ROWS`", doc: "Locations of each block (official, OpenStreetMap) a motorway page asks of `/v1/motorways/{road}/speed-cameras` (its `limit`): 200, the API's most, so the card lists every one; a corridor holding more says how many are not listed (review of #200, no \"+N\")." },
  departuresStepsPerRequest: { env: "WEB_DEPARTURES_STEPS_PER_REQUEST", def: 6, kind: "int", min: 1, max: 24, usedIn: "lib/card-more.ts `DEPARTURES_STEPS_PER_REQUEST`", doc: "Steps a place page opens server-side in ONE request for a no-script `?stop=<id>&departures=N` (each one API read, inside the request's deadline): 6, the digest's; a step past it is opened by its own request (security review of #200: one request never amplifies into `WEB_DEPARTURES_STEPS_MAX` reads)." },
  departuresStepsMax: { env: "WEB_DEPARTURES_STEPS_MAX", def: 24, kind: "int", min: 3, max: 99, usedIn: "lib/card-more.ts `DEPARTURES_STEPS_MAX`", doc: "Steps a stop's departures fold opens, one on-demand read each (`/fragment/more?card=departures`): 24 (6 before, 2026-12-15), about a day of a busy stop at 8 a step; past it the line names the time shown up to." },
  foldCardRows: { env: "WEB_FOLD_CARD_ROWS", def: 5, kind: "int", min: 1, max: 50, usedIn: "blocks/common.ts `FOLD_CARD_ROWS`", doc: "The most list rows a long data card (a place's roads, warnings, speed limits and neighbours; a station's around and connections — not its nearby stops, the desk's sticky map column beside the station, whose height never sets the page's and whose map marks pair with its rows) shows open on a desktop (owner 2026-12-11, \"Fold everything needed\"): a card listing more folds whole, its lead the summary, its rows and credit lines in one closed `<details>` (FS1–FS4 of data-steward ruling FS-2026-11-06); a card crediting Tankerkönig never folds (FS5); on a phone it stands open. Splitting the rows instead (the first N open, the rest folded) was measured and left out: at any N from 2 the rich world's place page still stood 9.2 screens high at 1280 px (a road row is ~250 px tall), while the whole fold brings every page under 8. 5: the most that still folds the rich world's roads (8 rows), warnings forecast (6) and speed limits (20); a place's 3 neighbours stay open." },
  stationAlertsShown: { env: "WEB_STATION_ALERTS_SHOWN", def: 12, kind: "int", min: 1, max: 12, usedIn: "blocks/place-alerts.ts `STATION_ALERTS_SHOWN`", doc: "The most service alerts the stops card lists under \"Alle Meldungen (N)\": every alert the answer carries up to this (the API reads at most 12); N counts the API's alertsTotal, and only the part of it past the alerts listed is named as \"Weitere Meldungen: n\"." },
  sharingShown: { env: "WEB_SHARING_SHOWN", def: 3, kind: "int", min: 1, max: 20, usedIn: "blocks/place-sharing.ts `SHARING_SHOWN`", doc: "The most bike-share stations with a bike the stops card's sharing block lists, nearest first (0.11.7's `SHARING_CARD_ROWS`)." },
  alertHeadlineShort: { env: "WEB_ALERT_HEADLINE_SHORT", def: 90, kind: "int", min: 20, max: 500, usedIn: "blocks/place-alerts.ts `ALERT_SHORT`", doc: "The characters of a German alert headline the stops card's first-alert note shows before it is cut at a word with \" …\" (0.11.7's `ALERT_SHORT`: one line on a phone)." },
  alertHeadlineFull: { env: "WEB_ALERT_HEADLINE_FULL", def: 280, kind: "int", min: 28, max: 2000, usedIn: "blocks/place-alerts.ts `ALERT_FULL`", doc: "The characters of a German alert headline the stops card's \"Alle Meldungen\" list shows before it is cut at a word (0.11.7's `ALERT_FULL`: three lines on a phone)." },
  foldCreditLines: { env: "WEB_FOLD_CREDIT_LINES", def: 10, kind: "int", min: 1, max: 100, usedIn: "blocks/common.ts `FOLD_CREDIT_LINES`", doc: "The most credit lines a card shows open (owner 2026-12-11, \"Fold everything needed\"): a card whose credit block holds more folds whole, its data and its credit lines in one closed `<details>` (FS1–FS4 of data-steward ruling FS-2026-11-06), its summary the card's lead and every publisher's name (FS3); a card crediting Tankerkönig never folds (FS5). 10: on the prod-sized data only the home's motorway block (14 lines, 13 publishers) is over it; the longest card after it holds 9 (the road page's parking card)." },
  motorwayCardPageSize: { env: "WEB_MOTORWAY_CARD_PAGE_SIZE", def: 12, kind: "int", min: 4, max: 60, usedIn: "blocks/motorway-card-pager.ts `MOTORWAY_CARD_PAGE_SIZE`", doc: "Rows a motorway card shows before its pager fold (#1061, the digest's ui.card_page_size), and the rows each step of the fold loads." },
  motorwayIndexSearchMax: { env: "WEB_MOTORWAY_INDEX_SEARCH_MAX", def: 40, kind: "int", min: 12, max: 80, usedIn: "blocks/motorway-index.ts `INDEX_SEARCH_MAX`", doc: "The longest query the motorway index's form takes and reads (the main app's INDEX_SEARCH_MAX)." },
  motorwayFuelMax: { env: "WEB_MOTORWAY_FUEL_MAX", def: 10, kind: "int", min: 1, max: 25, usedIn: "blocks/motorway-fuel.ts `MOTORWAY_FUEL_MAX`", doc: "Stations a motorway's fuel layer shows, in the API's order (the main app's MOTORWAY_FUEL_MAX, the n of its disclosure); at most the data ruling's 25." },
  fuelStationsRead: { env: "WEB_FUEL_STATIONS_READ", def: 25, kind: "int", min: 3, max: 25, usedIn: "blocks/place-fuel.ts `FUEL_STATIONS_READ`", doc: "Stations the fuel card reads, nearest first; at most 25, the data ruling's bound, at least the 3 it shows." },
  fuelStaleAfterS: { env: "WEB_FUEL_STALE_AFTER_S", def: 3600, kind: "int", min: 360, max: 36_000, usedIn: "blocks/fuel-board.ts `FUEL_STALE_AFTER_S`", doc: "A fuel price older than this is no longer fresh: the fuel board dates its row as older and its pill as stale (the digest's fuel stale-after)." },
  starMaxPages: { env: "WEB_STAR_MAX_PAGES", def: 12, kind: "int", min: 2, max: 120, usedIn: "lib/star.ts `STAR_MAX_PAGES`", doc: "Starred pages a browser keeps, the oldest dropped (rendered into the script)." },
  intlFormatsMax: { env: "WEB_INTL_FORMATS_MAX", def: 512, kind: "int", min: 52, max: 5120, usedIn: "lib/intl-formats.ts `INTL_FORMATS_MAX`", doc: "Intl formatters kept at once." },
  fuelFillPollsSeen: { env: "WEB_FUEL_FILL_POLLS_SEEN", def: 1000, kind: "int", min: 100, max: 10_000, usedIn: "lib/fuel-refresh.ts `FUEL_FILL_POLLS_SEEN`", doc: "The highest poll count a fill's counter carries." },
  answerFreshMs: { env: "WEB_ANSWER_FRESH_MS", def: 1_200_000, kind: "int", min: 120_000, max: 12_000_000, usedIn: "lib/ask.ts `ANSWER_FRESH_MS`", doc: "An AI answer younger than this is shown as fresh." },
  examplesIntervalMs: { env: "WEB_EXAMPLES_INTERVAL_MS", def: 900_000, kind: "int", min: 90_000, max: 9_000_000, usedIn: "lib/site-examples.ts `EXAMPLES_INTERVAL_MS`", doc: "The site asks viafrei-mcp its example questions this often, one session per pass, one question after another." },
  examplesFirstDelayMs: { env: "WEB_EXAMPLES_FIRST_DELAY_MS", def: 30_000, kind: "int", min: 3000, max: 300_000, usedIn: "lib/site-examples.ts `EXAMPLES_FIRST_DELAY_MS`", doc: "The first pass starts this long after the first page that shows an example, so a start does not ask at once." },
  examplesCallTimeoutMs: { env: "WEB_EXAMPLES_CALL_TIMEOUT_MS", def: 20_000, kind: "int", min: 2000, max: 200_000, usedIn: "lib/site-examples.ts `EXAMPLES_CALL_TIMEOUT_MS`", doc: "Each request of a pass (the handshake, each tools/call, the session's end) may take this long." },
  examplesMaxAgeMs: { env: "WEB_EXAMPLES_MAX_AGE_MS", def: 2_100_000, kind: "int", min: 210_000, max: 21_000_000, usedIn: "lib/site-examples.ts `EXAMPLES_MAX_AGE_MS`", doc: "An example answer older than this is no longer served (two passes missed, and five minutes): the card shows its error state, never an old answer as live." },
  exampleMaxAgeMs: { env: "WEB_EXAMPLE_MAX_AGE_MS", def: 86_400_000, kind: "int", min: 8_640_000, max: 864_000_000, usedIn: "lib/ask.ts `EXAMPLE_MAX_AGE_MS`", doc: "An example card older than this is not shown." },
  degradedRefreshS: { env: "WEB_DEGRADED_REFRESH_S", def: 5, kind: "int", min: 1, max: 50, usedIn: "lib/degraded.ts `DEGRADED_REFRESH_S`", doc: "A degraded page's first refresh; doubled per step up to WEB_DEGRADED_REFRESH_MAX_S." },
  degradedRefreshMaxS: { env: "WEB_DEGRADED_REFRESH_MAX_S", def: 60, kind: "int", min: 6, max: 600, usedIn: "lib/degraded.ts `DEGRADED_REFRESH_MAX_S`", doc: "A degraded page's longest refresh." },
  homeRefreshS: { env: "WEB_HOME_REFRESH_S", def: 1200, kind: "int", min: 120, max: 12_000, usedIn: "site/pages.ts `HOME_REFRESH_S`", doc: "The home reloads after this long (owner 2026-10-03: 20 min)." },
  nationalCadenceS: { env: "WEB_NATIONAL_CADENCE_S", def: 60, kind: "int", min: 6, max: 600, usedIn: "home/national.ts `CADENCE_S`", doc: "The national figures' stated refresh cadence." },
  tileShowByMs: { env: "WEB_TILE_SHOW_BY_MS", def: 1500, kind: "int", min: 150, max: 15_000, usedIn: "lib/fill.ts `TILE_SHOW_BY_MS`", doc: "A tile says its error once the visitor has looked at loading this long (rendered into the script)." },
  liveMapRefreshMs: { env: "WEB_LIVE_MAP_REFRESH_MS", def: 120_000, kind: "int", min: 12_000, max: 1_200_000, usedIn: "lib/live-map.ts `LIVE_MAP_REFRESH_MS`", doc: "The live map reloads its layer this often while visible (rendered into the script)." },
  seoCrawlDelayS: { env: "WEB_SEO_CRAWL_DELAY_S", def: 10, kind: "int", min: 1, max: 100, usedIn: "site/discovery.ts `SEO_CRAWL_DELAY_S`", doc: "robots.txt Crawl-delay for the SEO tools and paced crawlers." },
  logMessageMaxChars: { env: "WEB_LOG_MESSAGE_MAX_CHARS", def: 300, kind: "int", min: 30, max: 3000, usedIn: "lib/log-mask.ts `MESSAGE_MAX_CHARS`", doc: "A logged message is cut to this many characters." },
  logStackMaxBytes: { env: "WEB_LOG_STACK_MAX_BYTES", def: 2048, kind: "int", min: 205, max: 20_480, usedIn: "lib/log-mask.ts `STACK_MAX_BYTES`", doc: "A logged stack is cut to this many bytes." },
  logKeyMaxChars: { env: "WEB_LOG_KEY_MAX_CHARS", def: 64, kind: "int", min: 7, max: 640, usedIn: "lib/log-mask.ts `KEY_MAX_CHARS`", doc: "A logged key is cut to this many characters." },
  autoReloadIdleMs: { env: "WEB_AUTO_RELOAD_IDLE_MS", def: 60_000, kind: "int", min: 6000, max: 600_000, usedIn: "lib/auto-reload.ts `AUTO_RELOAD_IDLE_MS`", doc: "The auto-reload waits for this long without input (rendered into the script's config)." },
  autoReloadRetryMs: { env: "WEB_AUTO_RELOAD_RETRY_MS", def: 15_000, kind: "int", min: 1500, max: 150_000, usedIn: "lib/auto-reload.ts `AUTO_RELOAD_RETRY_MS`", doc: "The auto-reload tries again after this while the visitor is busy (rendered into the script's config)." },
  searchDebounceMs: { env: "WEB_SEARCH_DEBOUNCE_MS", def: 250, kind: "int", min: 25, max: 2500, usedIn: "lib/motorway-search.ts `SEARCH_DEBOUNCE_MS`", doc: "The motorway search waits this long after a keystroke (rendered into the script)." },
  swMaxPages: { env: "WEB_SW_MAX_PAGES", def: 20, kind: "int", min: 2, max: 200, usedIn: "lib/pwa.ts `SW_MAX_PAGES`", doc: "Pages the service worker keeps for offline, the oldest dropped (rendered into the worker)." },
  islandHoldMs: { env: "WEB_ISLAND_HOLD_MS", def: 8000, kind: "int", min: 800, max: 80_000, usedIn: "location/island.ts `ISLAND_HOLD_MS`", doc: "The place island shows the held place after this long at the latest (rendered into its config)." },
  islandSettleMs: { env: "WEB_ISLAND_SETTLE_MS", def: 10_000, kind: "int", min: 1000, max: 100_000, usedIn: "location/island.ts `ISLAND_SETTLE_MS`", doc: "The place island settles after this long if the permission query never does (rendered into its config)." },
  islandSpotMs: { env: "WEB_ISLAND_SPOT_MS", def: 2000, kind: "int", min: 200, max: 20_000, usedIn: "location/island.ts `SPOT_MS` (its config)", doc: "How long the island's exact-position lookup may take in the browser (rendered into its config)." },
} as const satisfies Readonly<Record<string, SettingSpec>>;

export type SettingKey = keyof typeof SETTING_SPECS;
export type Settings = { readonly [K in SettingKey]: number };
type Env = Readonly<Record<string, string | undefined>>;

function valueOf(spec: SettingSpec, raw: string | undefined): number {
  const v = (raw ?? "").trim();
  if (v === "") return spec.def;
  const ok = spec.kind === "int" ? /^\d+$/u.test(v) : /^(?:0|1|0?\.\d+|1\.0+)$/u.test(v);
  const n = Number(v);
  if (!ok || n < spec.min || n > spec.max) {
    const range = `${spec.kind === "int" ? "an integer" : "a decimal"} between ${String(spec.min)} and ${String(spec.max)}`;
    throw new Error(`${spec.env} must be ${range}, got '${v}'`);
  }
  return n;
}

/** The API read deadlines: each must leave the limiter more than `limiterMinStartMs`, or no read under it starts. */
export const READ_DEADLINES: readonly SettingKey[] = [
  "apiMaxTimeoutMs", "searchHeldTimeoutMs", "sitemapApiTimeoutMs", "sitemapPlacesIndexTimeoutMs",
  "searchPageTimeoutMs", "placePageBudgetMs", "pageBudgetMs", "crawlerPageBudgetMs", "readTimeoutCeilingMs",
  "searchSuggestDeadlineMs", "searchResultsDeadlineMs", "liveMapReadMs", "headerSuggestTimeoutMs", "essentialMinAttemptMs",
  "placeAsksSsrMs", "placeAsksFillMs", "tileTimeoutMs", "placeTimeoutMs", "cardRetryTimeoutMs",
];
/** Pairs of a fresh time and the stale limit it may not pass. */
const RULE_PAIRS: readonly (readonly [SettingKey, SettingKey])[] = [
  ["apiDefaultFreshMs", "apiDefaultMaxStaleMs"], ["drivingRulesFreshMs", "drivingRulesMaxStaleMs"], ["locationFreshMs", "locationMaxStaleMs"], ["stationsNearFreshMs", "stationsNearMaxStaleMs"],
  ["speedCamerasFreshMs", "speedCamerasMaxStaleMs"], ["parkingFreshMs", "parkingMaxStaleMs"], ["chargingFreshMs", "chargingMaxStaleMs"], ["conditionsFreshMs", "conditionsMaxStaleMs"], ["placeCardsFreshMs", "placeCardsMaxStaleMs"], ["placeCardsBareFreshMs", "placeCardsMaxStaleMs"], ["siteListsFreshMs", "siteListsMaxStaleMs"], ["searchHeldFreshMs", "searchHeldMaxStaleMs"], ["catalogueFreshMs", "catalogueMaxStaleMs"],
];
export const HEAP_SHARE_KEYS = ["heapShareApi", "heapShareSearch", "heapShareSitemap"] as const;

/** The settings that must fit together; each failure names the variables. */
function crossChecks(s: Settings): void {
  const name = (k: SettingKey): string => SETTING_SPECS[k].env;
  if (s.homeKeepAheadMs >= s.apiDefaultFreshMs) throw new Error(`${name("homeKeepAheadMs")} (${String(s.homeKeepAheadMs)}) must be below ${name("apiDefaultFreshMs")} (${String(s.apiDefaultFreshMs)}): the home's reads would be asked at every look`);
  for (const k of READ_DEADLINES) {
    if (s[k] <= s.limiterMinStartMs) throw new Error(`${name(k)} (${String(s[k])}) must be above ${name("limiterMinStartMs")} (${String(s.limiterMinStartMs)}): the limiter starts no read with that little left`);
  }
  if (s.limiterLateStartMs >= s.limiterMinStartMs) throw new Error(`${name("limiterLateStartMs")} (${String(s.limiterLateStartMs)}) must be below ${name("limiterMinStartMs")} (${String(s.limiterMinStartMs)}): a read granted on time would be refused`);
  const shares = HEAP_SHARE_KEYS.reduce((a, k) => a + s[k], 0);
  if (shares > 1 + 1e-9) throw new Error(`the heap shares (${HEAP_SHARE_KEYS.map(name).join(", ")}) must sum to at most 1, got ${String(shares)}`);
  if (shares > 1 - s.heapHeadroomFraction + 1e-9) throw new Error(`the heap shares (sum ${String(shares)}) must leave ${name("heapHeadroomFraction")} (${String(s.heapHeadroomFraction)}) of the old space`);
  if (shares > s.liveMaxFraction + 1e-9) throw new Error(`${name("liveMaxFraction")} (${String(s.liveMaxFraction)}) must hold the heap shares (sum ${String(shares)})`);
  const inFlight = s.apiMaxInFlight;
  if (inFlight > 1 && s.backgroundMaxInFlight >= inFlight) throw new Error(`${name("backgroundMaxInFlight")} (${String(s.backgroundMaxInFlight)}) must be below ${name("apiMaxInFlight")} (${String(inFlight)}): the pages keep a permit`);
  if (s.placeCardsBundlePermits > inFlight) throw new Error(`${name("placeCardsBundlePermits")} (${String(s.placeCardsBundlePermits)}) must be at most ${name("apiMaxInFlight")} (${String(inFlight)}): a bundled read would never start`);
  if (inFlight === 1 && s.backgroundMaxInFlight !== 1) throw new Error(`${name("backgroundMaxInFlight")} must be 1 when ${name("apiMaxInFlight")} is 1`);
  for (const k of ["tileTimeoutMs", "placeTimeoutMs"] as const) {
    if (s[k] > s.readTimeoutCeilingMs) throw new Error(`${name(k)} (${String(s[k])}) must be at most ${name("readTimeoutCeilingMs")} (${String(s.readTimeoutCeilingMs)})`);
  }
  if (s.keepAliveTimeoutMs <= s.upstreamIdleMs) throw new Error(`${name("keepAliveTimeoutMs")} (${String(s.keepAliveTimeoutMs)}) must be above ${name("upstreamIdleMs")} (${String(s.upstreamIdleMs)}): the proxy would reuse a closing socket`);
  if (s.headersTimeoutMs <= s.keepAliveTimeoutMs) throw new Error(`${name("headersTimeoutMs")} (${String(s.headersTimeoutMs)}) must be above ${name("keepAliveTimeoutMs")} (${String(s.keepAliveTimeoutMs)})`);
  if (s.degradedRefreshS > s.degradedRefreshMaxS) throw new Error(`${name("degradedRefreshS")} must be at most ${name("degradedRefreshMaxS")}`);
  for (const [fresh, stale] of RULE_PAIRS) {
    if (s[fresh] > s[stale]) throw new Error(`${name(fresh)} (${String(s[fresh])}) must be at most ${name(stale)} (${String(s[stale])})`);
  }
  if (s.pageHeldEntryMaxBytes > s.pageHeldMaxBytes) throw new Error(`${name("pageHeldEntryMaxBytes")} must be at most ${name("pageHeldMaxBytes")}`);
  if (s.sitemapHeldEntryMaxBytes > s.sitemapHeldMaxBytes) throw new Error(`${name("sitemapHeldEntryMaxBytes")} must be at most ${name("sitemapHeldMaxBytes")}`);
  if (s.placePageCardsMs + s.placeIndexReserveMs > s.placePageBudgetMs) throw new Error(`${name("placePageCardsMs")} and ${name("placeIndexReserveMs")} must fit in ${name("placePageBudgetMs")}`);
  if (s.examplesMaxAgeMs <= s.examplesIntervalMs) throw new Error(`${name("examplesMaxAgeMs")} (${String(s.examplesMaxAgeMs)}) must be above ${name("examplesIntervalMs")} (${String(s.examplesIntervalMs)}): every answer would expire before the next pass`);
  if (s.fuelFillMinMs > s.fuelFillMaxMs || s.fuelFillHeadMaxMs > s.fuelFillMaxMs) throw new Error(`${name("fuelFillMinMs")} and ${name("fuelFillHeadMaxMs")} must be at most ${name("fuelFillMaxMs")}`);
}

/** Every setting from `env`, each validated, then checked together; throws naming the variable at fault. */
export function readSettings(env: Env): Settings {
  const s = Object.fromEntries((Object.keys(SETTING_SPECS) as SettingKey[]).map((k) => [k, valueOf(SETTING_SPECS[k], env[SETTING_SPECS[k].env])])) as Settings;
  crossChecks(s);
  return s;
}

/** One setting from `env`, validated on its own (its range; the cross-checks are `readSettings`'). */
export function readSetting(key: SettingKey, env: Env): number {
  return valueOf(SETTING_SPECS[key], env[SETTING_SPECS[key].env]);
}

/** viafrei-mcp's public endpoint, which the site's example answers are asked of (`lib/site-examples.ts`). */
export const DEFAULT_MCP_URL = "https://mcp.viafrei.de/mcp";

/** `WEB_MCP_URL`, validated: an http(s) URL without credentials, query or fragment; unset, the public endpoint. */
export function readMcpUrl(env: Env): string {
  const v = (env["WEB_MCP_URL"] ?? "").trim();
  if (v === "") return DEFAULT_MCP_URL;
  let u: URL | null = null;
  try {
    u = new URL(v);
  } catch {
    u = null;
  }
  if (u === null || (u.protocol !== "https:" && u.protocol !== "http:") || u.username !== "" || u.password !== "" || u.search !== "" || u.hash !== "") throw new Error(`WEB_MCP_URL must be an http(s) URL without credentials, query or fragment, got '${v}'`);
  return v;
}

/** The defaults, every setting unset. */
export const SETTING_DEFAULTS: Settings = Object.fromEntries((Object.keys(SETTING_SPECS) as SettingKey[]).map((k) => [k, SETTING_SPECS[k].def])) as Settings;

/** This process's settings, read once from its environment (none in a browser: the defaults). */
export const SETTINGS: Settings = readSettings((globalThis as { process?: { env?: Env } }).process?.env ?? {});

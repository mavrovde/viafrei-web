/**
 * The site's operational settings: every limit, cap, timeout, queue bound and threshold the server works under, each
 * read from its environment variable, today's value its default, validated once at boot (`readEnv` calls
 * `readSettings` on the process's environment, and so does this module when it is first imported). The modules keep
 * their own names for the values (`LIMITER_MIN_START_MS`, `SEARCH_HELD_TIMEOUT_MS`, ...), each `SETTINGS.<key>`.
 *
 * A value is an integer (milliseconds, seconds, bytes or a count, as its variable's name says) or, for a `frac`, a
 * decimal between 0 and 1. A value out of its range, or settings that do not fit together (`crossChecks`), stop the
 * start with the variable named. The README's "Settings" table lists them all (a test keeps it equal to this one).
 *
 * This module imports nothing of the site's, so any module may read it.
 */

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
  limiterMinStartMs: { env: "WEB_LIMITER_MIN_START_MS", def: 200, kind: "int", min: 1, max: 60_000, usedIn: "api/cache.ts `LIMITER_MIN_START_MS`", doc: "A read with this or less left of its deadline is not started (the site key's measured storage time: p50 89 ms, p90 184 ms)." },
  backgroundMaxInFlight: { env: "WEB_BACKGROUND_MAX_IN_FLIGHT", def: 1, kind: "int", min: 1, max: 1000, usedIn: "api/cache.ts `BACKGROUND_MAX_IN_FLIGHT`", doc: "Permits the held lists (sitemaps', search's) may hold at once; below VIAFREI_API_MAX_IN_FLIGHT." },
  essentialRetries: { env: "WEB_ESSENTIAL_RETRIES", def: 2, kind: "int", min: 0, max: 10, usedIn: "api/cache.ts `ESSENTIAL_RETRIES`", doc: "How often an essential read refused with a 429 is asked again, and the pause before attempt n (n times this)." },
  essentialRetryPauseMs: { env: "WEB_ESSENTIAL_RETRY_PAUSE_MS", def: 250, kind: "int", min: 0, max: 60_000, usedIn: "api/cache.ts `ESSENTIAL_RETRY_PAUSE_MS`", doc: "Pause before essential attempt n is n times this, or the refusal's Retry-After when longer." },
  essentialMinAttemptMs: { env: "WEB_ESSENTIAL_MIN_ATTEMPT_MS", def: 250, kind: "int", min: 1, max: 60_000, usedIn: "api/cache.ts `ESSENTIAL_MIN_ATTEMPT_MS`", doc: "The least time an essential read's next attempt is given: with less left of the caller's deadline, none is made." },
  apiCacheCeilingBytes: { env: "WEB_API_CACHE_CEILING_BYTES", def: 67_108_864, kind: "int", min: 1, max: 4_294_967_296, usedIn: "api/cache.ts `DEFAULT_BUDGET_BYTES`", doc: "The most held heap a cache may have, whatever the heap limit: the fixed budget before viafrei-web#116." },
  evictionLogIntervalMs: { env: "WEB_EVICTION_LOG_INTERVAL_MS", def: 60_000, kind: "int", min: 1, max: 86_400_000, usedIn: "api/cache.ts `EVICTION_LOG_INTERVAL_MS`", doc: "At most one eviction line a minute per cache; each counts the evictions since the last." },
  apiDefaultFreshMs: { env: "WEB_API_DEFAULT_FRESH_MS", def: 30_000, kind: "int", min: 0, max: 604_800_000, usedIn: "api/cache.ts `DEFAULT_RULE`", doc: "An API answer is served without asking for this long (the default rule)." },
  apiDefaultMaxStaleMs: { env: "WEB_API_DEFAULT_MAX_STALE_MS", def: 600_000, kind: "int", min: 0, max: 604_800_000, usedIn: "api/cache.ts `DEFAULT_RULE`", doc: "The last good copy is served this long when the API fails (the default rule)." },
  drivingRulesFreshMs: { env: "WEB_DRIVING_RULES_FRESH_MS", def: 21_600_000, kind: "int", min: 0, max: 604_800_000, usedIn: "api/cache.ts `SITE_CACHE_RULES`", doc: "/v1/driving-rules: served without asking for this long." },
  drivingRulesMaxStaleMs: { env: "WEB_DRIVING_RULES_MAX_STALE_MS", def: 86_400_000, kind: "int", min: 0, max: 604_800_000, usedIn: "api/cache.ts `SITE_CACHE_RULES`", doc: "/v1/driving-rules: last good copy kept this long." },
  speedCamerasFreshMs: { env: "WEB_SPEED_CAMERAS_FRESH_MS", def: 3_600_000, kind: "int", min: 0, max: 604_800_000, usedIn: "api/cache.ts `SITE_CACHE_RULES`", doc: "/v1/speed-cameras: served without asking for this long." },
  speedCamerasMaxStaleMs: { env: "WEB_SPEED_CAMERAS_MAX_STALE_MS", def: 21_600_000, kind: "int", min: 0, max: 604_800_000, usedIn: "api/cache.ts `SITE_CACHE_RULES`", doc: "/v1/speed-cameras: last good copy kept this long." },
  readTimeoutCeilingMs: { env: "WEB_READ_TIMEOUT_CEILING_MS", def: 2_000, kind: "int", min: 1, max: 60_000, usedIn: "lib/env.ts `MAX_TILE_TIMEOUT_MS`, `MAX_PLACE_TIMEOUT_MS`", doc: "The most WEB_TILE_TIMEOUT_MS and WEB_PLACE_TIMEOUT_MS may say (#1166: the edge proxy outlasts it by far); their default when unset, if lower than 2 s." },
  apiMaxTimeoutMs: { env: "WEB_API_MAX_TIMEOUT_MS", def: 2000, kind: "int", min: 1, max: 60_000, usedIn: "api/client.ts `API_MAX_TIMEOUT_MS`", doc: "The site's two-second ceiling (#1166), the API's own hard deadline as well." },
  heapShareApi: { env: "WEB_HEAP_SHARE_API", def: 0.16, kind: "frac", min: 0, max: 1, usedIn: "lib/heap-budget.ts `HEAP_SHARES.api`", doc: "The site API cache's share of the old space." },
  heapShareSearch: { env: "WEB_HEAP_SHARE_SEARCH", def: 0.06, kind: "frac", min: 0, max: 1, usedIn: "lib/heap-budget.ts `HEAP_SHARES.search`", doc: "The search's held lists' share of the old space." },
  heapShareSitemap: { env: "WEB_HEAP_SHARE_SITEMAP", def: 0.06, kind: "frac", min: 0, max: 1, usedIn: "lib/heap-budget.ts `HEAP_SHARES.sitemap`", doc: "The sitemaps' held lists' share of the old space." },
  heapShareMotorway: { env: "WEB_HEAP_SHARE_MOTORWAY", def: 0.07, kind: "frac", min: 0, max: 1, usedIn: "lib/heap-budget.ts `HEAP_SHARES.motorway`", doc: "The motorway fragment cache's share of the old space." },
  heapShareStation: { env: "WEB_HEAP_SHARE_STATION", def: 0.03, kind: "frac", min: 0, max: 1, usedIn: "lib/heap-budget.ts `HEAP_SHARES.station`", doc: "The station fragment cache's share of the old space." },
  heapHeadroomFraction: { env: "WEB_HEAP_HEADROOM_FRACTION", def: 0.6, kind: "frac", min: 0, max: 1, usedIn: "lib/heap-budget.ts `HEAP_HEADROOM_FRACTION`", doc: "The least part of the old space the stores together leave to everything else." },
  liveMaxFraction: { env: "WEB_LIVE_MAX_FRACTION", def: 0.8, kind: "frac", min: 0, max: 1, usedIn: "scripts/place-heap-load.ts `LIVE_MAX_FRACTION`", doc: "The most of the old space the heap may hold after a full collection, every store full." },
  searchHeldTimeoutMs: { env: "WEB_SEARCH_HELD_TIMEOUT_MS", def: 8000, kind: "int", min: 1, max: 120_000, usedIn: "blocks/site-search.ts `SEARCH_HELD_TIMEOUT_MS`", doc: "A held list's own read deadline: the station list is ~8,500 records; the page never waits this long (`within`)." },
  searchSuggestDeadlineMs: { env: "WEB_SEARCH_SUGGEST_DEADLINE_MS", def: 250, kind: "int", min: 1, max: 60_000, usedIn: "blocks/site-search.ts `SEARCH_SUGGEST_DEADLINE_MS`", doc: "The digest's deadlines per kind: a suggestion list 250 ms, a results page 1 200 ms." },
  searchResultsDeadlineMs: { env: "WEB_SEARCH_RESULTS_DEADLINE_MS", def: 1200, kind: "int", min: 1, max: 60_000, usedIn: "blocks/site-search.ts `SEARCH_RESULTS_DEADLINE_MS`", doc: "How long the results page waits for its reads." },
  searchHeldFreshMs: { env: "WEB_SEARCH_HELD_FRESH_MS", def: 3_600_000, kind: "int", min: 0, max: 604_800_000, usedIn: "blocks/site-search.ts `SEARCH_HELD_RULE`", doc: "The search's held lists: asked at most this often." },
  searchHeldMaxStaleMs: { env: "WEB_SEARCH_HELD_MAX_STALE_MS", def: 86_400_000, kind: "int", min: 0, max: 604_800_000, usedIn: "blocks/site-search.ts `SEARCH_HELD_RULE`", doc: "The search's held lists: the last good list kept this long." },
  sitemapApiTimeoutMs: { env: "WEB_SITEMAP_API_TIMEOUT_MS", def: 8000, kind: "int", min: 1, max: 120_000, usedIn: "lib/sitemap-api.ts `SITEMAP_API_TIMEOUT_MS`", doc: "The digest's lists were read with 8 s (`INDEX_TIMEOUT_MS`); the API's are given the same." },
  catalogueFreshMs: { env: "WEB_CATALOGUE_FRESH_MS", def: 10_800_000, kind: "int", min: 0, max: 604_800_000, usedIn: "lib/sitemap-api.ts `CATALOGUE_RULE`", doc: "The sitemaps' catalogues: asked at most this often." },
  catalogueMaxStaleMs: { env: "WEB_CATALOGUE_MAX_STALE_MS", def: 86_400_000, kind: "int", min: 0, max: 604_800_000, usedIn: "lib/sitemap-api.ts `CATALOGUE_RULE`", doc: "The sitemaps' catalogues: the last good list kept this long." },
  cataloguePageLimit: { env: "WEB_CATALOGUE_PAGE_LIMIT", def: 50_000, kind: "int", min: 1, max: 50_000, usedIn: "lib/sitemap-api.ts `CATALOGUE_PAGE_LIMIT`", doc: "The most the API gives in one page, and the most pages followed (a cursor that never ends is no list)." },
  catalogueMaxPages: { env: "WEB_CATALOGUE_MAX_PAGES", def: 20, kind: "int", min: 1, max: 1000, usedIn: "lib/sitemap-api.ts `CATALOGUE_MAX_PAGES`", doc: "The most catalogue pages one list reads." },
  sitemapPlacesIndexTimeoutMs: { env: "WEB_SITEMAP_PLACES_INDEX_TIMEOUT_MS", def: 8000, kind: "int", min: 1, max: 120_000, usedIn: "pages/sitemap-places.xml.ts `INDEX_TIMEOUT_MS`", doc: "The digest's index can take longer than one tile: it lists every town." },
  pageHeldMaxBytes: { env: "WEB_PAGE_HELD_MAX_BYTES", def: 8_388_608, kind: "int", min: 1, max: 1_073_741_824, usedIn: "lib/page-held.ts `PAGE_HELD_MAX_BYTES`", doc: "Held crawler pages, gzip, in all." },
  pageHeldEntryMaxBytes: { env: "WEB_PAGE_HELD_ENTRY_MAX_BYTES", def: 1_048_576, kind: "int", min: 1, max: 1_073_741_824, usedIn: "lib/page-held.ts `PAGE_HELD_ENTRY_MAX_BYTES`", doc: "One held crawler page, gzip, at most." },
  sitemapHeldMax: { env: "WEB_SITEMAP_HELD_MAX", def: 2000, kind: "int", min: 1, max: 1_000_000, usedIn: "lib/sitemap-held.ts `SITEMAP_HELD_MAX`", doc: "Bound of the held bodies: every sitemap address of every language and part, with room to spare." },
  sitemapHeldMaxBytes: { env: "WEB_SITEMAP_HELD_MAX_BYTES", def: 4_194_304, kind: "int", min: 1, max: 1_073_741_824, usedIn: "lib/sitemap-held.ts `SITEMAP_HELD_MAX_BYTES`", doc: "Held sitemap bodies, gzip, in all." },
  sitemapHeldEntryMaxBytes: { env: "WEB_SITEMAP_HELD_ENTRY_MAX_BYTES", def: 1_048_576, kind: "int", min: 1, max: 1_073_741_824, usedIn: "lib/sitemap-held.ts `SITEMAP_HELD_ENTRY_MAX_BYTES`", doc: "One held sitemap body, gzip, at most." },
  motorwayFragmentCacheMax: { env: "WEB_MOTORWAY_FRAGMENT_CACHE_MAX", def: 1000, kind: "int", min: 1, max: 1_000_000, usedIn: "lib/motorway.ts `MOTORWAY_FRAGMENT_CACHE_MAX`", doc: "Motorway fragments kept, count." },
  motorwayKeptServeSeconds: { env: "WEB_MOTORWAY_KEPT_SERVE_SECONDS", def: 1800, kind: "int", min: 0, max: 604_800, usedIn: "lib/motorway.ts `MOTORWAY_KEPT_SERVE_SECONDS`", doc: "A kept motorway fragment is served this long when the digest fails." },
  stationFragmentCacheMax: { env: "WEB_STATION_FRAGMENT_CACHE_MAX", def: 1000, kind: "int", min: 1, max: 1_000_000, usedIn: "lib/station.ts `STATION_FRAGMENT_CACHE_MAX`", doc: "At most this many fragments are kept, and this many bytes of them (the shell runs in 128 MB; a station page is ~10\u201325 KB). The bytes: at most 8 MiB, a share of the old space (viafrei-web#116, `lib/heap-budget.ts`; 2.88 MiB on the production flags)." },
  stationKeptServeSeconds: { env: "WEB_STATION_KEPT_SERVE_SECONDS", def: 86_400, kind: "int", min: 0, max: 604_800, usedIn: "lib/station.ts `STATION_KEPT_SERVE_SECONDS`", doc: "A kept station fragment is served this long when the digest fails." },
  motorwayTopKeptSeconds: { env: "WEB_MOTORWAY_TOP_KEPT_SECONDS", def: 600, kind: "int", min: 0, max: 604_800, usedIn: "lib/home-kept.ts `MOTORWAY_TOP_KEPT_SECONDS`", doc: "The motorway panel's kept age, s: the digest's `MOTORWAY_STALE_MAX_SECONDS` (the shell imports no digest module; the test holds them equal)." },
  stationTopKeptSeconds: { env: "WEB_STATION_TOP_KEPT_SECONDS", def: 600, kind: "int", min: 0, max: 604_800, usedIn: "lib/station-top.ts `STATION_TOP_KEPT_SECONDS`", doc: "The block's kept age, s: the digest's `STATION_TOP_STALE_S` (the shell imports no digest module; the test holds them equal)." },
  pageBudgetMs: { env: "WEB_PAGE_BUDGET_MS", def: 2000, kind: "int", min: 1, max: 60_000, usedIn: "lib/page-budget.ts `PAGE_BUDGET_MS`", doc: "A person's page budget." },
  crawlerPageBudgetMs: { env: "WEB_CRAWLER_PAGE_BUDGET_MS", def: 8000, kind: "int", min: 1, max: 120_000, usedIn: "lib/page-budget.ts `CRAWLER_PAGE_BUDGET_MS`", doc: "A verified crawler's page budget." },
  placePageBudgetMs: { env: "WEB_PLACE_PAGE_BUDGET_MS", def: 2000, kind: "int", min: 1, max: 60_000, usedIn: "lib/place-page.ts `PLACE_PAGE_BUDGET_MS`", doc: "A place page's budget." },
  placePageCardsMs: { env: "WEB_PLACE_PAGE_CARDS_MS", def: 1200, kind: "int", min: 1, max: 60_000, usedIn: "lib/place-page.ts `PLACE_PAGE_CARDS_MS`", doc: "How long a place page's first render waits for its cards before it renders them as loading (#1166)." },
  placeIndexReserveMs: { env: "WEB_PLACE_INDEX_RESERVE_MS", def: 400, kind: "int", min: 0, max: 60_000, usedIn: "lib/place-page.ts `PLACE_INDEX_RESERVE_MS`", doc: "The part of the budget kept for the name index when the cards are late (the digest holds it in memory: no pool)." },
  placeNameIndexTtlMs: { env: "WEB_PLACE_NAME_INDEX_TTL_MS", def: 600_000, kind: "int", min: 1, max: 604_800_000, usedIn: "lib/place-page.ts `PLACE_NAME_INDEX_TTL_MS`", doc: "The place name index is read again after this." },
  cardsMinMs: { env: "WEB_CARDS_MIN_MS", def: 250, kind: "int", min: 1, max: 60_000, usedIn: "lib/place-first.ts `CARDS_MIN_MS`", doc: "The least time the cards get, ms: a warm digest answers in well under 10." },
  panelDeadlineMs: { env: "WEB_PANEL_DEADLINE_MS", def: 500, kind: "int", min: 1, max: 60_000, usedIn: "lib/fill.ts `PANEL_DEADLINE_MS`", doc: "A page panel's read deadline." },
  stateListTimeoutMs: { env: "WEB_STATE_LIST_TIMEOUT_MS", def: 2000, kind: "int", min: 1, max: 60_000, usedIn: "lib/state-page.ts `STATE_LIST_TIMEOUT_MS`", doc: "The sitemap's read of the Land list: sixteen lines." },
  roadListTimeoutMs: { env: "WEB_ROAD_LIST_TIMEOUT_MS", def: 2000, kind: "int", min: 1, max: 60_000, usedIn: "lib/road-page.ts `ROAD_LIST_TIMEOUT_MS`", doc: "The sitemap's read of the road list: the sitemaps' own deadline (a list of a few thousand lines)." },
  stationListTimeoutMs: { env: "WEB_STATION_LIST_TIMEOUT_MS", def: 2000, kind: "int", min: 1, max: 60_000, usedIn: "lib/station.ts `STATION_LIST_TIMEOUT_MS`", doc: "The station list's deadline: the digest answers it from its warm index (the two-second ceiling, owner 2026-10-26)." },
  searchPageTimeoutMs: { env: "WEB_SEARCH_PAGE_TIMEOUT_MS", def: 1500, kind: "int", min: 1, max: 60_000, usedIn: "lib/search-page.ts `SEARCH_PAGE_TIMEOUT_MS`", doc: "The search page's read deadline." },
  headerSuggestTimeoutMs: { env: "WEB_HEADER_SUGGEST_TIMEOUT_MS", def: 300, kind: "int", min: 1, max: 60_000, usedIn: "lib/header-suggest.ts `HEADER_SUGGEST_TIMEOUT_MS`", doc: "The header suggestions' read deadline." },
  spotTimeoutMs: { env: "WEB_SPOT_TIMEOUT_MS", def: 1500, kind: "int", min: 1, max: 60_000, usedIn: "lib/spot.ts `SPOT_TIMEOUT_MS`", doc: "Under the island's 2 s, with the digest's own deadlines (connect 500 ms, statement 800 ms) inside it." },
  sidDeadlineMs: { env: "WEB_SID_DEADLINE_MS", def: 2000, kind: "int", min: 1, max: 60_000, usedIn: "lib/sid.ts `SID_DEADLINE_MS`", doc: "The visitor waits at most this long (owner 2026-10-26, the two-second ceiling)." },
  placeAsksSsrMs: { env: "WEB_PLACE_ASKS_SSR_MS", def: 400, kind: "int", min: 1, max: 60_000, usedIn: "lib/place-asks.ts `PLACE_ASKS_SSR_MS`", doc: "How long a first render waits for a place's answers, ms; the background fill waits longer." },
  placeAsksFillMs: { env: "WEB_PLACE_ASKS_FILL_MS", def: 2500, kind: "int", min: 1, max: 60_000, usedIn: "lib/place-asks.ts `PLACE_ASKS_FILL_MS`", doc: "How long the place questions' fill waits." },
  liveMapReadMs: { env: "WEB_LIVE_MAP_READ_MS", def: 600, kind: "int", min: 1, max: 60_000, usedIn: "blocks/live-map.ts `LIVE_MAP_READ_MS`", doc: "How long a Land page waits for the live map's reads before it draws the base map instead (the main app's `LIVE_MAP_READ_MS`)." },
  aroundMinMs: { env: "WEB_AROUND_MIN_MS", def: 250, kind: "int", min: 1, max: 60_000, usedIn: "lib/motorway-around.ts `AROUND_MIN_MS`", doc: "The least time worth reading a motorway's surroundings." },
  placeBusyRefillMs: { env: "WEB_PLACE_BUSY_REFILL_MS", def: 2000, kind: "int", min: 1, max: 600_000, usedIn: "lib/fragment-route.ts `PLACE_BUSY_REFILL_MS`", doc: "#1184: how long the placeholder of a refused fill waits before it asks again (the filler's own floor)." },
  fragmentMaxBodyBytes: { env: "WEB_FRAGMENT_MAX_BODY_BYTES", def: 512, kind: "int", min: 1, max: 1_048_576, usedIn: "lib/fragment-route.ts `MAX_BODY`", doc: "The largest fragment request body." },
  sidMaxBodyBytes: { env: "WEB_SID_MAX_BODY_BYTES", def: 2048, kind: "int", min: 1, max: 1_048_576, usedIn: "lib/sid.ts `MAX_BODY`", doc: "The largest SID request body." },
  fuelRefreshBgMs: { env: "WEB_FUEL_REFRESH_BG_MS", def: 1500, kind: "int", min: 1, max: 600_000, usedIn: "lib/fuel-refresh.ts `FUEL_REFRESH_BG_MS`", doc: "How long a background request (the island's POST) waits for it: just over viafrei-api's own 1 200 ms deadline for the source." },
  fuelFillMinMs: { env: "WEB_FUEL_FILL_MIN_MS", def: 2000, kind: "int", min: 1, max: 3_600_000, usedIn: "lib/fuel-refresh.ts `FUEL_FILL_MIN_MS`", doc: "The fuel fill's least wait." },
  fuelFillMaxMs: { env: "WEB_FUEL_FILL_MAX_MS", def: 300_000, kind: "int", min: 1, max: 3_600_000, usedIn: "lib/fuel-refresh.ts `FUEL_FILL_MAX_MS`", doc: "The longest wait between two re-reads of a pending card, ms." },
  fuelFillHeadMaxMs: { env: "WEB_FUEL_FILL_HEAD_MAX_MS", def: 60_000, kind: "int", min: 1, max: 3_600_000, usedIn: "lib/fuel-refresh.ts `FUEL_FILL_HEAD_MAX_MS`", doc: "The head's back-off ceiling: one key spacing, within which the head's own request is sent." },
  fuelFillRetryMs: { env: "WEB_FUEL_FILL_RETRY_MS", def: 30_000, kind: "int", min: 1, max: 3_600_000, usedIn: "lib/fuel-refresh.ts `FUEL_FILL_RETRY_MS`", doc: "Our own process unreachable or answering 5xx (a restart): the re-read waits this long." },
  fuelFillMarginMs: { env: "WEB_FUEL_FILL_MARGIN_MS", def: 1500, kind: "int", min: 0, max: 3_600_000, usedIn: "lib/fuel-refresh.ts `FUEL_FILL_MARGIN_MS`", doc: "Added to the queue's ETA: the request's own time to be sent and stored." },
  fragmentCacheFlushMs: { env: "WEB_FRAGMENT_CACHE_FLUSH_MS", def: 300_000, kind: "int", min: 1, max: 86_400_000, usedIn: "lib/fragment-cache.ts `FLUSH_MS`", doc: "The fragment cache's flush interval." },
  stationNamesTtlMs: { env: "WEB_STATION_NAMES_TTL_MS", def: 600_000, kind: "int", min: 1, max: 604_800_000, usedIn: "lib/station-names.ts `STATION_NAMES_TTL_MS`", doc: "Station names are read again after this." },
  stationNamesRetryMs: { env: "WEB_STATION_NAMES_RETRY_MS", def: 60_000, kind: "int", min: 1, max: 86_400_000, usedIn: "lib/station-names.ts `STATION_NAMES_RETRY_MS`", doc: "A failed ask is repeated after this long, not on every page." },
  slugNameRetryMs: { env: "WEB_SLUG_NAME_RETRY_MS", def: 60_000, kind: "int", min: 1, max: 86_400_000, usedIn: "lib/place.ts `SLUG_NAME_RETRY_MS`", doc: "#1279 review: how soon a slug whose key came without a name asks the digest for it again." },
  slugKeysMax: { env: "WEB_SLUG_KEYS_MAX", def: 12_000, kind: "int", min: 1, max: 1_000_000, usedIn: "lib/place.ts `SLUG_KEYS_MAX`", doc: "How many slug \u2192 key answers the shell keeps (every Gemeinde, ~11 000, fits; the bound stops a walk over invented slugs)." },
  geoipRecheckMs: { env: "WEB_GEOIP_RECHECK_MS", def: 3_600_000, kind: "int", min: 1, max: 604_800_000, usedIn: "location/geoip.ts `GEOIP_RECHECK_MS`", doc: "How often the shared reader looks whether the monthly refresh replaced the file (a rename keeps the old inode open)." },
  tryItMaxAgeMs: { env: "WEB_TRY_IT_MAX_AGE_MS", def: 86_400_000, kind: "int", min: 1, max: 2_592_000_000, usedIn: "lib/try-it.ts `TRY_IT_MAX_AGE_MS`", doc: "The page's own ceiling (#992 \"no example answer older than 24 h\"); the MCP side's is far shorter." },
  tryItMaxBytes: { env: "WEB_TRY_IT_MAX_BYTES", def: 64_000, kind: "int", min: 1, max: 16_777_216, usedIn: "lib/try-it.ts `TRY_IT_MAX_BYTES`", doc: "The largest result the page prints; a bigger one is not shown rather than cut (a cut JSON is not a response)." },
  verifiedTtlMs: { env: "WEB_CRAWLER_VERIFIED_TTL_MS", def: 86_400_000, kind: "int", min: 1, max: 2_592_000_000, usedIn: "overload/crawler-verify.ts `VERIFIED_TTL_MS`", doc: "A verified crawler's verdict is kept this long." },
  unverifiedTtlMs: { env: "WEB_CRAWLER_UNVERIFIED_TTL_MS", def: 3_600_000, kind: "int", min: 1, max: 2_592_000_000, usedIn: "overload/crawler-verify.ts `UNVERIFIED_TTL_MS`", doc: "A refused crawler claim's verdict is kept this long." },
  unknownTtlMs: { env: "WEB_CRAWLER_UNKNOWN_TTL_MS", def: 60_000, kind: "int", min: 1, max: 2_592_000_000, usedIn: "overload/crawler-verify.ts `UNKNOWN_TTL_MS`", doc: "An undecided verdict (lookup failed) is kept this long." },
  verdictMax: { env: "WEB_CRAWLER_VERDICT_MAX", def: 50_000, kind: "int", min: 1, max: 10_000_000, usedIn: "overload/crawler-verify.ts `VERDICT_MAX`", doc: "Crawler verdicts kept, count." },
  lookupTimeoutMs: { env: "WEB_CRAWLER_LOOKUP_TIMEOUT_MS", def: 500, kind: "int", min: 1, max: 60_000, usedIn: "overload/crawler-verify.ts `LOOKUP_TIMEOUT_MS`", doc: "A crawler's DNS lookup deadline." },
  rangesRefreshMs: { env: "WEB_CRAWLER_RANGES_REFRESH_MS", def: 86_400_000, kind: "int", min: 1, max: 2_592_000_000, usedIn: "overload/crawler-verify.ts `RANGES_REFRESH_MS`", doc: "A range file is fetched at most once a day; a failed fetch is tried again after an hour." },
  rangesRetryMs: { env: "WEB_CRAWLER_RANGES_RETRY_MS", def: 3_600_000, kind: "int", min: 1, max: 2_592_000_000, usedIn: "overload/crawler-verify.ts `RANGES_RETRY_MS`", doc: "A failed ranges read is asked again after this." },
  tripWindowMs: { env: "WEB_TRIP_WINDOW_MS", def: 10_000, kind: "int", min: 1, max: 86_400_000, usedIn: "overload/trip.ts `TRIP_WINDOW_MS`", doc: "How long one client's count runs." },
  tripLimit: { env: "WEB_TRIP_LIMIT", def: 4, kind: "int", min: 1, max: 1_000_000, usedIn: "overload/trip.ts `TRIP_LIMIT`", doc: "Requests one client may make in a trip window under pressure." },
  tripMaxClients: { env: "WEB_TRIP_MAX_CLIENTS", def: 20_000, kind: "int", min: 1, max: 10_000_000, usedIn: "overload/trip.ts `TRIP_MAX_CLIENTS`", doc: "The most clients counted at once; past it the oldest count is dropped." },
  tripFlushMs: { env: "WEB_TRIP_FLUSH_MS", def: 3_600_000, kind: "int", min: 1, max: 2_592_000_000, usedIn: "overload/trip.ts `TRIP_FLUSH_MS`", doc: "How often the counts are written: hourly aggregates only (#1184 P9)." },
  pressureMinIntervalMs: { env: "WEB_PRESSURE_MIN_INTERVAL_MS", def: 1000, kind: "int", min: 1, max: 86_400_000, usedIn: "overload/pressure.ts `PRESSURE_MIN_INTERVAL_MS`", doc: "The pressure reading is taken at most this often." },
  pressureTimeoutMs: { env: "WEB_PRESSURE_TIMEOUT_MS", def: 250, kind: "int", min: 1, max: 60_000, usedIn: "overload/pressure.ts `PRESSURE_TIMEOUT_MS`", doc: "The pressure reading's deadline." },
  passMaxAgeS: { env: "WEB_PASS_MAX_AGE_S", def: 43_200, kind: "int", min: 1, max: 2_592_000, usedIn: "overload/pass.ts `PASS_MAX_AGE_S`", doc: "P3: the most a pass is accepted after its signed issue time \u2014 twelve hours." },
  passMaxUses: { env: "WEB_PASS_MAX_USES", def: 600, kind: "int", min: 1, max: 1_000_000, usedIn: "overload/pass.ts `PASS_MAX_USES`", doc: "P5: how many pages one pass may carry while the overload lasts; a person reads far fewer in twelve hours." },
  challengeTtlS: { env: "WEB_CHALLENGE_TTL_S", def: 600, kind: "int", min: 1, max: 86_400, usedIn: "overload/pass.ts `CHALLENGE_TTL_S`", doc: "How long a challenge may be solved after it was issued." },
  powBits: { env: "WEB_POW_BITS", def: 12, kind: "int", min: 1, max: 32, usedIn: "overload/pass.ts `POW_BITS`", doc: "The challenge's proof-of-work difficulty, bits." },
  passMemoryMax: { env: "WEB_PASS_MEMORY_MAX", def: 50_000, kind: "int", min: 1, max: 10_000_000, usedIn: "overload/pass.ts `PASS_MEMORY_MAX`", doc: "Bounds of the two in-memory maps (P5, P9's bound)." },
  challengeRetryAfterS: { env: "WEB_CHALLENGE_RETRY_AFTER_S", def: 60, kind: "int", min: 1, max: 86_400, usedIn: "overload/challenge.ts `RETRY_AFTER_S`", doc: "The challenge page's Retry-After." },
  challengeGuardS: { env: "WEB_CHALLENGE_GUARD_S", def: 30, kind: "int", min: 0, max: 86_400, usedIn: "overload/challenge.ts `GUARD_S`", doc: "How long after the challenge's server second its reload guard still stops the page (#1205): the reload right after the answer, never a later visit. Handed to the script as `data-guard`." },
} as const satisfies Readonly<Record<string, SettingSpec>>;

export type SettingKey = keyof typeof SETTING_SPECS;
export type Settings = { readonly [K in SettingKey]: number };
type Env = Readonly<Record<string, string | undefined>>;

/** The variable that sets the API calls in flight (read by `api/cache.ts`); here only for the cross-checks. */
const API_MAX_IN_FLIGHT_VAR = "VIAFREI_API_MAX_IN_FLIGHT";
const API_MAX_IN_FLIGHT_DEFAULT = 4;

function valueOf(spec: SettingSpec, raw: string | undefined): number {
  const v = (raw ?? "").trim();
  if (v === "") return spec.def;
  const ok = spec.kind === "int" ? /^\d+$/u.test(v) : /^(?:0|1|0?\.\d+|1\.0+)$/u.test(v);
  const n = Number(v);
  if (!ok || n < spec.min || n > spec.max || (spec.kind === "frac" && n <= 0)) {
    const range = spec.kind === "int" ? `an integer between ${String(spec.min)} and ${String(spec.max)}` : "a decimal above 0 and at most 1";
    throw new Error(`${spec.env} must be ${range}, got '${v}'`);
  }
  return n;
}

/** The API read deadlines: each must leave the limiter more than `limiterMinStartMs`, or no read under it starts. */
export const READ_DEADLINES: readonly SettingKey[] = [
  "apiMaxTimeoutMs", "searchHeldTimeoutMs", "sitemapApiTimeoutMs", "sitemapPlacesIndexTimeoutMs", "stateListTimeoutMs",
  "roadListTimeoutMs", "stationListTimeoutMs", "searchPageTimeoutMs", "placePageBudgetMs", "pageBudgetMs", "crawlerPageBudgetMs", "readTimeoutCeilingMs",
];
/** Pairs of a fresh time and the stale limit it may not pass. */
const RULE_PAIRS: readonly (readonly [SettingKey, SettingKey])[] = [
  ["apiDefaultFreshMs", "apiDefaultMaxStaleMs"], ["drivingRulesFreshMs", "drivingRulesMaxStaleMs"],
  ["speedCamerasFreshMs", "speedCamerasMaxStaleMs"], ["searchHeldFreshMs", "searchHeldMaxStaleMs"], ["catalogueFreshMs", "catalogueMaxStaleMs"],
];
export const HEAP_SHARE_KEYS = ["heapShareApi", "heapShareSearch", "heapShareSitemap", "heapShareMotorway", "heapShareStation"] as const;

/** The settings that must fit together; each failure names the variables. */
function crossChecks(s: Settings, env: Env): void {
  const name = (k: SettingKey): string => SETTING_SPECS[k].env;
  for (const k of READ_DEADLINES) {
    if (s[k] <= s.limiterMinStartMs) throw new Error(`${name(k)} (${String(s[k])}) must be above ${name("limiterMinStartMs")} (${String(s.limiterMinStartMs)}): the limiter starts no read with that little left`);
  }
  const shares = HEAP_SHARE_KEYS.reduce((a, k) => a + s[k], 0);
  if (shares > 1 + 1e-9) throw new Error(`the heap shares (${HEAP_SHARE_KEYS.map(name).join(", ")}) must sum to at most 1, got ${String(shares)}`);
  if (shares > 1 - s.heapHeadroomFraction + 1e-9) throw new Error(`the heap shares (sum ${String(shares)}) must leave ${name("heapHeadroomFraction")} (${String(s.heapHeadroomFraction)}) of the old space`);
  if (shares > s.liveMaxFraction + 1e-9) throw new Error(`${name("liveMaxFraction")} (${String(s.liveMaxFraction)}) must hold the heap shares (sum ${String(shares)})`);
  const raw = (env[API_MAX_IN_FLIGHT_VAR] ?? "").trim();
  const inFlight = /^[1-9]\d*$/u.test(raw) ? Number(raw) : API_MAX_IN_FLIGHT_DEFAULT;
  if (inFlight > 1 && s.backgroundMaxInFlight >= inFlight) throw new Error(`${name("backgroundMaxInFlight")} (${String(s.backgroundMaxInFlight)}) must be below ${API_MAX_IN_FLIGHT_VAR} (${String(inFlight)}): the pages keep a permit`);
  if (inFlight === 1 && s.backgroundMaxInFlight !== 1) throw new Error(`${name("backgroundMaxInFlight")} must be 1 when ${API_MAX_IN_FLIGHT_VAR} is 1`);
  for (const [fresh, stale] of RULE_PAIRS) {
    if (s[fresh] > s[stale]) throw new Error(`${name(fresh)} (${String(s[fresh])}) must be at most ${name(stale)} (${String(s[stale])})`);
  }
  if (s.pageHeldEntryMaxBytes > s.pageHeldMaxBytes) throw new Error(`${name("pageHeldEntryMaxBytes")} must be at most ${name("pageHeldMaxBytes")}`);
  if (s.sitemapHeldEntryMaxBytes > s.sitemapHeldMaxBytes) throw new Error(`${name("sitemapHeldEntryMaxBytes")} must be at most ${name("sitemapHeldMaxBytes")}`);
  if (s.placePageCardsMs + s.placeIndexReserveMs > s.placePageBudgetMs) throw new Error(`${name("placePageCardsMs")} and ${name("placeIndexReserveMs")} must fit in ${name("placePageBudgetMs")}`);
  if (s.fuelFillMinMs > s.fuelFillMaxMs || s.fuelFillHeadMaxMs > s.fuelFillMaxMs) throw new Error(`${name("fuelFillMinMs")} and ${name("fuelFillHeadMaxMs")} must be at most ${name("fuelFillMaxMs")}`);
}

/** Every setting from `env`, each validated, then checked together; throws naming the variable at fault. */
export function readSettings(env: Env): Settings {
  const s = Object.fromEntries((Object.keys(SETTING_SPECS) as SettingKey[]).map((k) => [k, valueOf(SETTING_SPECS[k], env[SETTING_SPECS[k].env])])) as Settings;
  crossChecks(s, env);
  return s;
}

/** The defaults, every setting unset. */
export const SETTING_DEFAULTS: Settings = Object.fromEntries((Object.keys(SETTING_SPECS) as SettingKey[]).map((k) => [k, SETTING_SPECS[k].def])) as Settings;

/** This process's settings, read once from its environment (none in a browser: the defaults). */
export const SETTINGS: Settings = readSettings((globalThis as { process?: { env?: Env } }).process?.env ?? {});

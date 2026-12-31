# Settings

Every limit, cap, timeout, queue bound and threshold the site's server works under is a setting: an environment
variable, today's value its default. The server entry (`packages/web/src/server/entry.ts`) checks them before
anything listens and exits with code 1 and the message when one is refused; `readEnv` (`packages/web/src/lib/env.ts`) reads them all through
`readSettings` (`packages/web/src/lib/settings.ts`) and refuses to start, naming the variable, when a value is out of
its range or the values do not fit together:

- every API read deadline and attempt floor (`WEB_API_MAX_TIMEOUT_MS`, the list, page, search, live map, header
  suggest and place-question deadlines, `WEB_ESSENTIAL_MIN_ATTEMPT_MS`, `WEB_TILE_TIMEOUT_MS`, `WEB_PLACE_TIMEOUT_MS`,
  `WEB_READ_TIMEOUT_CEILING_MS`, `WEB_SID_DEADLINE_MS`, `WEB_PANEL_DEADLINE_MS`, `WEB_MOTORWAY_WHOLE_LIST_BUDGET_MS`,
  `WEB_CARDS_MIN_MS` and `WEB_AROUND_MIN_MS`) is above `WEB_LIMITER_MIN_START_MS`: a queued read waits at most its deadline less that, so a
  read granted in time has that long to run; `WEB_LIMITER_LATE_START_MS` is below `WEB_LIMITER_MIN_START_MS`; the tile and place deadlines are at most `WEB_READ_TIMEOUT_CEILING_MS`;
- `WEB_HEADERS_TIMEOUT_MS` is above `WEB_KEEP_ALIVE_TIMEOUT_MS`, which is above `WEB_UPSTREAM_IDLE_MS`;
- `WEB_DEGRADED_REFRESH_S` is at most `WEB_DEGRADED_REFRESH_MAX_S`;
- the six heap shares sum to at most 1, leave `WEB_HEAP_HEADROOM_FRACTION` of the old space, and fit under
  `WEB_LIVE_MAX_FRACTION`;
- `WEB_BACKGROUND_MAX_IN_FLIGHT` is below `VIAFREI_API_MAX_IN_FLIGHT` (the pages keep a permit; 1 when that is 1);
- `WEB_PLACE_CARDS_BUNDLE_PERMITS` is at most `VIAFREI_API_MAX_IN_FLIGHT` (a bundled read could never start); equal is
  valid but slow: a bundle then starts only on an idle limiter and holds back the card and background lanes behind it,
  so keep `VIAFREI_API_MAX_IN_FLIGHT` at least twice the bundle's permits (the deploy's pairing rule);
- each fresh time is at most its stale limit, each held entry at most its store, the place page's cards and name
  index fit its budget, and the fuel fill's least and head waits are at most its most;
- `WEB_MOTORWAY_WHOLE_LIST_BUDGET_MS` is at most `WEB_CRAWLER_PAGE_BUDGET_MS` (the whole list is read within a
  crawler's page);
- the motorway reaches grow with the town (`_SMALL_M` ≤ `_MID_M` ≤ `_LARGE_M`); each cell's margin
  (`WEB_SPEED_CELL_MARGIN_M`, `WEB_LORRY_CELL_MARGIN_M`) is at least its cell's half diagonal at 47° N, so a cell's
  read holds every point's ring;
- `WEB_FUEL_NEAR_RADIUS_M` is at most `WEB_FUEL_OUTER_RADIUS_M`, which is at most 10 000 while
  `WEB_FUEL_STATIONS_READ` is above 10 (the API's rule for a site key);
- `WEB_DEPARTURES_STEP_SIZE` is at most `WEB_DEPARTURES_STEP_PER_STOP`, `WEB_SEARCH_DISTRICT_SUGGEST_LIMIT` at most
  `WEB_SEARCH_DISTRICT_ASK_LIMIT`, and both browser position timeouts below `WEB_ISLAND_LOCATE_GIVE_UP_MS`.

`WEB_FUEL_REFRESH_BG_MS` is not in the deadline check: it bounds a direct request (the island's fuel refresh POST),
not a read queued at the limiter.


Milliseconds, seconds and bytes are as each name says. Each range is a plausible one, about a tenth to ten times the
default, narrower where a bound says so: the fuel card's read at most the 25 stations of the data ruling, the server's
timeouts below Node's 300 s request timeout. Where the API caps a read parameter, the setting's most is the API's
most and, where today's value already is that most (`WEB_DEPARTURES_STEP_LIMIT`, `WEB_DEPARTURES_STEP_PER_STOP`,
`WEB_SEARCH_DISTRICT_ASK_LIMIT`, `WEB_FUEL_STATIONS_READ`), the setting can only lower it. The table is `SETTING_SPECS`; `packages/web/test/settings.test.ts` keeps
it equal to this page.

The browser's timers (`WEB_AUTO_RELOAD_*`, `WEB_SEARCH_DEBOUNCE_MS`, `WEB_SW_MAX_PAGES`, `WEB_STAR_MAX_PAGES`,
`WEB_LIVE_MAP_REFRESH_MS`, `WEB_ISLAND_*`, `WEB_AROUND_DEFAULT_KM`, `WEB_AROUND_SLIDER_DEBOUNCE_MS`,
the cards' `WEB_CARD_REFRESH_*` cadences (each card's `data-refresh`), backoff and event share, `WEB_PAGER_RELOAD_MS`,
`WEB_AGES_REPAINT_MS`, and the fill's `WEB_FUEL_FILL_MIN_MS`, `_MAX_MS`,
`_RETRY_MS`) are rendered by the server into the script or its configuration; the island keeps no default of its own.

Not settings: the test scripts' gate thresholds (`packages/web/scripts/`: `budget.ts`, `latency.ts`,
`lighthouse-budget.ts`, `api-plan-gate.ts` and the like) are the oracles a change is measured against and stay fixed
in the scripts (`WEB_LIVE_MAX_FRACTION`, the heap load's bound, is the one made a setting, as it must hold the shares:
the server itself never reads it); the measurement models (`HEAP_FACTOR`, `ENTRY_OVERHEAD_BYTES`,
`DEFAULT_SEMI_SPACE_MIB`); the page's copy and layout (counts shown, the map's marks, title lengths); the values a
licence, a data ruling or the API contract fixes (`FUEL_MAX_RADIUS_M`, the 100 km of `AROUND_MAX_KM`, the API's
1 km of `AROUND_MIN_KM`, the radius chips); and the values that mirror the MCP's answer, so the site says what the
assistant would (`PLACE_ASKS_RING_M`, `WEATHER_LOOKAHEAD_H`, `ROAD_FORECAST_READ`). The live map's and the fragments'
retries are the limiter's (`lib/fragment-retry.ts`).

| Variable | Default | Range | Read in (`packages/web/src/`) | What it bounds |
|-|-|-|-|-|
| `WEB_LIMITER_MIN_START_MS` | 200 | 20–2000 | api/cache/deadlines.ts `LIMITER_MIN_START_MS` | A queued read waits for a permit at most its deadline less this, so a read granted in time still has this long to run (the site key's measured storage time: p50 89 ms, p90 184 ms). |
| `WEB_LIMITER_WIDE_BYPASS_MS` | 250 | 0–2000 | api/cache/limiter.ts `LIMITER_WIDE_BYPASS_MS` | How long a queued read that does not fit in the permits free (a bundle of several) at the head of the queue lets reads behind it that do fit start past it; after that no read behind it starts until it has, so the permits coming back are reserved for it. 0: strictly first in, first out (the rollback). |
| `WEB_LIMITER_LATE_START_MS` | 50 | 5–500 | api/cache/deadlines.ts `LIMITER_LATE_START_MS` | A read granted late (its grant delayed past the queued wait by a stalled event loop) with this or less left of its deadline is refused unstarted and counted as `limiter`; below `WEB_LIMITER_MIN_START_MS`, so a read granted a little late still runs. |
| `WEB_BACKGROUND_MAX_IN_FLIGHT` | 1 | 1–10 | api/cache/limiter.ts `BACKGROUND_MAX_IN_FLIGHT` | Permits the held lists (sitemaps', search's) may hold at once; below VIAFREI_API_MAX_IN_FLIGHT. |
| `WEB_ESSENTIAL_RETRIES` | 2 | 0–10 | api/cache/again.ts `ESSENTIAL_RETRIES` | How often an essential read refused with a 429 is asked again, and the pause before attempt n (n times this). |
| `WEB_ESSENTIAL_RETRY_PAUSE_MS` | 250 | 25–2500 | api/cache/again.ts `ESSENTIAL_RETRY_PAUSE_MS` | Pause before essential attempt n is n times this, or the refusal's Retry-After when longer. |
| `WEB_ESSENTIAL_MIN_ATTEMPT_MS` | 250 | 25–2500 | api/cache/again.ts `ESSENTIAL_MIN_ATTEMPT_MS` | The least time an essential read's next attempt is given: with less left of the caller's deadline, none is made. |
| `WEB_CRAWLER_READ_RETRIES` | 2 | 0–10 | api/cache/again.ts `CRAWLER_READ_RETRIES` | How often a verified crawler's read of its page's own (first or essential) that got no answer from the API (its call's deadline passed, or the connection failed) while no held copy can answer is asked again, each attempt inside what is left of the crawler's page budget and logged (`crawler_read_again`). 0: never (the rollback: the page is a 503 at the first missed call). |
| `WEB_API_CACHE_CEILING_BYTES` | 67108864 | 8388608–671088640 | api/cache/heap.ts `DEFAULT_BUDGET_BYTES` | The most held heap a cache may have, whatever the heap limit: the fixed budget before viafrei-web#116. |
| `WEB_API_CACHE_PIN_PERCENT` | 5 | 1–25 | api/cache/heap.ts `PIN_SHARE_PERCENT` | The share of a cache's heap budget, percent, its pinned entries (the home's national reads) may hold together; an answer past it is kept evictable. The cache's total can pass its budget by at most this cap. |
| `WEB_HOME_KEEP_AHEAD_MS` | 10000 | 1000–60000 | home/national-keeper.ts `KEEP_AHEAD_MS` | The home's national reads are asked again when their copy has this much or less of its fresh time left; the keeper looks every half of it. Below WEB_API_DEFAULT_FRESH_MS. |
| `WEB_HOME_KEEP_AT_ONCE` | 4 | 1–40 | home/national-keeper.ts `KEEP_AT_ONCE` | How many of the home's national reads the keeper asks at once at one look; the others wait their turn in the same look. Homes in all 22 languages keep up to 27 reads. |
| `WEB_EVICTION_LOG_INTERVAL_MS` | 60000 | 6000–600000 | api/cache/lines.ts `EVICTION_LOG_INTERVAL_MS` | At most one eviction line a minute per cache; each counts the evictions since the last. Also the interval of the cache's answers-by-route line (WEB_API_CACHE_ROUTES_LINE). |
| `WEB_API_DEFAULT_FRESH_MS` | 30000 | 3000–300000 | api/cache/rule.ts `DEFAULT_RULE` | An API answer is served without asking for this long (the default rule). |
| `WEB_API_DEFAULT_MAX_STALE_MS` | 600000 | 60000–6000000 | api/cache/rule.ts `DEFAULT_RULE` | The last good copy is served this long when the API fails (the default rule). |
| `WEB_DRIVING_RULES_FRESH_MS` | 21600000 | 2160000–216000000 | api/cache/site-rules.ts `SITE_CACHE_RULES` | /v1/driving-rules: served without asking for this long. |
| `WEB_DRIVING_RULES_MAX_STALE_MS` | 86400000 | 8640000–864000000 | api/cache/site-rules.ts `SITE_CACHE_RULES` | /v1/driving-rules: last good copy kept this long. |
| `WEB_LOCATION_FRESH_MS` | 21600000 | 2160000–216000000 | api/cache/site-rules.ts `SITE_CACHE_RULES` | /v1/location at a page's own point (reference data: town, Land, junction, zone): served without asking for this long; a visitor's own point is never kept. |
| `WEB_LOCATION_MAX_STALE_MS` | 86400000 | 8640000–864000000 | api/cache/site-rules.ts `SITE_CACHE_RULES` | /v1/location at a page's own point: last good copy kept this long. |
| `WEB_STATIONS_NEAR_FRESH_MS` | 3600000 | 360000–36000000 | api/cache/site-rules.ts `SITE_CACHE_RULES` | /v1/stations (the station page's stations near its point: the station register's names, points, modes and slugs, nothing live) served without asking for this long; the default rule's 30 s re-asked it on every view of a page in each language past that. |
| `WEB_STATIONS_NEAR_MAX_STALE_MS` | 21600000 | 2160000–216000000 | api/cache/site-rules.ts `SITE_CACHE_RULES` | /v1/stations: last good copy kept this long. |
| `WEB_SPEED_CAMERAS_FRESH_MS` | 3600000 | 360000–36000000 | api/cache/site-rules.ts `SITE_CACHE_RULES` | /v1/speed-cameras: served without asking for this long. |
| `WEB_SPEED_CAMERAS_MAX_STALE_MS` | 21600000 | 2160000–216000000 | api/cache/site-rules.ts `SITE_CACHE_RULES` | /v1/speed-cameras: last good copy kept this long. |
| `WEB_PARKING_FRESH_MS` | 120000 | 12000–1200000 | api/cache/site-rules.ts `SITE_CACHE_RULES` | /v1/parking-options and a motorway's parking-options (sites with their occupancy): served without asking for this long. Measured 2026-12-16: the feeds write every 2 to 5 min, a site's free count changes every 11 min at the median (every 6.7 min at the quarter). |
| `WEB_CHARGING_FRESH_MS` | 120000 | 12000–1200000 | api/cache/site-rules.ts `SITE_CACHE_RULES` | /v1/charging-options and a motorway's charging (sites with their points' status): served without asking for this long. Measured 2026-12-16: the status feeds write every 1 to 16 min, 10 % of the sites change a status within an hour. |
| `WEB_CONDITIONS_FRESH_MS` | 120000 | 12000–1200000 | api/cache/site-rules.ts `SITE_CACHE_RULES` | A motorway's conditions: served without asking for this long. Measured 2026-12-16: the Autobahn GmbH sweep runs every 5.3 min a road, a road's reports change hourly at the median (every 6 min at the busiest tenth). |
| `WEB_PLACE_CARDS_FRESH_MS` | 120000 | 12000–1200000 | api/cache/site-rules.ts `SITE_CACHE_RULES` | /v1/place-cards (the bundled card read): served without asking for at most this long, and never past the answer's own max-age. |
| `WEB_PARKING_MAX_STALE_MS` | 600000 | 60000–6000000 | api/cache/site-rules.ts `SITE_CACHE_RULES` | /v1/parking-options and a motorway's parking-options: the last good copy is served this long when the API fails. |
| `WEB_CHARGING_MAX_STALE_MS` | 600000 | 60000–6000000 | api/cache/site-rules.ts `SITE_CACHE_RULES` | /v1/charging-options and a motorway's charging: the last good copy is served this long when the API fails. |
| `WEB_CONDITIONS_MAX_STALE_MS` | 600000 | 60000–6000000 | api/cache/site-rules.ts `SITE_CACHE_RULES` | A motorway's conditions: the last good copy is served this long when the API fails. |
| `WEB_PLACE_CARDS_MAX_STALE_MS` | 600000 | 60000–6000000 | api/cache/site-rules.ts `SITE_CACHE_RULES` | /v1/place-cards: the last good bundle, and each card's last good answer, served this long when the API fails. |
| `WEB_PLACE_CARDS_BARE_FRESH_MS` | 30000 | 3000–300000 | api/cache/site-rules.ts `SITE_CACHE_RULES` | /v1/place-cards answered no-store with a card that answered (one unversioned card makes the API say no-store): kept this long, as each card's single read was before. |
| `WEB_SITE_LISTS_FRESH_MS` | 3600000 | 360000–36000000 | api/cache/site-rules.ts `SITE_CACHE_RULES` | A motorway's car parks (OpenStreetMap's sites along the road, no live field): served without asking for this long. The list of sites changes rarely; the occupancy is in the parking options. |
| `WEB_SITE_LISTS_MAX_STALE_MS` | 21600000 | 2160000–216000000 | api/cache/site-rules.ts `SITE_CACHE_RULES` | A motorway's car parks: the last good copy is served this long when the API fails. |
| `WEB_CARD_RETRY_FIRST_WAIT_MS` | 1500 | 250–10000 | lib/motorway-retry-href.ts `CARD_RETRY_WAITS_MS` (the first) | The browser's wait before its first ask of a failed motorway card, from the script's start. |
| `WEB_CARD_RETRY_TRIES` | 2 | 1–3 | lib/motorway-retry-href.ts `CARD_RETRY_WAITS_MS` (how many) | How often the browser asks a failed motorway card at most, a page view; a 4xx answer ends the asks at once. |
| `WEB_CARD_RETRY_BACKOFF_PERCENT` | 250 | 100–500 | lib/motorway-retry-href.ts `CARD_RETRY_WAITS_MS` (each after the first) | Each wait after the first is the one before times this, percent (1500 ms then 3750 ms by default). |
| `WEB_CARD_RETRY_TIMEOUT_MS` | 2000 | 200–20000 | pages/fragment/motorway-card.ts `CARD_RETRY_TIMEOUT_MS` | The fragment's read deadline (its page's reads, through the site cache and limiter), within the request's own page budget. |
| `WEB_API_OWN_LANGUAGE` | 0 | 0–1 | api/client.ts `apiLangFor` | 1: the operations of `api/client.ts` `OWN_LANGUAGE_PATHS` are asked in the page's own language, so their answers carry the provider texts translated; one copy is held per language. 0: they are asked in German for a German page and in English for every other, two copies. The operations of `MESSAGE_TEXT_PATHS` are always asked in the page's language. |
| `WEB_API_CACHE_ROUTES_LINE` | 1 | 0–1 | api/cache/lines.ts `ROUTES_LINE_ON` | 1: a named API cache writes its answers by route, held entries and bytes and the process's heap use (`api_cache_routes`) at most every WEB_EVICTION_LOG_INTERVAL_MS. 0: no such line. |
| `WEB_API_CACHE_ROUTE_QUOTA_PERCENT` | 100 | 10–100 | api/cache/heap.ts `ROUTE_QUOTA_PERCENT` | The share of a cache's heap budget, percent, the entries of one route (a path's template) may hold together: past it, that route's own least recently used entries are evicted first, so one large route (the bundled card read held 71 % of the site cache on 2026-12-16) cannot evict the others' reads. 100: no quota (the budget alone). |
| `WEB_API_CACHE_STALE_SHELF_BYTES` | 0 | 0–134217728 | api/cache/heap.ts `STALE_SHELF_BYTES` | Heap, bytes, a cache keeps beside its budget for the evicted copies of the routes whose rule says keepStale (a motorway's conditions and exits): such a copy stays within its rule's stale time, is read again with its ETag and answers when the read fails. 0: an evicted copy is gone (no stale answer). Refused at boot when, with the heap shares at full size, it leaves less than WEB_HEAP_HEADROOM_FRACTION of the old space. |
| `WEB_PAGE_TIMING_LINE` | 0 | 0–1 | middleware.ts `PAGE_TIMING_LINE` | 1: each page answered writes one `page_timing` line: its route, total ms, the ms at least one API read was pending (readWaitMs) and the rest (renderMs), and where the wait went, over the page's reads: the permit wait (queueMs, queueMaxMs), the API call up to the answer's head (callMs, callMaxMs), the body's read (bodyMs, bodyMaxMs), the permit held past the head (heldOverMs, heldOverMaxMs), its calls, joined reads and stages of dependent reads, and how often a station or charging page asked `/v1/location` for its point because its own answer did not serve (locationAsks). 0: no such line. |
| `WEB_PAGE_TIMING_MIN_MS` | 0 | 0–60000 | middleware.ts `PAGE_TIMING_MIN_MS` | With WEB_PAGE_TIMING_LINE 1, only a page whose total is at least this many ms writes its `page_timing` line. 0: every page. |
| `WEB_READ_TIMEOUT_CEILING_MS` | 2000 | 200–20000 | lib/env.ts `MAX_TILE_TIMEOUT_MS`, `MAX_PLACE_TIMEOUT_MS` | The most WEB_TILE_TIMEOUT_MS and WEB_PLACE_TIMEOUT_MS may say (the edge proxy outlasts it by far); their default when unset, if lower than 2 s. |
| `WEB_API_MAX_TIMEOUT_MS` | 2000 | 200–20000 | api/client.ts `API_MAX_TIMEOUT_MS` | The site's two-second ceiling, the API's own hard deadline as well. |
| `WEB_HEAP_SHARE_API` | 0.16 | 0.016–1 | lib/heap-budget.ts `HEAP_SHARES.api` | The site API cache's share of the old space. |
| `WEB_HEAP_SHARE_SEARCH` | 0.06 | 0.006–1 | lib/heap-budget.ts `HEAP_SHARES.search` | The search's held lists' share of the old space. |
| `WEB_HEAP_SHARE_SITEMAP` | 0.06 | 0.006–1 | lib/heap-budget.ts `HEAP_SHARES.sitemap` | The sitemaps' held lists' share of the old space. |
| `WEB_HEAP_HEADROOM_FRACTION` | 0.6 | 0.06–0.9 | lib/heap-budget.ts `HEAP_HEADROOM_FRACTION` | The least part of the old space the stores together leave to everything else. |
| `WEB_POD_MEMORY_HEADROOM_FRACTION` | 0.3 | 0.03–0.9 | lib/heap-budget.ts `POD_MEMORY_HEADROOM` | With an explicit --max-old-space-size and a container memory limit, the part of the limit the whole V8 heap (old space and young generation) must leave free: refused at start otherwise. |
| `WEB_LIVE_MAX_FRACTION` | 0.8 | 0.08–1 | scripts/place-heap-load.ts `LIVE_MAX_FRACTION` | The most of the old space the heap may hold after a full collection, every store full. |
| `WEB_SEARCH_HELD_TIMEOUT_MS` | 8000 | 800–80000 | features/search/limits.ts `SEARCH_HELD_TIMEOUT_MS` | A held list's own read deadline: the station list is ~8,500 records; the page never waits this long (`within`). |
| `WEB_SEARCH_SUGGEST_DEADLINE_MS` | 250 | 25–2500 | features/search/limits.ts `SEARCH_SUGGEST_DEADLINE_MS` | The deadline of a search's suggestion list; a results page has its own. |
| `WEB_SEARCH_RESULTS_DEADLINE_MS` | 1200 | 120–12000 | features/search/limits.ts `SEARCH_RESULTS_DEADLINE_MS` | How long the results page waits for its reads. |
| `WEB_SEARCH_HELD_FRESH_MS` | 3600000 | 360000–36000000 | features/search/limits.ts `SEARCH_HELD_RULE` | The search's held lists: asked at most this often. |
| `WEB_SEARCH_HELD_MAX_STALE_MS` | 86400000 | 8640000–864000000 | features/search/limits.ts `SEARCH_HELD_RULE` | The search's held lists: the last good list kept this long. |
| `WEB_SITEMAP_API_TIMEOUT_MS` | 8000 | 800–80000 | lib/sitemap-api.ts `SITEMAP_API_TIMEOUT_MS` | The deadline of one list the sitemaps read: the lists are long, and no person waits for them. |
| `WEB_CATALOGUE_FRESH_MS` | 10800000 | 1080000–108000000 | lib/sitemap-api.ts `CATALOGUE_RULE`, lib/sitemap-held.ts `writtenNow` | The sitemaps' catalogues: asked at most this often; and how long a written file is served, in every language, before it is written anew. |
| `WEB_CATALOGUE_MAX_STALE_MS` | 86400000 | 8640000–864000000 | lib/sitemap-api.ts `CATALOGUE_RULE` | The sitemaps' catalogues: the last good list kept this long. |
| `WEB_CATALOGUE_PAGE_LIMIT` | 50000 | 5000–500000 | lib/sitemap-api.ts `CATALOGUE_PAGE_LIMIT` | The most the API gives in one page, and the most pages followed (a cursor that never ends is no list). |
| `WEB_CATALOGUE_MAX_PAGES` | 20 | 2–200 | lib/sitemap-api.ts `CATALOGUE_MAX_PAGES` | The most catalogue pages one list reads. |
| `WEB_EXITS_WARM_PAUSE_MS` | 5000 | 500–50000 | lib/exit-list.ts `EXITS_WARM_PAUSE_MS` | The pause between two tries of the exit list's read while a fresh process holds none; an exit page's robots are unknown until it does. |
| `WEB_SITEMAP_PLACES_INDEX_TIMEOUT_MS` | 8000 | 800–80000 | pages/sitemap-places.xml.ts `INDEX_TIMEOUT_MS` | The deadline of the places' index, which lists every town and takes longer than one tile. |
| `WEB_PAGE_HELD_MAX_BYTES` | 8388608 | 1048576–83886080 | lib/page-held.ts `PAGE_HELD_MAX_BYTES` | Held crawler pages, gzip, in all. |
| `WEB_PAGE_HELD_ENTRY_MAX_BYTES` | 1048576 | 131072–10485760 | lib/page-held.ts `PAGE_HELD_ENTRY_MAX_BYTES` | One held crawler page, gzip, at most. |
| `WEB_SITEMAP_HELD_MAX` | 2000 | 200–20000 | lib/sitemap-held.ts `SITEMAP_HELD_MAX` | Bound of the held bodies: every list once, with room to spare. |
| `WEB_SITEMAP_HELD_MAX_BYTES` | 12582912 | 1310720–41943040 | lib/sitemap-held.ts `SITEMAP_HELD_MAX_BYTES` | Held sitemap bodies, gzip, in all. |
| `WEB_SITEMAP_HELD_ENTRY_MAX_BYTES` | 1048576 | 131072–10485760 | lib/sitemap-held.ts `SITEMAP_HELD_ENTRY_MAX_BYTES` | One held sitemap body, gzip, at most. |
| `WEB_SITEMAP_WARM_RETRY_MS` | 2000 | 200–20000 | lib/sitemap-warm.ts `SITEMAP_WARM_RETRY_MS` | The pause before the boot warm-up tries the sitemap files again that had no list to be built from (an API that has just started says not-ready), until WEB_SITEMAP_WARM_READY_MS has passed. |
| `WEB_SITEMAP_WARM_READY_MS` | 30000 | 3000–120000 | lib/sitemap-warm.ts `SITEMAP_WARM_READY_MS` | The longest a fresh process answers `/healthz` 503 while it writes the sitemap files from the API's lists, once for all languages (the boot warm-up); past it the process is ready anyway and logs `sitemap_warm_timeout`. |
| `WEB_PAGE_BUDGET_MS` | 2000 | 200–20000 | lib/page-budget.ts `PAGE_BUDGET_MS` | A person's page budget. |
| `WEB_CRAWLER_PAGE_BUDGET_MS` | 8000 | 800–80000 | lib/page-budget.ts `CRAWLER_PAGE_BUDGET_MS` | A verified crawler's page budget. |
| `WEB_PLACE_PAGE_BUDGET_MS` | 2000 | 200–20000 | lib/place-page.ts `PLACE_PAGE_BUDGET_MS` | A place page's budget. |
| `WEB_PLACE_PAGE_CARDS_MS` | 1500 | 150–12000 | lib/place-page.ts `PLACE_PAGE_CARDS_MS` | How long a place page waits for its cards in its one answer before it says they are loading and loads itself again once (`lib/late-reload.ts`). 1500 since 2026-12-22 (1200 before, when three place pages in four ended without their cards): the place's own read comes first (about 100 ms), so of WEB_PLACE_PAGE_BUDGET_MS less WEB_PLACE_INDEX_RESERVE_MS (2000 - 400) about 1500 is what the cards can have; the server composes the whole page whenever they answer inside it. With WEB_PLACE_INDEX_RESERVE_MS it must fit in WEB_PLACE_PAGE_BUDGET_MS. |
| `WEB_PLACE_LATE_RELOAD_MS` | 600 | 60–6000 | lib/late-reload.ts `PLACE_LATE_RELOAD_MS` | How long after a place page that is still waiting for its cards was parsed its one reload by script goes. The cards' reads run to the page's budget, WEB_PLACE_PAGE_BUDGET_MS less WEB_PLACE_PAGE_CARDS_MS (500 ms) past the page's wait, and their answers are kept: 600 is that and 100 ms more, so by the reload every read has answered or run out. A value under that difference, taken from the larger of WEB_PLACE_PAGE_BUDGET_MS and WEB_PAGE_BUDGET_MS, is refused at start. Only a page whose cards were still on their way reloads; refused or failed cards show the message and the link alone, and so does a page its reader has focused, scrolled or touched. |
| `WEB_PLACE_LATE_RELOAD_FLOOR_MS` | 60000 | 6000–600000 | lib/late-reload.ts `PLACE_LATE_RELOAD_FLOOR_MS` | A place page that is late again within this long of its reload (marked in the tab's session store, by address) is not reloaded by the script again: it says the cards could not be loaded and shows the link to load the page again. Never a loop. |
| `WEB_PLACE_INDEX_RESERVE_MS` | 400 | 40–4000 | lib/place-page.ts `PLACE_INDEX_RESERVE_MS` | The part of the budget kept for the name index when the cards are late (held in memory). |
| `WEB_PLACE_CARDS_LATER_LABEL_MAX` | 200 | 20–2000 | lib/place-cards-later.ts `LABEL_MAX` | The most characters of the block heading's name `/fragment/place-cards` takes; a longer one is a 404. |
| `WEB_PLACE_CARDS_LATER_EV_MAX` | 2000 | 200–8000 | lib/place-cards-later.ts `EV_MAX` | The most characters of a station page's charging filter `/fragment/place-cards` takes; a longer one is a 404. |
| `WEB_PLACE_CARDS_LATER_PLACE_MS` | 500 | 50–5000 | lib/place-cards-later.ts `PLACE_WAIT_MS` | How long the cards' fragment waits for its point's Gemeinde before it asks the cards without it (no neighbouring towns, no city entry of the zone); the read runs on for the next request. |
| `WEB_PLACE_CARDS_LATER_RETURN_MS` | 100 | 10–1000 | lib/place-cards-later.ts `ANSWER_RETURN_MS` | The part of the bundled cards' call kept for the answer's way back: the API is told what is left less this, and answers then with the cards that are ready. |
| `WEB_PLACE_CARDS_LATER_FIRST_MAX` | 1 | 0–10 | lib/place-cards-later.ts `FIRST_MAX` | How many `/fragment/place-cards` requests at once, per process, start their reads with the pages' own reads (in their order of arrival) instead of behind every page's cards; one more asks as a page's card does. Each holds at most WEB_PLACE_CARDS_BUNDLE_PERMITS of VIAFREI_API_MAX_IN_FLIGHT, and 1 more after a slow read of its point, so keep them well under it: the rest stays the other pages'. 0: none, as before (the rollback). |
| `WEB_PLACE_CARDS_LATER_AT_DECIMALS` | 5 | 3–6 | lib/place-cards-later.ts `AT_DECIMALS` | The most decimal places of the point `/fragment/place-cards` reads at: the pages send five (`toFixed(5)`); a longer coordinate is rounded to this, so a crafted query cannot make a card read of its own. |
| `WEB_FRAGMENT_TOKEN_LIFETIME_S` | 21600 | 2160–216000 | lib/fragment-token.ts `FRAGMENT_TOKEN_LIFETIME_S` | How long after a page's render the signature on its fragment query (`/fragment/place-cards`) is accepted, seconds: six hours. The pages are `no-store`, so a signature is as old as the open tab; an older one is refused with a 403 and the page's script reads the page's own address once for a new one. |
| `WEB_FRAGMENT_TOKEN_SKEW_S` | 60 | 6–600 | lib/fragment-token.ts `FRAGMENT_TOKEN_SKEW_S` | How far past its expiry a fragment query's signature is still accepted, seconds: the difference two replicas' clocks may have. |
| `WEB_CARDS_MIN_MS` | 250 | 25–2500 | lib/place-first.ts `CARDS_MIN_MS` | The least time the cards get, ms: a copy held here answers in well under 10. |
| `WEB_PANEL_DEADLINE_MS` | 500 | 50–5000 | lib/fill.ts `PANEL_DEADLINE_MS` | A page panel's read deadline. |
| `WEB_SEARCH_PAGE_TIMEOUT_MS` | 1500 | 150–15000 | features/search/limits.ts `SEARCH_PAGE_TIMEOUT_MS` | The search page's read deadline. |
| `WEB_HEADER_SUGGEST_TIMEOUT_MS` | 300 | 30–3000 | features/search/limits.ts `HEADER_SUGGEST_TIMEOUT_MS` | The header suggestions' read deadline. |
| `WEB_SPOT_TIMEOUT_MS` | 1500 | 150–15000 | lib/spot.ts `SPOT_TIMEOUT_MS` | Under the 2 s the browser's script waits. |
| `WEB_SID_DEADLINE_MS` | 2000 | 200–20000 | lib/sid.ts `SID_DEADLINE_MS` | The visitor waits at most this long (owner 2026-10-26, the two-second ceiling). |
| `WEB_PLACE_ASKS_SSR_MS` | 400 | 40–4000 | lib/place-asks.ts `PLACE_ASKS_SSR_MS` | How long a first render waits for a place's answers, ms; the background fill waits longer. |
| `WEB_PLACE_ASKS_FILL_MS` | 2500 | 250–25000 | lib/place-asks.ts `PLACE_ASKS_FILL_MS` | How long the place questions' fill waits. |
| `WEB_LIVE_MAP_READ_MS` | 600 | 60–6000 | features/live-map/rules.ts `LIVE_MAP_READ_MS` | How long a Land page waits for the live map's reads before it draws the base map instead (the main app's `LIVE_MAP_READ_MS`). |
| `WEB_AROUND_LIST_MAX` | 30 | 3–300 | features/motorway/around-list.ts `AROUND_LIST_MAX` | At most this many items in a motorway's around list (the count line counts every one). |
| `WEB_AROUND_MIN_MS` | 250 | 25–2500 | lib/motorway-around.ts `AROUND_MIN_MS` | The least time worth reading a motorway's surroundings. |
| `WEB_PLACE_BUSY_REFILL_MS` | 2000 | 200–20000 | lib/fragment-route.ts `PLACE_BUSY_REFILL_MS` | How long the placeholder of a refused fill waits before it asks again (the filler's own floor). |
| `WEB_FRAGMENT_MAX_BODY_BYTES` | 512 | 64–5120 | lib/fragment-route.ts `MAX_BODY` | The largest fragment request body. |
| `WEB_SID_MAX_BODY_BYTES` | 2048 | 256–20480 | lib/sid.ts `MAX_BODY` | The largest SID request body. |
| `WEB_FUEL_REFRESH_BG_MS` | 1500 | 150–15000 | lib/fuel-refresh.ts `FUEL_REFRESH_BG_MS` | How long a background request (the island's POST) waits for it: just over viafrei-api's own 1 200 ms deadline for the source. |
| `WEB_FUEL_FILL_MIN_MS` | 2000 | 200–20000 | lib/fuel-refresh.ts `FUEL_FILL_MIN_MS` | The fuel fill's least wait. |
| `WEB_FUEL_FILL_MAX_MS` | 300000 | 30000–3000000 | lib/fuel-refresh.ts `FUEL_FILL_MAX_MS` | The longest wait between two re-reads of a pending card, ms. |
| `WEB_FUEL_FILL_HEAD_MAX_MS` | 60000 | 6000–600000 | lib/fuel-refresh.ts `FUEL_FILL_HEAD_MAX_MS` | The head's back-off ceiling: one key spacing, within which the head's own request is sent. |
| `WEB_FUEL_FILL_RETRY_MS` | 30000 | 3000–300000 | lib/fuel-refresh.ts `FUEL_FILL_RETRY_MS` | Our own process unreachable or answering 5xx (a restart): the re-read waits this long. |
| `WEB_FUEL_FILL_MARGIN_MS` | 1500 | 150–15000 | lib/fuel-refresh.ts `FUEL_FILL_MARGIN_MS` | Added to the queue's ETA: the request's own time to be sent and stored. |
| `WEB_GEOIP_RECHECK_MS` | 3600000 | 360000–36000000 | location/geoip.ts `GEOIP_RECHECK_MS` | How often the shared reader looks whether the monthly refresh replaced the file (a rename keeps the old inode open). |
| `WEB_TRY_IT_MAX_AGE_MS` | 86400000 | 8640000–864000000 | lib/try-it.ts `TRY_IT_MAX_AGE_MS` | The page's own ceiling: no example answer older than 24 h; the MCP side's is far shorter. |
| `WEB_TRY_IT_MAX_BYTES` | 64000 | 6400–640000 | lib/try-it.ts `TRY_IT_MAX_BYTES` | The largest result the page prints; a bigger one is not shown rather than cut (a cut JSON is not a response). |
| `WEB_BUSY_READS_IN_TURN` | 2 | 1–20 | overload/busy.ts `createBusy` | How many of a page's own reads wait one after the other (an object, where it lies): a page waits this many times what one read waits, and is started only while that fits WEB_PAGE_BUDGET_MS. Some pages have three such steps, but at 3 a site with room refuses too many: with one slow read among many up to 5.6 % of the pages at 70 % load, at 2 3.0 %; and of 38,847 pages measured on production (2026-12-28) 0.64 % waited more than 330 ms for a permit, over the 0.5 % set as the limit for 3. |
| `WEB_BUSY_AFTER_MS` | 500 | 50–5000 | overload/busy.ts `createBusy` | How long every measurement has to say that WEB_PAGE_BUDGET_MS is not enough for a page's own reads, or for a card, before pages are refused: a queue of a moment is not a busy server. Longer, and a lasting overload starts pages that nobody gets (`packages/web/test/busy-throughput.test.ts`). |
| `WEB_BUSY_ALERT_MS` | 10000 | 5000–100000 | overload/busy.ts `createBusy` | How long after a page's own reads were too late such a wait refuses pages at once, without WEB_BUSY_AFTER_MS: under a lasting overload the wait swings around the limit. A card's wait has to last each time. Longer, and each rush keeps the next one refused at once; shorter than 5 s, and a lasting overload starts pages that nobody gets (`packages/web/test/busy-throughput.test.ts`). |
| `WEB_BUSY_RETRY_AFTER_MIN_S` | 5 | 1–50 | overload/busy.ts `createBusy` | The least a busy server's 503 says in Retry-After; the time said is the measured one between this and WEB_BUSY_RETRY_AFTER_MAX_S. |
| `WEB_BUSY_RETRY_AFTER_MAX_S` | 60 | 6–600 | overload/busy.ts `createBusy` | The most a busy server's 503 says in Retry-After. |
| `WEB_LOOP_SAMPLE_MS` | 100 | 10–1000 | overload/busy.ts `createLoopDelay` | How often the process looks how late its event loop runs. |
| `WEB_LOOP_SAMPLES` | 10 | 1–100 | overload/busy.ts `createLoopDelay` | The event loop's delay is the mean of this many last samples: one long render is no busy server. |
| `WEB_LIMITER_READ_WINDOW_MS` | 10000 | 1000–100000 | api/cache/limiter.ts `createApiLimiter` | The page reads that ended in this time tell how long a read takes, and so how long the reads queued for an API permit wait. |
| `WEB_API_BODIES_OPEN_MAX` | 22 | 2–220 | api/cache/create.ts `createApiCache` (read per cache), api/cache/call.ts `bodiesOpen` | A read's permit goes back the moment the API's answer has its head, before the body is read. This is the most answers of the process whose bodies are read so; one more keeps its permit until its body is read, so the bodies open at once are never more than the permits plus this. The default is the production permits (22): the largest answer measured, a card bundle of 548 kB (59 kB compressed), is at most 1.7 MB while it is read (59 kB compressed + 548 kB of bytes + a string of at most two bytes a character, 1,096 kB), so 22 of them at once are 37 MB, 16 % of the 238 MiB a 512 MiB old space leaves beside its stores (WEB_HEAP_HEADROOM_FRACTION 0.465) and under the 57.6 MiB a 96 MiB old space leaves; at the median body (81 kB, 0.25 MB read) 22 are 5.5 MB. |
| `VIAFREI_API_MAX_IN_FLIGHT` | 4 | 1–40 | api/cache/limiter.ts `API_MAX_IN_FLIGHT` (default), `maxInFlightOf` | API permits in flight across the site's caches (a bundled card read holds WEB_PLACE_CARDS_BUNDLE_PERMITS, any other read 1): the site key's share of the API's admission. |
| `WEB_PLACE_CARDS_BUNDLE_PERMITS` | 4 | 1–40 | features/place/reads.ts `PLACE_CARDS_BUNDLE_PERMITS` | The API permits one bundled card read (`listPlaceCards`) holds of the site key's VIAFREI_API_MAX_IN_FLIGHT; it must equal the API's effective `admission.cards_inflight` (when that is 0, half the key's per-key in-flight cap). The default 4 mirrors prod's per-key cap 8 with cards_inflight 0 (half of 8); the API's own default per-key cap, 4, would give 2. The API takes the permits one by one up to that number, so the site's count is a safe upper bound. At most VIAFREI_API_MAX_IN_FLIGHT; equal to it is valid but slow, so keep VIAFREI_API_MAX_IN_FLIGHT at least twice it. |
| `WEB_TILE_TIMEOUT_MS` | 2000 | 200–20000 | lib/env.ts `readEnv` (`tileTimeoutMs`) | A tile's read deadline; at most WEB_READ_TIMEOUT_CEILING_MS. |
| `WEB_PLACE_TIMEOUT_MS` | 2000 | 200–20000 | lib/env.ts `readEnv` (`placeTimeoutMs`) | A place read's deadline; at most WEB_READ_TIMEOUT_CEILING_MS. |
| `WEB_UPSTREAM_IDLE_MS` | 90000 | 9000–280000 | server/entry.ts (checked against the keep-alive) | What the proxy in front keeps an idle upstream connection for; the keep-alive must outlast it (`@viafrei/design/http-idle`). |
| `WEB_KEEP_ALIVE_TIMEOUT_MS` | 120000 | 12000–290000 | server/entry.ts `withIdleTimeouts` | How long the server keeps an idle keep-alive connection: above WEB_UPSTREAM_IDLE_MS. |
| `WEB_HEADERS_TIMEOUT_MS` | 125000 | 12500–299000 | server/entry.ts `withIdleTimeouts` | How long the server waits for a request's headers: above the keep-alive, below Node's 300 s requestTimeout. |
| `WEB_SEARCH_STORE_CEILING_BYTES` | 25165824 | 2621440–251658240 | features/search/limits.ts `SEARCH_API_BUDGET_BYTES` (ceiling) | The most held heap the search's store may have, whatever its share. |
| `WEB_SITEMAP_STORE_CEILING_BYTES` | 25165824 | 2621440–251658240 | lib/sitemap-api.ts `SITEMAP_API_BUDGET_BYTES` (ceiling) | The most held heap the sitemaps' store may have, whatever its share. |
| `WEB_SOURCES_REFRESH_MS` | 600000 | 60000–6000000 | site/source-list.ts `SOURCES_REFRESH_MS` | How often the list of the credited sources is asked of the API (/v1/sources): a source it newly lists stands on the site after at most this long, with no build. A failed ask keeps the last good list. |
| `WEB_SOURCES_RETRY_MS` | 60000 | 6000–600000 | site/source-list.ts `SOURCES_RETRY_MS` | How soon the list of the sources is asked again after an ask that failed or an answer that is no such list. |
| `WEB_SOURCES_LEAST` | 50 | 5–500 | site/source-list.ts `SOURCES_LEAST` | An answer with fewer sources than this is refused as no list of ours: the last good list stays. |
| `WEB_NEWS_PAGE_LIMIT` | 100 | 10–1000 | blocks/news-traffic.ts `NEWS_PAGE_LIMIT` | Closures asked per read of the news. |
| `WEB_NEWS_MAX_PAGES` | 3 | 1–30 | blocks/news-traffic.ts `NEWS_MAX_PAGES` | Reads of the news' closures at most; a list not read to its end says that entries may be missing. |
| `WEB_LONG_LIST_MS` | 1000 | 250–10000 | blocks/long-list.ts `readLongList` | How long after its start a list longer than one answer (the news' closures, a Land's jams, works and closures) may still be read on, all its later reads together; what is not read by then is said to be missing. The first read has the page's own deadline. |
| `WEB_STATE_LIST_READS` | 3 | 1–10 | features/state/read.ts `listOf` | Reads at most of each list a Land page chooses from (the longest jams, the week's works, the oldest closures), 100 reports each; a list not read to its end says that entries may be missing. |
| `WEB_ROAD_FACTS_FRESH_MS` | 3600000 | 360000–36000000 | api/cache/site-rules.ts `SITE_CACHE_RULES` | What lies on a Bundes- or Landesstraße, without its filling stations (they are never kept): served without asking for this long; past it the old copy answers while a new one is asked for. |
| `WEB_ROAD_FACTS_MAX_STALE_MS` | 86400000 | 8640000–86400000 | api/cache/site-rules.ts `SITE_CACHE_RULES` | What lies on a Bundes- or Landesstraße: the oldest copy a page shows; a day at most, by the licence ruling that lets the site keep it. |
| `WEB_ROAD_FACTS_READ_MS` | 600 | 60–6000 | blocks/road-page.ts `ROAD_FACTS_READ_MS` | How long a person's road page waits for the road's facts and the road list when the site holds neither; the read runs on for the next view. A verified crawler's page waits through its own budget. |
| `WEB_ROAD_SITUATIONS_READ` | 200 | 20–200 | blocks/road-page.ts `ROAD_SITUATIONS_READ` | Rows a road page reads (listRoadSituations limit), newest first: 200, the API's most, so the page lists every reading it holds (2026-12-15; 40 before). |
| `WEB_MOTORWAY_INDEX_SUMMARY_ROADS` | 6 | 1–30 | blocks/motorway-index.ts `SUMMARY_ROADS_MAX` | Motorways the index's summary names per line, the rest as +N (the main app's SUMMARY_ROADS_MAX). |
| `WEB_MOTORWAY_INDEX_DESCRIPTION_MAX` | 158 | 80–300 | blocks/motorway-index.ts `INDEX_DESCRIPTION_MAX` | The longest description the index's summary writes (the main app's SEO_DESCRIPTION_MAX); a longer one leaves the catalogue's. |
| `WEB_MOTORWAY_PAGER_PAGES_MAX` | 10 | 1–99 | blocks/motorway-pager.ts `MOTORWAY_PAGER_PAGES_MAX` | The most pages of a motorway's conditions the whole list reads by the API's cursor (a card's `?<card>=N`, its fold's steps, a stretch, a search), the later ones asked ahead (`WEB_MOTORWAY_CONDITIONS_CONCURRENCY`). |
| `WEB_MOTORWAY_CONDITIONS_LIMIT` | 100 | 10–100 | blocks/motorway-pager.ts `MOTORWAY_CONDITIONS_LIMIT` | Situations per page of a motorway's whole list (the API's `limit`, at most 100), read page after page by the cursor, up to `WEB_MOTORWAY_PAGER_PAGES_MAX`, so every card lists every situation it holds. |
| `WEB_MOTORWAY_WHOLE_LIST_BUDGET_MS` | 8000 | 2000–9000 | blocks/motorway-pager.ts `MOTORWAY_WHOLE_LIST_BUDGET_MS` | Deadline of a motorway's whole list of conditions (`?<card>=N`, the fold's steps, a stretch, a search), measured from the start of the page's read; the later pages get what is left of it, not of the page budget, so an opened card lists what it counts. At most 9 s, so the whole page stays under the landing's 12 s proxy timeout. |
| `WEB_MOTORWAY_CONDITIONS_FIRST_LIMIT` | 20 | 10–100 | blocks/motorway-pager.ts `MOTORWAY_CONDITIONS_FIRST_LIMIT` | Situations the road page and an exit page ask in their one conditions read (web 0.12.8's 20); each card links its whole list (`?<card>=99`). |
| `WEB_MOTORWAY_CONDITIONS_CONCURRENCY` | 4 | 1–10 | blocks/motorway-pager.ts `MOTORWAY_CONDITIONS_CONCURRENCY` | Later pages of a motorway's conditions a page asks at once, ahead of the cursor chain, as far as the answer's counts reach (web 0.12.10: read one after another, 429 ms each, they doubled the motorway pages' p90); each is taken only when the chain names its cursor, all within the request's deadline; 1 reads them one after another. |
| `WEB_STATION_BOARD_ROWS` | 40 | 4–40 | features/station/rules.ts `STATION_BOARD_ROWS` | Departures (and arrivals) a station page's board asks: 40, the API's most and 0.11.7's BOARD_MAX_ROWS, so the board holds the hour whole and its fold every row its summary counts. |
| `WEB_STATION_PARKING_ROWS` | 100 | 10–100 | features/station/rules.ts `STATION_PARKING_LIMIT` | Parking sites a station page asks of `/v1/parking-options` within its 500 m ring (its `limit`): 100, the API's most, so the parking half lists every one, the first three open and the rest in a fold (review of #200; was a read of 5 and a list of 3). |
| `WEB_STATION_BOARD_STEPS` | 10 | 1–100 | features/station/board-more.ts `STATION_BOARD_STEPS` | Folds a station board's window past its first read opens, one on-demand read of `WEB_STATION_BOARD_ROWS` each (`/fragment/more?card=board`, 2026-12-15): 10, so a window of up to 440 rows lists every one; past it the rest is counted. |
| `WEB_PLACE_SPEED_TOWN_ROWS` | 200 | 20–200 | blocks/speed-town.ts `PLACE_SPEED_TOWN_ROWS` | Rows of the municipality's official speed-check list a place page asks of `/v1/speed-cameras` by its key (its `limit`), for the rows published by street with no point (measuring sites, fixed cameras of a yearly statistic, announced checks): 200, the API's most, in the API's order (kind, first day, street); a longer list says how many are not listed. |
| `WEB_PLACE_SPEED_TOWN_WAIT_MS` | 400 | 40–4000 | blocks/speed-town.ts `PLACE_SPEED_TOWN_WAIT_MS` | How long a place's cards wait for the municipality's own speed-check list (`/v1/speed-cameras` by its key), from that read's start: past it the speed card is the ring's alone and the read still fills the cache for the next view. At most half of WEB_PLACE_PAGE_CARDS_MS, so this one read never costs the page its cards. |
| `WEB_EXIT_REACH_M` | 25000 | 5000–100000 | features/motorway/near-exit.ts `EXIT_REACH_M` | How far from its exit an exit page's lists of the road's towns, detours, messages, lorry networks, road weather and speed checks reach, in metres; the motorway's own page lists every row (viafrei-web#358). |
| `WEB_PLACE_FIRST_TOWNS` | 5 | 1–20 | features/place/neighbours.ts `FIRST_TOWNS` | The neighbouring towns a place page names and links in its first block, nearest first; the card below lists all it was given. |
| `WEB_LEAD_NEIGHBOURS` | 3 | 1–10 | features/place/lead.ts and features/station/lead.ts `NAMED` | The nearest motorways, and the nearest stations, the lead of a place's and of a station's page names; the cards below list the rest |
| `WEB_CHARGING_PARK_POINTS` | 8 | 2–80 | features/charging/head.ts `PARK_POINTS` | From how many charge points a fast charging site is called a charging park in its page's title and heading |
| `WEB_LEAD_ROADS` | 5 | 1–20 | features/state/first.ts `ROADS_NAMED` | The motorways each sentence of a Land page's lead names (closures, jams, roadworks), those with the most first |
| `WEB_LEAD_TOWNS` | 8 | 1–30 | blocks/road-facts.ts `TOWNS_NAMED` and features/state/first.ts | The towns the lead of a road's page names, in road order, and of a Land's page, the largest first; the page's list of towns holds the rest |
| `WEB_MOTORWAY_SPEED_ROWS` | 200 | 20–200 | features/motorway/read.ts `MOTORWAY_SPEED_ROWS` | Locations of each block (official, OpenStreetMap) a motorway page asks of `/v1/motorways/{road}/speed-cameras` (its `limit`): 200, the API's most, so the card lists every one; a corridor holding more says how many are not listed (review of #200, no "+N"). |
| `WEB_DEPARTURES_STEPS_PER_REQUEST` | 6 | 1–24 | lib/card-more.ts `DEPARTURES_STEPS_PER_REQUEST` | Steps a place page opens server-side in ONE request for a no-script `?stop=<id>&departures=N` (each one API read, inside the request's deadline): 6; a step past it is opened by its own request (security review of #200: one request never amplifies into `WEB_DEPARTURES_STEPS_MAX` reads). |
| `WEB_DEPARTURES_STEPS_MAX` | 24 | 3–99 | lib/card-more.ts `DEPARTURES_STEPS_MAX` | Steps a stop's departures fold opens, one on-demand read each (`/fragment/more?card=departures`): 24 (6 before, 2026-12-15), about a day of a busy stop at 8 a step; past it the line names the time shown up to. |
| `WEB_FOLD_CARD_ROWS` | 5 | 1–50 | lib/card-rows.ts `PAGE_ROWS` | The first page of a list, on every page: the rows past it stand behind "alle N anzeigen" (owner 2026-12-22: the first page of a card's data is always in view, its next pages fold). 5: a road message is ~250 px tall. A place's own cards show three (`SECTION_ROWS`). |
| `WEB_FOLD_CARD_ROWS_PHONE` | 0 | 0–12 | lib/card-rows.ts `PHONE_ROWS` | How many of a card's first rows a phone (a window up to 600 px) shows before "alle N anzeigen"; the rows after them stand in the HTML and open on that line, with no script. 0: as many as on a desktop. It never shows more than the desktop's first page, and never hides a lift out of service. Read when the page is rendered. |
| `WEB_STATION_ALERTS_SHOWN` | 12 | 1–12 | blocks/place-alerts.ts `STATION_ALERTS_SHOWN` | The most service alerts the stops card lists under "Alle Meldungen (N)": every alert the answer carries up to this (the API reads at most 12); N is the API's `alertsTotal`, and only its part past the alerts listed is named as "Weitere Meldungen: n". |
| `WEB_SHARING_SHOWN` | 3 | 1–20 | blocks/place-sharing.ts `SHARING_SHOWN` | The most bike-share stations with a bike the stops card's sharing block lists, nearest first (0.11.7's `SHARING_CARD_ROWS`). |
| `WEB_ALERT_HEADLINE_SHORT` | 90 | 20–500 | blocks/place-alerts.ts `ALERT_SHORT` | The characters of a German alert headline the stops card's first-alert note shows before it is cut at a word with " …" (0.11.7's `ALERT_SHORT`: one line on a phone). |
| `WEB_ALERT_HEADLINE_FULL` | 280 | 28–2000 | blocks/place-alerts.ts `ALERT_FULL` | The characters of a German alert headline the stops card's "Alle Meldungen" list shows before it is cut at a word (0.11.7's `ALERT_FULL`: three lines on a phone). |
| `WEB_MOTORWAY_CARD_PAGE_SIZE` | 12 | 4–60 | blocks/motorway-card-pager.ts `MOTORWAY_CARD_PAGE_SIZE` | Rows a motorway card holds in the page's HTML before its pager fold, and the rows each step of the fold loads. In view are the first `WEB_FOLD_CARD_ROWS` of them; the others open with the fold's line. |
| `WEB_MOTORWAY_INDEX_SEARCH_MAX` | 40 | 12–80 | lib/motorway.ts `INDEX_SEARCH_MAX` | The longest query the motorway index's form takes and reads (the main app's INDEX_SEARCH_MAX). |
| `WEB_MOTORWAY_FUEL_MAX` | 10 | 1–25 | blocks/motorway-fuel.ts `MOTORWAY_FUEL_MAX` | Stations a motorway's fuel layer shows, in the API's order (the main app's MOTORWAY_FUEL_MAX, the n of its disclosure); at most the data ruling's 25. |
| `WEB_TOWN_CHARGING_ROWS` | 10 | 5–100 | features/town-energy/rules.ts `TOWN_CHARGING_ROWS` | The charging sites each list of a town's charging page reads (/v1/charging-options limit, the API's most 100): the first page of rows and those behind its fold. A town with no more sites than this is one list, read once. |
| `WEB_CHARGING_INDEX_TOWNS` | 20 | 2–100 | features/town-energy/rules.ts `OVERVIEW_TOWNS` | The largest towns the overview of charging in Germany links. |
| `WEB_CHARGING_INDEX_LAND_TOWNS` | 5 | 1–50 | features/town-energy/rules.ts `OVERVIEW_LAND_TOWNS` | The next largest towns of each Land the overview of charging in Germany links beside the Land. |
| `WEB_FUEL_STATIONS_READ` | 25 | 3–25 | blocks/place-fuel.ts `FUEL_STATIONS_READ` | Stations the fuel card reads, nearest first; at most 25, the data ruling's bound, at least the 3 it shows. |
| `WEB_FUEL_STALE_AFTER_S` | 3600 | 360–36000 | features/fuel-board/rules.ts `FUEL_STALE_AFTER_S` | A fuel price older than this is no longer fresh: the fuel board dates its row as older and its pill as stale. |
| `WEB_STAR_MAX_PAGES` | 12 | 2–120 | lib/star.ts `STAR_MAX_PAGES` | Starred pages a browser keeps, the oldest dropped (rendered into the script). |
| `WEB_INTL_FORMATS_MAX` | 512 | 64–5120 | lib/intl-formats.ts `INTL_FORMATS_MAX` | Intl formatters kept at once. |
| `WEB_FUEL_FILL_POLLS_SEEN` | 1000 | 100–10000 | lib/fuel-refresh.ts `FUEL_FILL_POLLS_SEEN` | The highest poll count a fill's counter carries. |
| `WEB_ANSWER_FRESH_MS` | 1200000 | 120000–12000000 | lib/ask.ts `ANSWER_FRESH_MS` | An AI answer younger than this is shown as fresh. |
| `WEB_EXAMPLES_INTERVAL_MS` | 900000 | 90000–9000000 | lib/site-examples.ts `EXAMPLES_INTERVAL_MS` | The site asks viafrei-mcp its example questions this often, one session per pass, one question after another. |
| `WEB_EXAMPLES_FIRST_DELAY_MS` | 30000 | 3000–300000 | lib/site-examples.ts `EXAMPLES_FIRST_DELAY_MS` | The first pass starts this long after the first page that shows an example, so a start does not ask at once. |
| `WEB_EXAMPLES_CALL_TIMEOUT_MS` | 20000 | 2000–200000 | lib/site-examples.ts `EXAMPLES_CALL_TIMEOUT_MS` | Each request of a pass (the handshake, each tools/call, the session's end) may take this long. |
| `WEB_EXAMPLES_MAX_AGE_MS` | 2100000 | 210000–21000000 | lib/site-examples.ts `EXAMPLES_MAX_AGE_MS` | An example answer older than this is no longer served (two passes missed, and five minutes): the card shows its error state, never an old answer as live. |
| `WEB_EXAMPLE_MAX_AGE_MS` | 86400000 | 8640000–864000000 | lib/ask.ts `EXAMPLE_MAX_AGE_MS` | An example card older than this is not shown. |
| `WEB_DEGRADED_REFRESH_S` | 5 | 3–50 | lib/degraded.ts `DEGRADED_REFRESH_S` | A degraded page's first refresh; doubled per step up to WEB_DEGRADED_REFRESH_MAX_S. |
| `WEB_DEGRADED_REFRESH_MAX_S` | 60 | 6–600 | lib/degraded.ts `DEGRADED_REFRESH_MAX_S` | A degraded page's longest refresh. |
| `WEB_HOME_REFRESH_S` | 1200 | 120–12000 | lib/auto-reload.ts `HOME_REFRESH_S` | The home reloads after this long (owner 2026-10-03: 20 min). |
| `WEB_NATIONAL_CADENCE_S` | 60 | 6–600 | home/national.ts `CADENCE_S` | The national figures' stated refresh cadence. |
| `WEB_LIVE_MAP_REFRESH_MS` | 120000 | 12000–1200000 | features/live-map/rules.ts `LIVE_MAP_REFRESH_MS` | The live map reloads its layer this often while visible (rendered into the script). |
| `WEB_SEO_CRAWL_DELAY_S` | 10 | 1–100 | site/discovery.ts `SEO_CRAWL_DELAY_S` | robots.txt Crawl-delay for the SEO tools and paced crawlers. |
| `WEB_LOG_MESSAGE_MAX_CHARS` | 300 | 30–3000 | lib/log-mask.ts `MESSAGE_MAX_CHARS` | A logged message is cut to this many characters. |
| `WEB_LOG_STACK_MAX_BYTES` | 2048 | 256–20480 | lib/log-mask.ts `STACK_MAX_BYTES` | A logged stack is cut to this many bytes. |
| `WEB_LOG_KEY_MAX_CHARS` | 64 | 8–640 | lib/log-mask.ts `KEY_MAX_CHARS` | A logged key is cut to this many characters. |
| `WEB_AUTO_RELOAD_IDLE_MS` | 60000 | 6000–600000 | lib/auto-reload.ts `AUTO_RELOAD_IDLE_MS` | The auto-reload waits for this long without input (rendered into the script's config). |
| `WEB_AUTO_RELOAD_RETRY_MS` | 15000 | 1500–150000 | lib/auto-reload.ts `AUTO_RELOAD_RETRY_MS` | The auto-reload tries again after this while the visitor is busy (rendered into the script's config). |
| `WEB_SEARCH_DEBOUNCE_MS` | 250 | 25–2500 | lib/motorway-search.ts `SEARCH_DEBOUNCE_MS` | The motorway search waits this long after a keystroke (rendered into the script). |
| `WEB_SW_MAX_PAGES` | 20 | 2–200 | lib/pwa.ts `SW_MAX_PAGES` | Pages the service worker keeps for offline, the oldest dropped (rendered into the worker). |
| `WEB_ISLAND_HOLD_MS` | 8000 | 800–80000 | location/island.ts `ISLAND_HOLD_MS` | The place island shows the held place after this long at the latest (rendered into its config). |
| `WEB_ISLAND_SETTLE_MS` | 10000 | 1000–100000 | location/island.ts `ISLAND_SETTLE_MS` | The place island settles after this long if the permission query never does (rendered into its config). |
| `WEB_LATE_HOLD_MAX_MS` | 6000 | 1000–60000 | lib/late-sheet.ts `LATE_HOLD_MAX_MS` | A lab page's late sheet lifts its hold after this long at the latest, loaded or not (rendered into its script). |
| `WEB_LATE_HOLD_GATE_PAGES` | 0 | 0–63 | lib/late-sheet.ts `LATE_HOLD_GATE_PAGES` | Which lab page types' late hold also waits for the page's late scripts (bounded by WEB_LATE_HOLD_MAX_MS, lifted at once on the file's error), as a sum of bits: news 1, state 2, road 4, place 8, motorway 16, station 32; 0 (the default since LCP 3, owner 2026-12-20: a station's hold waiting for the file was a phone's 1.9 s render delay, and the desk's folds now stand closed from the first paint): every type lifts on the sheet alone (rendered into the script). |
| `WEB_ISLAND_SPOT_MS` | 2000 | 200–20000 | location/island.ts `SPOT_MS` (its config) | How long the island's exact-position lookup may take in the browser (rendered into its config). |
| `WEB_CARD_REFRESH_DEPARTURES_S` | 60 | 30–600 | lib/card-hooks.ts `REFRESH_SECONDS`, `STATION_REFRESH_SECONDS` | How often an open page refreshes its departure cards by itself (the place's stations; a station's board, arrivals and nearby stops), seconds: rendered into each card's data-refresh, so every open tab asks /fragment/card this often per card. |
| `WEB_CARD_REFRESH_ROADS_S` | 120 | 30–1200 | lib/card-hooks.ts `REFRESH_SECONDS`, `STATION_REFRESH_SECONDS` | How often an open page refreshes its road event cards by itself (the Ampel, the roads, the motorways; a station's alerts), seconds (data-refresh). |
| `WEB_CARD_REFRESH_STATES_S` | 300 | 30–3000 | lib/card-hooks.ts `REFRESH_SECONDS`, `STATION_REFRESH_SECONDS` | How often an open page refreshes its state cards by itself (charging, parking, warnings; a station's lifts, platforms and surroundings), seconds (data-refresh). |
| `WEB_CARD_REFRESH_BACKOFF_STEPS` | 3 | 0–6 | lib/card-refresh.ts `REFRESH_BACKOFF_STEPS` (its script's config) | A card whose refresh failed waits its cadence doubled once per failure, at most this many times (3: up to eight times the cadence); 0: no backoff. Rendered into the refresh script's config. |
| `WEB_CARD_REFRESH_EVENT_SAMPLE` | 0.1 | 0.01–1 | lib/card-refresh.ts `REFRESH_EVENT_SAMPLE` (its script's config) | The share of automatic card refreshes the page tells the consent island (vf:card-refresh, an analytics event); a refresh by hand is always told. Rendered into the refresh script's config. |
| `WEB_STATION_CARD_MAX_AGE_S` | 60 | 6–600 | lib/card-refresh.ts `STATION_CARD_PUBLIC` (max-age) | max-age of a public station card's refresh (Cache-Control public): the edge answers the same card for every tab this long. |
| `WEB_STATION_CARD_SWR_S` | 600 | 60–6000 | lib/card-refresh.ts `STATION_CARD_PUBLIC` (stale-while-revalidate) | stale-while-revalidate of a public station card's refresh: the edge may answer the old card this long while it asks again. |
| `WEB_STATION_CARD_SIE_S` | 600 | 60–6000 | lib/card-refresh.ts `STATION_CARD_PUBLIC` (stale-if-error) | stale-if-error of a public station card's refresh: the edge may answer the old card this long while the site fails. |
| `WEB_UNAVAILABLE_RETRY_AFTER_S` | 60 | 6–600 | lib/page-answer.ts `codeOf` | Retry-After of a page's 503 when nobody can tell now what it holds: when a crawler comes back (a person's page asks again by itself). |
| `WEB_SITEMAP_RETRY_AFTER_S` | 300 | 30–3000 | lib/sitemap-held.ts `SITEMAP_RETRY_AFTER_S` | Retry-After of a sitemap file's 503 when its list could not be read and none is held. |
| `WEB_SITEMAP_EXITS_RETRY_AFTER_S` | 180 | 20–1800 | lib/sitemap-files.ts `EXITS_RETRY_AFTER_S` | Retry-After of the exits' sitemap file's 503 (its list is the longest read, asked again sooner). |
| `WEB_SITEMAP_MAX_AGE_S` | 3600 | 360–36000 | site/sitemaps.ts `SITEMAP_MAX_AGE_S` | max-age of the sitemaps (the index and every file, Cache-Control public). |
| `WEB_DISCOVERY_MAX_AGE_S` | 3600 | 360–36000 | site/discovery.ts `DISCOVERY_MAX_AGE_S` | max-age of the discovery files (robots.txt, llms.txt, the JSON cards, the news feed, the web manifest, the IndexNow key): how soon a changed robots.txt reaches the edge and the crawlers. |
| `WEB_LEGACY_REDIRECT_MAX_AGE_S` | 86400 | 8640–604800 | lib/page-answer.ts `codeOf` | max-age of a 301: an old address, an address whose page moved, or another form of a page's address. |
| `WEB_LIVE_MAP_OVERLAY_MAX_AGE_S` | 600 | 60–3600 | features/live-map/rules.ts `OVERLAY_MAX_AGE_S` | max-age of a live map's overlay for a picked area (Cache-Control private): the browser reuses it this long. |
| `WEB_MAP_LAYER_MAX_AGE_S` | 86400 | 8640–604800 | features/live-map/rules.ts `MAP_LAYER_MAX_AGE_S` | max-age of a map's base layer (an SVG of reference geometry, Cache-Control public). |
| `WEB_DEPARTURES_STEP_SIZE` | 8 | 1–15 | lib/card-more.ts `DEPARTURES_STEP_SIZE` | Departures one step of a stop's fold shows; at most WEB_DEPARTURES_STEP_PER_STOP, which each step reads. |
| `WEB_DEPARTURES_STEP_RADIUS_M` | 100 | 100–1000 | lib/card-more.ts `STEP_READ` (radius_m) | The radius a departures step reads its stop within (/v1/stop-boards radius_m; the API's least is 100). |
| `WEB_DEPARTURES_STEP_LIMIT` | 20 | 2–20 | lib/card-more.ts `STEP_READ` (limit) | Stops a departures step reads (/v1/stop-boards limit). At most 20, the API's most: it can only be lowered. |
| `WEB_DEPARTURES_STEP_PER_STOP` | 15 | 2–15 | lib/card-more.ts `STEP_READ` (per_stop) | Departures a step reads per stop (/v1/stop-boards per_stop). At most 15, the API's most: it can only be lowered. |
| `WEB_DEPARTURES_STEP_WINDOW_MIN` | 60 | 15–600 | lib/card-more.ts `STEP_READ` (duration_min) | The window a departures step reads after its cursor, minutes (/v1/stop-boards duration_min). |
| `WEB_MOTORWAY_REACH_LARGE_M` | 15000 | 1500–50000 | features/place/neighbours.ts `MOTORWAY_REACH_M` (large) | The reach a Großstadt's (100 000 people or more) motorways card reads within, m. |
| `WEB_MOTORWAY_REACH_MID_M` | 8000 | 800–50000 | features/place/neighbours.ts `MOTORWAY_REACH_M` (mid) | The reach a Mittelstadt's (20 000 people or more) motorways card reads within, m; at most WEB_MOTORWAY_REACH_LARGE_M. |
| `WEB_MOTORWAY_REACH_SMALL_M` | 3000 | 300–30000 | features/place/neighbours.ts `MOTORWAY_REACH_M` (small) | The reach any other place's motorways card reads within, m; at most WEB_MOTORWAY_REACH_MID_M. |
| `WEB_SPEED_CELL_MILLIDEG` | 20 | 2–200 | features/place/speed-read.ts `SPEED_CELL_DEG` (in thousandths) | The side of the grid cell the speed card's read is shared in, thousandths of a degree: every point of one cell asks the API once (the cache's hit rate against the read's size). |
| `WEB_SPEED_CELL_MARGIN_M` | 1400 | 140–14000 | features/place/speed-read.ts `SPEED_CELL_MARGIN_M` | What the speed cell's read adds to the card's ring, m: at least the cell's half diagonal at 47° N (checked at boot), so the read holds every point's ring. |
| `WEB_LORRY_CELL_MILLIDEG` | 50 | 5–500 | features/place/lorry-read.ts `LORRY_CELL_DEG` (in thousandths) | The side of the grid cell the lorry card's reads are shared in, thousandths of a degree. |
| `WEB_LORRY_CELL_MARGIN_M` | 3500 | 350–35000 | features/place/lorry-read.ts `LORRY_CELL_MARGIN_M` | What the lorry cell's read adds to the card's 15 km, m: at least the cell's half diagonal at 47° N (checked at boot). |
| `WEB_LORRY_CELL_LIMIT` | 50 | 5–100 | features/place/lorry-read.ts `LORRY_CELL_LIMIT` | Rows a lorry cell's read asks (/v1/parking-options limit, the API's most 100); a point whose rows it cannot prove complete is read at the point. |
| `WEB_FUEL_NEAR_RADIUS_M` | 5000 | 1000–25000 | blocks/place-fuel.ts `FUEL_NEAR_RADIUS_M` | The fuel card's first ring, m (the API's least 1000); at most WEB_FUEL_OUTER_RADIUS_M, and at most 10 000 while WEB_FUEL_STATIONS_READ is above 10 (the API's rule for a site key). |
| `WEB_FUEL_OUTER_RADIUS_M` | 10000 | 1000–25000 | blocks/place-fuel.ts `FUEL_OUTER_RADIUS_M` | The fuel card's second ring, read when the first holds no station, m; at most the 25 km of the data ruling, and at most 10 000 while WEB_FUEL_STATIONS_READ is above 10. |
| `WEB_CHARGING_CARD_RADIUS_M` | 5000 | 500–50000 | features/place/rules.ts `CHARGING_CARD_RADIUS_M` | The radius of the charging page's around cards (/v1/charging-options radius_m, the API's most 50 km). |
| `WEB_CHARGING_CARD_LIMIT` | 5 | 1–50 | features/place/rules.ts `CHARGING_CARD_LIMIT` | Points the charging page's around cards read (/v1/charging-options limit). |
| `WEB_SEARCH_SUGGEST_PER_KIND` | 4 | 1–20 | features/search/limits.ts `SUGGEST_PER_KIND` | Hits of each kind a search suggestion list shows. |
| `WEB_SEARCH_RESULTS_PER_PAGE` | 20 | 2–50 | features/search/limits.ts `RESULTS_PER_PAGE` | Hits a search results page shows. |
| `WEB_SEARCH_PLACE_SUGGEST_LIMIT` | 8 | 1–10 | features/search/limits.ts `PLACE_SUGGEST_LIMIT` | Towns a place suggestion reads and lists (/v1/places limit, the API's most 10). |
| `WEB_SEARCH_ADDRESS_SUGGEST_LIMIT` | 3 | 1–10 | features/search/limits.ts `ADDRESS_SUGGEST_LIMIT` | Addresses a place suggestion reads (/v1/addresses limit). |
| `WEB_SEARCH_DISTRICT_SUGGEST_LIMIT` | 5 | 1–10 | features/search/limits.ts `DISTRICT_SUGGEST_LIMIT` | City districts a place suggestion lists; at most WEB_SEARCH_DISTRICT_ASK_LIMIT. |
| `WEB_SEARCH_POI_SUGGEST_LIMIT` | 3 | 1–25 | features/search/limits.ts `POI_SUGGEST_LIMIT` | Points of interest a place suggestion reads (/v1/pois limit, the API's most 25). |
| `WEB_SEARCH_DISTRICT_ASK_LIMIT` | 10 | 1–10 | features/search/limits.ts `DISTRICT_ASK_LIMIT` | City districts the district read asks (/v1/places limit). At most 10, the API's most: it can only be lowered. |
| `WEB_ISLAND_SUGGEST_DEBOUNCE_MS` | 200 | 20–2000 | location/island.ts `SUGGEST_MS` (its config) | How long the place island's address field rests before it asks /fragment/suggest (rendered into its config). |
| `WEB_ISLAND_GEO_PRECISE_TIMEOUT_MS` | 15000 | 1500–60000 | location/island.ts `GEO_PRECISE_MS` (its config) | How long the browser's exact position may take when the person asked for it (the bar's button); below WEB_ISLAND_LOCATE_GIVE_UP_MS. |
| `WEB_ISLAND_GEO_COARSE_TIMEOUT_MS` | 7000 | 700–60000 | location/island.ts `GEO_COARSE_MS` (its config) | How long the browser's coarse position may take otherwise. |
| `WEB_ISLAND_GEO_MAX_AGE_MS` | 300000 | 30000–3000000 | location/island.ts `GEO_MAX_AGE_MS` (its config) | How old a coarse position the browser already holds may be. |
| `WEB_ISLAND_LOCATE_GIVE_UP_MS` | 20000 | 2000–120000 | location/island.ts `LOCATE_GIVE_UP_MS` (its config) | When the island gives up on a locating the browser never answered and says so. |
| `WEB_SID_MAX_IDS` | 40 | 4–100 | lib/sid.ts `SID_MAX_IDS` | Lorry parking sites behind one terms gate (/v1/parking-options limit, the API's most 100). |
| `WEB_MAP_STREETS_BYTES_ZOOMED` | 32000 | 3200–320000 | features/map/streets.ts `STREETS_BYTES_ZOOMED` | The most bytes the streets may add to one zoomed map's markup (the place map, a radius, a motorway's own map): page weight. |
| `WEB_MAP_STREETS_BYTES_OVERVIEW` | 24000 | 2400–240000 | features/map/streets.ts `STREETS_BYTES_OVERVIEW` | The most bytes the streets may add to one overview map's markup. |
| `WEB_AROUND_DEFAULT_KM` | 25 | 2–100 | lib/motorway-around.ts `AROUND_DEFAULT_KM` | A motorway's surroundings' radius when none is chosen, km (also the place island's, rendered into its config). Within 1 to 100, the API's radius (AROUND_MAX_KM stays the API's 100). |
| `WEB_AROUND_SLIDER_DEBOUNCE_MS` | 250 | 25–2500 | components/MotorwayPlace.astro `AROUND_SLIDER_MS` (its script's vars) | How long the radius control rests (a drag, a run of zoom steps) before the surroundings are asked once. |
| `WEB_STATION_NEAR_M` | 25000 | 2500–50000 | features/station/rules.ts `STATION_NEAR_M` | The radius a station's neighbouring stations are read within (/v1/stations radius_m, the API's most 50 km), m; the page names it in km. |
| `WEB_STATION_NEIGHBOURS` | 8 | 1–20 | features/station/rules.ts `STATION_NEIGHBOURS` | The most neighbouring stations a station page links, nearest first (GSC 2026-12-21: station pages were reached from the sitemap alone); the nearby read asks one more, the near fragment three times as many (the API's most 60). |
| `WEB_AGES_REPAINT_MS` | 30000 | 3000–300000 | lib/motorway-filter.ts `AGES_REPAINT_MS` (its scripts' config) | How often a page repaints its freshness signs' relative ages ("vor 3 Min.") in the browser. |
| `WEB_PAGER_RELOAD_MS` | 1200 | 120–12000 | lib/card-more.ts `PAGER_RELOAD_MS` (its script's config) | How long a fold whose card changed under it (a 409) says so before the page reloads. |
| `WEB_SHARED_ASSETS_KEEP_DAYS` | 14 | 2–90 | server/publish-assets.ts `keepDays` | How long the shared folder keeps the browser files of a release after another one took its place, days. |
| `WEB_SHARED_ASSETS_KEEP_RELEASES` | 3 | 1–20 | server/publish-assets.ts `keepReleases` | How many releases, those started last, keep their browser files in the shared folder whatever their age: a release that serves on after a rollout was taken back is not started again. |
| `WEB_SHARED_ASSETS_PUBLISH_MAX_MS` | 20000 | 2000–120000 | server/publish-assets.ts `publishMaxMs` | How long the step that puts a release's browser files into the shared folder may take; then the site starts without it. |
| `WEB_SHARED_ASSETS_FILE_MAX_BYTES` | 2000000 | 200000–16000000 | server/shared-assets.ts, server/publish-assets.ts `fileMaxBytes` | The largest browser file that is put into the shared folder or read from it, bytes. |
| `WEB_SHARED_ASSETS_READ_MS` | 1000 | 100–5000 | server/shared-assets.ts `readMs` | How long a request for another release's browser file waits for the shared folder. |
| `WEB_SHARED_ASSETS_READS_AT_ONCE` | 2 | 1–2 | server/shared-assets.ts `readsAtOnce` | Reads of the shared folder at once. Node reads files on four threads: at most 2, so that a folder that hangs leaves two for the site's own files. |

## The shared folder (not in the table: it is no number)

`WEB_SHARED_ASSETS_DIR` is the folder in which the instances of the site share their browser files, an absolute path
(the image has an empty one, `/srv/web-assets`, for a volume to be mounted over). Unset, an instance serves its own
files alone. Another shape of path stops the start, naming the variable; a folder that is missing, full or slow does not
([RELEASING](RELEASING.md#the-shared-folder)).

## The signing keys (not in the table: they are no numbers)

`WEB_FRAGMENT_KEY` signs the query a page puts in its card frames, and `/fragment/place-cards` answers only for a
query so signed (`packages/web/src/lib/fragment-token.ts`). Exactly 64 hex characters (32 random bytes, for example
`openssl rand -hex 32`), the same value in every replica, never logged. A value of another shape stops the start,
naming the variable; so does no value.

To rotate: set `WEB_FRAGMENT_PREVIOUS_KEY` to the key in use and `WEB_FRAGMENT_KEY` to a new one, in one change. The
pages sign with the new key, the fragment accepts both, so the pages rendered before the change keep working; remove
the previous key once `WEB_FRAGMENT_TOKEN_LIFETIME_S` has passed. A previous key without a current one stops the start.

## Fixed design values (not settings)

- `.mwk--retry { min-height: 16rem; }` (`packages/web/src/styles/motorway-page.css`): the space a motorway card asked again by the browser (`WEB_CARD_RETRY_TRIES`) keeps while it loads, so the card swapped in moves the page little. It is a stylesheet value and not a `WEB_*` setting because the site's `style-src` is nonce-only: an inline `style` attribute written from a setting would be blocked.

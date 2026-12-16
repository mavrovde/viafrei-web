# Settings

Every limit, cap, timeout, queue bound and threshold the site's server works under is a setting: an environment
variable, today's value its default. The server entry (`packages/web/src/server/entry.ts`) checks them before
anything listens and exits with code 1 and the message when one is refused; `readEnv` (`packages/web/src/lib/env.ts`) reads them all through
`readSettings` (`packages/web/src/lib/settings.ts`) and refuses to start, naming the variable, when a value is out of
its range or the values do not fit together:

- every API read deadline and attempt floor (`WEB_API_MAX_TIMEOUT_MS`, the list, page, search, live map, header
  suggest and place-question deadlines, `WEB_ESSENTIAL_MIN_ATTEMPT_MS`, `WEB_TILE_TIMEOUT_MS`, `WEB_PLACE_TIMEOUT_MS`
  and `WEB_READ_TIMEOUT_CEILING_MS`) is above `WEB_LIMITER_MIN_START_MS`: a queued read waits at most its deadline less that, so a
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
  index fit its budget, and the fuel fill's least and head waits are at most its most.


Milliseconds, seconds and bytes are as each name says. Each range is a plausible one, about a tenth to ten times the
default, narrower where a bound says so: the proof of work 10 to 20 bits, a pass at most a day and 6000 uses, a
challenge at most an hour, the trip at most 100 in at most 10 minutes, the crawler verdicts at most 7 days (verified),
a day (unverified) and an hour (unknown), the fuel card's read at most the 25 stations of the data ruling, the server's
timeouts below Node's 300 s request timeout. The table is `SETTING_SPECS`; `packages/web/test/settings.test.ts` keeps
it equal to this page.

The browser's timers (`WEB_AUTO_RELOAD_*`, `WEB_SEARCH_DEBOUNCE_MS`, `WEB_SW_MAX_PAGES`, `WEB_STAR_MAX_PAGES`,
`WEB_TILE_SHOW_BY_MS`, `WEB_LIVE_MAP_REFRESH_MS`, `WEB_ISLAND_*`, and the fill's `WEB_FUEL_FILL_MIN_MS`, `_MAX_MS`, `_RETRY_MS`) are rendered by the server into the script or its
configuration; the place island falls back to its defaults when its configuration carries none.

Not settings: the test scripts' gate thresholds (`packages/web/scripts/`: `budget.ts`, `latency.ts`,
`lighthouse-budget.ts`, `api-plan-gate.ts` and the like) are the oracles a change is measured against and stay fixed
in the scripts (`WEB_LIVE_MAX_FRACTION`, the heap load's bound, is the one made a setting, as it must hold the shares); the measurement models (`HEAP_FACTOR`,
`ENTRY_OVERHEAD_BYTES`, `DEFAULT_SEMI_SPACE_MIB`); and the page's copy and layout (counts shown, radii, title lengths).

| Variable | Default | Range | Read in (`packages/web/src/`) | What it bounds |
|-|-|-|-|-|
| `WEB_API_CARD_FAIR_SHARE` | 1 | 0–1 | api/cache.ts `API_CARD_FAIR_SHARE` (on at 1) | 1: the limiter's card lane starts first the queued card read of the page holding the fewest card permits, so a page of one card read (charging, place) does not wait out another page's burst (a station page's); 0: first in, first out, as before (the rollback). |
| `WEB_LIMITER_MIN_START_MS` | 200 | 20–2000 | api/cache.ts `LIMITER_MIN_START_MS` | A queued read waits for a permit at most its deadline less this, so a read granted in time still has this long to run (the site key's measured storage time: p50 89 ms, p90 184 ms). |
| `WEB_LIMITER_WIDE_BYPASS_MS` | 250 | 0–2000 | api/cache.ts `LIMITER_WIDE_BYPASS_MS` | How long a queued read that does not fit in the permits free (a bundle of several) at the head of the queue lets reads behind it that do fit start past it; after that no read behind it starts until it has, so the permits coming back are reserved for it. 0: strictly first in, first out (the rollback). |
| `WEB_LIMITER_LATE_START_MS` | 50 | 5–500 | api/cache.ts `LIMITER_LATE_START_MS` | A read granted late (its grant delayed past the queued wait by a stalled event loop) with this or less left of its deadline is refused unstarted and counted as `limiter`; below `WEB_LIMITER_MIN_START_MS`, so a read granted a little late still runs. |
| `WEB_BACKGROUND_MAX_IN_FLIGHT` | 1 | 1–10 | api/cache.ts `BACKGROUND_MAX_IN_FLIGHT` | Permits the held lists (sitemaps', search's) may hold at once; below VIAFREI_API_MAX_IN_FLIGHT. |
| `WEB_ESSENTIAL_RETRIES` | 2 | 0–10 | api/cache.ts `ESSENTIAL_RETRIES` | How often an essential read refused with a 429 is asked again, and the pause before attempt n (n times this). |
| `WEB_ESSENTIAL_RETRY_PAUSE_MS` | 250 | 25–2500 | api/cache.ts `ESSENTIAL_RETRY_PAUSE_MS` | Pause before essential attempt n is n times this, or the refusal's Retry-After when longer. |
| `WEB_ESSENTIAL_MIN_ATTEMPT_MS` | 250 | 25–2500 | api/cache.ts `ESSENTIAL_MIN_ATTEMPT_MS` | The least time an essential read's next attempt is given: with less left of the caller's deadline, none is made. |
| `WEB_API_CACHE_CEILING_BYTES` | 67108864 | 6710887–671088640 | api/cache.ts `DEFAULT_BUDGET_BYTES` | The most held heap a cache may have, whatever the heap limit: the fixed budget before viafrei-web#116. |
| `WEB_API_CACHE_PIN_PERCENT` | 5 | 1–25 | api/cache.ts `PIN_SHARE_PERCENT` | The share of a cache's heap budget, percent, its pinned entries (the home's national reads) may hold together; an answer past it is kept evictable. The cache's total can pass its budget by at most this cap. |
| `WEB_HOME_KEEP_AHEAD_MS` | 10000 | 1000–60000 | home/national-keeper.ts `KEEP_AHEAD_MS` | The home's national reads are asked again when their copy has this much or less of its fresh time left; the keeper looks every half of it. Below WEB_API_DEFAULT_FRESH_MS. |
| `WEB_EVICTION_LOG_INTERVAL_MS` | 60000 | 6000–600000 | api/cache.ts `EVICTION_LOG_INTERVAL_MS` | At most one eviction line a minute per cache; each counts the evictions since the last. Also the interval of the cache's answers-by-route line (WEB_API_CACHE_ROUTES_LINE). |
| `WEB_API_DEFAULT_FRESH_MS` | 30000 | 3000–300000 | api/cache.ts `DEFAULT_RULE` | An API answer is served without asking for this long (the default rule). |
| `WEB_API_DEFAULT_MAX_STALE_MS` | 600000 | 60000–6000000 | api/cache.ts `DEFAULT_RULE` | The last good copy is served this long when the API fails (the default rule). |
| `WEB_DRIVING_RULES_FRESH_MS` | 21600000 | 2160000–216000000 | api/cache.ts `SITE_CACHE_RULES` | /v1/driving-rules: served without asking for this long. |
| `WEB_DRIVING_RULES_MAX_STALE_MS` | 86400000 | 8640000–864000000 | api/cache.ts `SITE_CACHE_RULES` | /v1/driving-rules: last good copy kept this long. |
| `WEB_LOCATION_FRESH_MS` | 21600000 | 2160000–216000000 | api/cache.ts `SITE_CACHE_RULES` | /v1/location at a page's own point (reference data: town, Land, junction, zone): served without asking for this long; a visitor's own point is never kept. |
| `WEB_LOCATION_MAX_STALE_MS` | 86400000 | 8640000–864000000 | api/cache.ts `SITE_CACHE_RULES` | /v1/location at a page's own point: last good copy kept this long. |
| `WEB_STATIONS_NEAR_FRESH_MS` | 3600000 | 360000–36000000 | api/cache.ts `SITE_CACHE_RULES` | /v1/stations (the station page's stations near its point: the station register's names, points, modes and slugs, nothing live) served without asking for this long; the default rule's 30 s re-asked it on every view of a page in each language past that. |
| `WEB_STATIONS_NEAR_MAX_STALE_MS` | 21600000 | 2160000–216000000 | api/cache.ts `SITE_CACHE_RULES` | /v1/stations: last good copy kept this long. |
| `WEB_SPEED_CAMERAS_FRESH_MS` | 3600000 | 360000–36000000 | api/cache.ts `SITE_CACHE_RULES` | /v1/speed-cameras: served without asking for this long. |
| `WEB_SPEED_CAMERAS_MAX_STALE_MS` | 21600000 | 2160000–216000000 | api/cache.ts `SITE_CACHE_RULES` | /v1/speed-cameras: last good copy kept this long. |
| `WEB_PARKING_FRESH_MS` | 120000 | 12000–1200000 | api/cache.ts `SITE_CACHE_RULES` | /v1/parking-options and a motorway's parking-options (sites with their occupancy): served without asking for this long. Measured 2026-12-16: the feeds write every 2 to 5 min, a site's free count changes every 11 min at the median (every 6.7 min at the quarter). |
| `WEB_CHARGING_FRESH_MS` | 120000 | 12000–1200000 | api/cache.ts `SITE_CACHE_RULES` | /v1/charging-options and a motorway's charging (sites with their points' status): served without asking for this long. Measured 2026-12-16: the status feeds write every 1 to 16 min, 10 % of the sites change a status within an hour. |
| `WEB_CONDITIONS_FRESH_MS` | 120000 | 12000–1200000 | api/cache.ts `SITE_CACHE_RULES` | A motorway's conditions: served without asking for this long. Measured 2026-12-16: the Autobahn GmbH sweep runs every 5.3 min a road, a road's reports change hourly at the median (every 6 min at the busiest tenth). |
| `WEB_PLACE_CARDS_FRESH_MS` | 120000 | 12000–1200000 | api/cache.ts `SITE_CACHE_RULES` | /v1/place-cards (the bundled card read): served without asking for at most this long, and never past the answer's own max-age. |
| `WEB_PARKING_MAX_STALE_MS` | 600000 | 60000–6000000 | api/cache.ts `SITE_CACHE_RULES` | /v1/parking-options and a motorway's parking-options: the last good copy is served this long when the API fails. |
| `WEB_CHARGING_MAX_STALE_MS` | 600000 | 60000–6000000 | api/cache.ts `SITE_CACHE_RULES` | /v1/charging-options and a motorway's charging: the last good copy is served this long when the API fails. |
| `WEB_CONDITIONS_MAX_STALE_MS` | 600000 | 60000–6000000 | api/cache.ts `SITE_CACHE_RULES` | A motorway's conditions: the last good copy is served this long when the API fails. |
| `WEB_PLACE_CARDS_MAX_STALE_MS` | 600000 | 60000–6000000 | api/cache.ts `SITE_CACHE_RULES` | /v1/place-cards: the last good bundle, and each card's last good answer, served this long when the API fails. |
| `WEB_PLACE_CARDS_BARE_FRESH_MS` | 30000 | 3000–300000 | api/cache.ts `SITE_CACHE_RULES` | /v1/place-cards answered no-store with a card that answered (one unversioned card makes the API say no-store): kept this long, as each card's single read was before. |
| `WEB_SITE_LISTS_FRESH_MS` | 3600000 | 360000–36000000 | api/cache.ts `SITE_CACHE_RULES` | A motorway's car parks (OpenStreetMap's sites along the road, no live field): served without asking for this long. The list of sites changes rarely; the occupancy is in the parking options. |
| `WEB_SITE_LISTS_MAX_STALE_MS` | 21600000 | 2160000–216000000 | api/cache.ts `SITE_CACHE_RULES` | A motorway's car parks: the last good copy is served this long when the API fails. |
| `WEB_CARD_RETRY` | 1 | 0–1 | lib/motorway-retry-href.ts `CARD_RETRY_ON` | 1: a motorway card (parking, charging) whose read failed with no copy held carries its fragment's address and the browser asks it again (`lib/motorway-retry.ts`); crawlers and clients without script read the error as before. 0: off, the card as before (the rollback). |
| `WEB_CARD_RETRY_FIRST_WAIT_MS` | 1500 | 250–10000 | lib/motorway-retry-href.ts `CARD_RETRY_WAITS_MS` (the first) | The browser's wait before its first ask of a failed motorway card, from the script's start. |
| `WEB_CARD_RETRY_TRIES` | 2 | 1–3 | lib/motorway-retry-href.ts `CARD_RETRY_WAITS_MS` (how many) | How often the browser asks a failed motorway card at most, a page view; a 4xx answer ends the asks at once. |
| `WEB_CARD_RETRY_BACKOFF_PERCENT` | 250 | 100–500 | lib/motorway-retry-href.ts `CARD_RETRY_WAITS_MS` (each after the first) | Each wait after the first is the one before times this, percent (1500 ms then 3750 ms by default). |
| `WEB_CARD_RETRY_TIMEOUT_MS` | 2000 | 200–20000 | pages/fragment/motorway-card.ts `CARD_RETRY_TIMEOUT_MS` | The fragment's read deadline (its page's reads, through the site cache and limiter), within the request's own page budget. |
| `WEB_API_CACHE_ROUTES_LINE` | 1 | 0–1 | api/cache.ts `ROUTES_LINE_ON` | 1: a named API cache writes its answers by route, held entries and bytes and the process's heap use (`api_cache_routes`) at most every WEB_EVICTION_LOG_INTERVAL_MS. 0: no such line. |
| `WEB_READ_TIMEOUT_CEILING_MS` | 2000 | 200–20000 | lib/env.ts `MAX_TILE_TIMEOUT_MS`, `MAX_PLACE_TIMEOUT_MS` | The most WEB_TILE_TIMEOUT_MS and WEB_PLACE_TIMEOUT_MS may say (#1166: the edge proxy outlasts it by far); their default when unset, if lower than 2 s. |
| `WEB_API_MAX_TIMEOUT_MS` | 2000 | 200–20000 | api/client.ts `API_MAX_TIMEOUT_MS` | The site's two-second ceiling (#1166), the API's own hard deadline as well. |
| `WEB_HEAP_SHARE_API` | 0.16 | 0.016–1 | lib/heap-budget.ts `HEAP_SHARES.api` | The site API cache's share of the old space. |
| `WEB_HEAP_SHARE_SEARCH` | 0.06 | 0.006–1 | lib/heap-budget.ts `HEAP_SHARES.search` | The search's held lists' share of the old space. |
| `WEB_HEAP_SHARE_SITEMAP` | 0.06 | 0.006–1 | lib/heap-budget.ts `HEAP_SHARES.sitemap` | The sitemaps' held lists' share of the old space. |
| `WEB_HEAP_HEADROOM_FRACTION` | 0.6 | 0.06–0.9 | lib/heap-budget.ts `HEAP_HEADROOM_FRACTION` | The least part of the old space the stores together leave to everything else. |
| `WEB_POD_MEMORY_HEADROOM_FRACTION` | 0.3 | 0.03–0.9 | lib/heap-budget.ts `POD_MEMORY_HEADROOM` | With an explicit --max-old-space-size and a container memory limit, the part of the limit the whole V8 heap (old space and young generation) must leave free: refused at start otherwise. |
| `WEB_LIVE_MAX_FRACTION` | 0.8 | 0.08–1 | scripts/place-heap-load.ts `LIVE_MAX_FRACTION` | The most of the old space the heap may hold after a full collection, every store full. |
| `WEB_SEARCH_HELD_TIMEOUT_MS` | 8000 | 800–80000 | blocks/site-search.ts `SEARCH_HELD_TIMEOUT_MS` | A held list's own read deadline: the station list is ~8,500 records; the page never waits this long (`within`). |
| `WEB_SEARCH_SUGGEST_DEADLINE_MS` | 250 | 25–2500 | blocks/site-search.ts `SEARCH_SUGGEST_DEADLINE_MS` | The digest's deadlines per kind: a suggestion list 250 ms, a results page 1 200 ms. |
| `WEB_SEARCH_RESULTS_DEADLINE_MS` | 1200 | 120–12000 | blocks/site-search.ts `SEARCH_RESULTS_DEADLINE_MS` | How long the results page waits for its reads. |
| `WEB_SEARCH_HELD_FRESH_MS` | 3600000 | 360000–36000000 | blocks/site-search.ts `SEARCH_HELD_RULE` | The search's held lists: asked at most this often. |
| `WEB_SEARCH_HELD_MAX_STALE_MS` | 86400000 | 8640000–864000000 | blocks/site-search.ts `SEARCH_HELD_RULE` | The search's held lists: the last good list kept this long. |
| `WEB_SITEMAP_API_TIMEOUT_MS` | 8000 | 800–80000 | lib/sitemap-api.ts `SITEMAP_API_TIMEOUT_MS` | The digest's lists were read with 8 s (`INDEX_TIMEOUT_MS`); the API's are given the same. |
| `WEB_CATALOGUE_FRESH_MS` | 10800000 | 1080000–108000000 | lib/sitemap-api.ts `CATALOGUE_RULE` | The sitemaps' catalogues: asked at most this often. |
| `WEB_CATALOGUE_MAX_STALE_MS` | 86400000 | 8640000–864000000 | lib/sitemap-api.ts `CATALOGUE_RULE` | The sitemaps' catalogues: the last good list kept this long. |
| `WEB_CATALOGUE_PAGE_LIMIT` | 50000 | 5000–500000 | lib/sitemap-api.ts `CATALOGUE_PAGE_LIMIT` | The most the API gives in one page, and the most pages followed (a cursor that never ends is no list). |
| `WEB_CATALOGUE_MAX_PAGES` | 20 | 2–200 | lib/sitemap-api.ts `CATALOGUE_MAX_PAGES` | The most catalogue pages one list reads. |
| `WEB_SITEMAP_PLACES_INDEX_TIMEOUT_MS` | 8000 | 800–80000 | pages/sitemap-places.xml.ts `INDEX_TIMEOUT_MS` | The digest's index can take longer than one tile: it lists every town. |
| `WEB_PAGE_HELD_MAX_BYTES` | 8388608 | 838861–83886080 | lib/page-held.ts `PAGE_HELD_MAX_BYTES` | Held crawler pages, gzip, in all. |
| `WEB_PAGE_HELD_ENTRY_MAX_BYTES` | 1048576 | 104858–10485760 | lib/page-held.ts `PAGE_HELD_ENTRY_MAX_BYTES` | One held crawler page, gzip, at most. |
| `WEB_SITEMAP_HELD_MAX` | 2000 | 200–20000 | lib/sitemap-held.ts `SITEMAP_HELD_MAX` | Bound of the held bodies: every sitemap address of every language and part, with room to spare. |
| `WEB_SITEMAP_HELD_MAX_BYTES` | 4194304 | 419431–41943040 | lib/sitemap-held.ts `SITEMAP_HELD_MAX_BYTES` | Held sitemap bodies, gzip, in all. |
| `WEB_SITEMAP_HELD_ENTRY_MAX_BYTES` | 1048576 | 104858–10485760 | lib/sitemap-held.ts `SITEMAP_HELD_ENTRY_MAX_BYTES` | One held sitemap body, gzip, at most. |
| `WEB_SITEMAP_WARM_READY_MS` | 30000 | 3000–120000 | lib/sitemap-warm.ts `SITEMAP_WARM_READY_MS` | The longest a fresh process answers `/healthz` 503 while it builds the de and en sitemap files from the API's lists (the boot warm-up); past it the process is ready anyway and logs `sitemap_warm_timeout`. |
| `WEB_PAGE_BUDGET_MS` | 2000 | 200–20000 | lib/page-budget.ts `PAGE_BUDGET_MS` | A person's page budget. |
| `WEB_CRAWLER_PAGE_BUDGET_MS` | 8000 | 800–80000 | lib/page-budget.ts `CRAWLER_PAGE_BUDGET_MS` | A verified crawler's page budget. |
| `WEB_PLACE_PAGE_BUDGET_MS` | 2000 | 200–20000 | lib/place-page.ts `PLACE_PAGE_BUDGET_MS` | A place page's budget. |
| `WEB_PLACE_PAGE_CARDS_MS` | 1200 | 120–12000 | lib/place-page.ts `PLACE_PAGE_CARDS_MS` | How long a place page's first render waits for its cards before it renders them as loading (#1166). |
| `WEB_PLACE_INDEX_RESERVE_MS` | 400 | 40–4000 | lib/place-page.ts `PLACE_INDEX_RESERVE_MS` | The part of the budget kept for the name index when the cards are late (the digest holds it in memory: no pool). |
| `WEB_PLACE_CARDS_BUNDLE` | 1 | 0–1 | blocks/place-cards.ts `PLACE_CARDS_BUNDLE` (on at 1) | 1: the place, charging and station pages read their cards in one bundled read (`listPlaceCards`, viafrei-api 2.9.0 or later); 0: one read per card, as before (the rollback, no release needed, and the setting for an API older than 2.9.0). |
| `WEB_CARDS_MIN_MS` | 250 | 25–2500 | lib/place-first.ts `CARDS_MIN_MS` | The least time the cards get, ms: a warm digest answers in well under 10. |
| `WEB_PANEL_DEADLINE_MS` | 500 | 50–5000 | lib/fill.ts `PANEL_DEADLINE_MS` | A page panel's read deadline. |
| `WEB_SEARCH_PAGE_TIMEOUT_MS` | 1500 | 150–15000 | lib/search-page.ts `SEARCH_PAGE_TIMEOUT_MS` | The search page's read deadline. |
| `WEB_HEADER_SUGGEST_TIMEOUT_MS` | 300 | 30–3000 | lib/header-suggest.ts `HEADER_SUGGEST_TIMEOUT_MS` | The header suggestions' read deadline. |
| `WEB_SPOT_TIMEOUT_MS` | 1500 | 150–15000 | lib/spot.ts `SPOT_TIMEOUT_MS` | Under the island's 2 s, with the digest's own deadlines (connect 500 ms, statement 800 ms) inside it. |
| `WEB_SID_DEADLINE_MS` | 2000 | 200–20000 | lib/sid.ts `SID_DEADLINE_MS` | The visitor waits at most this long (owner 2026-10-26, the two-second ceiling). |
| `WEB_PLACE_ASKS_SSR_MS` | 400 | 40–4000 | lib/place-asks.ts `PLACE_ASKS_SSR_MS` | How long a first render waits for a place's answers, ms; the background fill waits longer. |
| `WEB_PLACE_ASKS_FILL_MS` | 2500 | 250–25000 | lib/place-asks.ts `PLACE_ASKS_FILL_MS` | How long the place questions' fill waits. |
| `WEB_LIVE_MAP_READ_MS` | 600 | 60–6000 | blocks/live-map.ts `LIVE_MAP_READ_MS` | How long a Land page waits for the live map's reads before it draws the base map instead (the main app's `LIVE_MAP_READ_MS`). |
| `WEB_AROUND_LIST_MAX` | 30 | 3–300 | blocks/motorway-around.ts `AROUND_LIST_MAX` | At most this many items in a motorway's around list (the count line counts every one). |
| `WEB_AROUND_MIN_MS` | 250 | 25–2500 | lib/motorway-around.ts `AROUND_MIN_MS` | The least time worth reading a motorway's surroundings. |
| `WEB_PLACE_BUSY_REFILL_MS` | 2000 | 200–20000 | lib/fragment-route.ts `PLACE_BUSY_REFILL_MS` | #1184: how long the placeholder of a refused fill waits before it asks again (the filler's own floor). |
| `WEB_FRAGMENT_MAX_BODY_BYTES` | 512 | 52–5120 | lib/fragment-route.ts `MAX_BODY` | The largest fragment request body. |
| `WEB_SID_MAX_BODY_BYTES` | 2048 | 205–20480 | lib/sid.ts `MAX_BODY` | The largest SID request body. |
| `WEB_FUEL_REFRESH_BG_MS` | 1500 | 150–15000 | lib/fuel-refresh.ts `FUEL_REFRESH_BG_MS` | How long a background request (the island's POST) waits for it: just over viafrei-api's own 1 200 ms deadline for the source. |
| `WEB_FUEL_FILL_MIN_MS` | 2000 | 200–20000 | lib/fuel-refresh.ts `FUEL_FILL_MIN_MS` | The fuel fill's least wait. |
| `WEB_FUEL_FILL_MAX_MS` | 300000 | 30000–3000000 | lib/fuel-refresh.ts `FUEL_FILL_MAX_MS` | The longest wait between two re-reads of a pending card, ms. |
| `WEB_FUEL_FILL_HEAD_MAX_MS` | 60000 | 6000–600000 | lib/fuel-refresh.ts `FUEL_FILL_HEAD_MAX_MS` | The head's back-off ceiling: one key spacing, within which the head's own request is sent. |
| `WEB_FUEL_FILL_RETRY_MS` | 30000 | 3000–300000 | lib/fuel-refresh.ts `FUEL_FILL_RETRY_MS` | Our own process unreachable or answering 5xx (a restart): the re-read waits this long. |
| `WEB_FUEL_FILL_MARGIN_MS` | 1500 | 150–15000 | lib/fuel-refresh.ts `FUEL_FILL_MARGIN_MS` | Added to the queue's ETA: the request's own time to be sent and stored. |
| `WEB_GEOIP_RECHECK_MS` | 3600000 | 360000–36000000 | location/geoip.ts `GEOIP_RECHECK_MS` | How often the shared reader looks whether the monthly refresh replaced the file (a rename keeps the old inode open). |
| `WEB_TRY_IT_MAX_AGE_MS` | 86400000 | 8640000–864000000 | lib/try-it.ts `TRY_IT_MAX_AGE_MS` | The page's own ceiling (#992 "no example answer older than 24 h"); the MCP side's is far shorter. |
| `WEB_TRY_IT_MAX_BYTES` | 64000 | 6400–640000 | lib/try-it.ts `TRY_IT_MAX_BYTES` | The largest result the page prints; a bigger one is not shown rather than cut (a cut JSON is not a response). |
| `WEB_CRAWLER_VERIFIED_TTL_MS` | 86400000 | 8640000–604800000 | overload/crawler-verify.ts `VERIFIED_TTL_MS` | A verified crawler's verdict is kept this long. |
| `WEB_CRAWLER_UNVERIFIED_TTL_MS` | 3600000 | 360000–86400000 | overload/crawler-verify.ts `UNVERIFIED_TTL_MS` | A refused crawler claim's verdict is kept this long. |
| `WEB_CRAWLER_UNKNOWN_TTL_MS` | 60000 | 6000–3600000 | overload/crawler-verify.ts `UNKNOWN_TTL_MS` | An undecided verdict (lookup failed) is kept this long. |
| `WEB_CRAWLER_VERDICT_MAX` | 50000 | 5000–500000 | overload/crawler-verify.ts `VERDICT_MAX` | Crawler verdicts kept, count. |
| `WEB_CRAWLER_LOOKUP_TIMEOUT_MS` | 500 | 50–5000 | overload/crawler-verify.ts `LOOKUP_TIMEOUT_MS` | A crawler's DNS lookup deadline. |
| `WEB_CRAWLER_RANGES_REFRESH_MS` | 86400000 | 8640000–864000000 | overload/crawler-verify.ts `RANGES_REFRESH_MS` | A range file is fetched at most once a day; a failed fetch is tried again after an hour. |
| `WEB_CRAWLER_RANGES_RETRY_MS` | 3600000 | 360000–36000000 | overload/crawler-verify.ts `RANGES_RETRY_MS` | A failed ranges read is asked again after this. |
| `WEB_TRIP_WINDOW_MS` | 10000 | 1000–600000 | overload/trip.ts `TRIP_WINDOW_MS` | How long one client's count runs. |
| `WEB_TRIP_LIMIT` | 4 | 1–100 | overload/trip.ts `TRIP_LIMIT` | Requests one client may make in a trip window under pressure. |
| `WEB_TRIP_MAX_CLIENTS` | 20000 | 2000–200000 | overload/trip.ts `TRIP_MAX_CLIENTS` | The most clients counted at once; past it the oldest count is dropped. |
| `WEB_TRIP_FLUSH_MS` | 3600000 | 360000–36000000 | overload/trip.ts `TRIP_FLUSH_MS` | How often the counts are written: hourly aggregates only (#1184 P9). |
| `WEB_PRESSURE_MIN_INTERVAL_MS` | 1000 | 100–10000 | overload/pressure.ts `PRESSURE_MIN_INTERVAL_MS` | The pressure reading is taken at most this often. |
| `WEB_PRESSURE_TIMEOUT_MS` | 250 | 25–2500 | overload/pressure.ts `PRESSURE_TIMEOUT_MS` | The pressure reading's deadline. |
| `WEB_PASS_MAX_AGE_S` | 43200 | 4320–86400 | overload/pass.ts `PASS_MAX_AGE_S` | P3: the most a pass is accepted after its signed issue time — twelve hours. |
| `WEB_PASS_MAX_USES` | 600 | 60–6000 | overload/pass.ts `PASS_MAX_USES` | P5: how many pages one pass may carry while the overload lasts; a person reads far fewer in twelve hours. |
| `WEB_CHALLENGE_TTL_S` | 600 | 60–3600 | overload/pass.ts `CHALLENGE_TTL_S` | How long a challenge may be solved after it was issued. |
| `WEB_POW_BITS` | 12 | 10–20 | overload/pass.ts `POW_BITS` | The challenge's proof-of-work difficulty, bits. |
| `WEB_PASS_MEMORY_MAX` | 50000 | 5000–500000 | overload/pass.ts `PASS_MEMORY_MAX` | Bounds of the two in-memory maps (P5, P9's bound). |
| `WEB_CHALLENGE_RETRY_AFTER_S` | 60 | 6–600 | overload/challenge.ts `RETRY_AFTER_S` | The challenge page's Retry-After. |
| `WEB_CHALLENGE_GUARD_S` | 30 | 3–300 | overload/challenge.ts `GUARD_S` | How long after the challenge's server second its reload guard still stops the page (#1205): the reload right after the answer, never a later visit. Handed to the script as `data-guard`. |
| `VIAFREI_API_MAX_IN_FLIGHT` | 4 | 1–40 | api/cache.ts `API_MAX_IN_FLIGHT` (default), `maxInFlightOf` | API permits in flight across the site's caches (a bundled card read holds WEB_PLACE_CARDS_BUNDLE_PERMITS, any other read 1): the site key's share of the API's admission. |
| `WEB_PLACE_CARDS_BUNDLE_PERMITS` | 4 | 1–40 | blocks/place-cards.ts `PLACE_CARDS_BUNDLE_PERMITS` | The API permits one bundled card read (`listPlaceCards`) holds of the site key's VIAFREI_API_MAX_IN_FLIGHT; it must equal the API's effective `admission.cards_inflight` (when that is 0, half the key's per-key in-flight cap). The default 4 mirrors prod's per-key cap 8 with cards_inflight 0 (half of 8); the API's own default per-key cap, 4, would give 2. The API takes the permits one by one up to that number, so the site's count is a safe upper bound. At most VIAFREI_API_MAX_IN_FLIGHT; equal to it is valid but slow, so keep VIAFREI_API_MAX_IN_FLIGHT at least twice it. |
| `WEB_TILE_TIMEOUT_MS` | 2000 | 200–20000 | lib/env.ts `readEnv` (`tileTimeoutMs`) | A tile's read deadline; at most WEB_READ_TIMEOUT_CEILING_MS (#1166). |
| `WEB_PLACE_TIMEOUT_MS` | 2000 | 200–20000 | lib/env.ts `readEnv` (`placeTimeoutMs`) | A place read's deadline; at most WEB_READ_TIMEOUT_CEILING_MS (#1166). |
| `WEB_UPSTREAM_IDLE_MS` | 90000 | 9000–280000 | server/entry.ts (checked against the keep-alive) | What the proxy in front keeps an idle upstream connection for; the keep-alive must outlast it (`@viafrei/design/http-idle`). |
| `WEB_KEEP_ALIVE_TIMEOUT_MS` | 120000 | 12000–290000 | server/entry.ts `withIdleTimeouts` | How long the server keeps an idle keep-alive connection: above WEB_UPSTREAM_IDLE_MS. |
| `WEB_HEADERS_TIMEOUT_MS` | 125000 | 12500–299000 | server/entry.ts `withIdleTimeouts` | How long the server waits for a request's headers: above the keep-alive, below Node's 300 s requestTimeout. |
| `WEB_SEARCH_STORE_CEILING_BYTES` | 25165824 | 2516583–251658240 | blocks/site-search.ts `SEARCH_API_BUDGET_BYTES` (ceiling) | The most held heap the search's store may have, whatever its share. |
| `WEB_SITEMAP_STORE_CEILING_BYTES` | 25165824 | 2516583–251658240 | lib/sitemap-api.ts `SITEMAP_API_BUDGET_BYTES` (ceiling) | The most held heap the sitemaps' store may have, whatever its share. |
| `WEB_NEWS_PAGE_LIMIT` | 100 | 10–1000 | blocks/news-traffic.ts `NEWS_PAGE_LIMIT` | Closures asked per page of the news read. |
| `WEB_NEWS_MAX_PAGES` | 3 | 1–30 | blocks/news-traffic.ts `NEWS_MAX_PAGES` | Pages of the news read at most. |
| `WEB_ROAD_SITUATIONS_READ` | 200 | 20–200 | blocks/road-page.ts `ROAD_SITUATIONS_READ` | Rows a road page reads (listRoadSituations limit), newest first: 200, the API's most, so the page lists every reading it holds (2026-12-15; 40 before). |
| `WEB_MOTORWAY_INDEX_SUMMARY_ROADS` | 6 | 1–30 | blocks/motorway-index.ts `SUMMARY_ROADS_MAX` | Motorways the index's summary names per line, the rest as +N (the main app's SUMMARY_ROADS_MAX). |
| `WEB_MOTORWAY_INDEX_DESCRIPTION_MAX` | 158 | 80–300 | blocks/motorway-index.ts `INDEX_DESCRIPTION_MAX` | The longest description the index's summary writes (the main app's SEO_DESCRIPTION_MAX); a longer one leaves the catalogue's. |
| `WEB_MOTORWAY_PAGER_PAGES_MAX` | 10 | 1–99 | blocks/motorway-pager.ts `MOTORWAY_PAGER_PAGES_MAX` | The most pages of a motorway's conditions the whole list reads by the API's cursor (a card's `?<card>=N`, its fold's steps, a stretch, a search), the later ones asked ahead (`WEB_MOTORWAY_CONDITIONS_CONCURRENCY`). |
| `WEB_MOTORWAY_CONDITIONS_LIMIT` | 100 | 10–100 | blocks/motorway-pager.ts `MOTORWAY_CONDITIONS_LIMIT` | Situations per page of a motorway's whole list (the API's `limit`, at most 100). |
| `WEB_MOTORWAY_WHOLE_LIST_BUDGET_MS` | 8000 | 2000–9000 | blocks/motorway-pager.ts `MOTORWAY_WHOLE_LIST_BUDGET_MS` | Deadline of a motorway's whole list of conditions (`?<card>=N`, the fold's steps, a stretch, a search), measured from the start of the page's read; the later pages get what is left of it, not of the page budget, so an opened card lists what it counts. At most 9 s, so the whole page stays under the landing's 12 s proxy timeout. |
| `WEB_MOTORWAY_CONDITIONS_FIRST_LIMIT` | 20 | 10–100 | blocks/motorway-pager.ts `MOTORWAY_CONDITIONS_FIRST_LIMIT` | Situations the road page and an exit page ask in their one conditions read (web 0.12.8's 20); each card links its whole list (`?<card>=99`). |
| `WEB_MOTORWAY_CONDITIONS_CONCURRENCY` | 4 | 1–10 | blocks/motorway-pager.ts `MOTORWAY_CONDITIONS_CONCURRENCY` | Later pages of a motorway's conditions a page asks at once, ahead of the cursor chain, as far as the answer's counts reach (web 0.12.10: read one after another, 429 ms each, they doubled the motorway pages' p90); each is taken only when the chain names its cursor, all within the request's deadline; 1 reads them one after another. |
| `WEB_STATION_BOARD_ROWS` | 40 | 4–40 | blocks/station-page.ts `STATION_BOARD_ROWS` | Departures (and arrivals) a station page's board asks: 40, the API's most and 0.11.7's BOARD_MAX_ROWS, so the board holds the hour whole and its fold every row its summary counts. |
| `WEB_STATION_PARKING_ROWS` | 100 | 10–100 | blocks/station-page.ts `STATION_PARKING_LIMIT` | Parking sites a station page asks of `/v1/parking-options` within its 500 m ring (its `limit`): 100, the API's most, so the parking half lists every one, the first three open and the rest in a fold (review of #200; was a read of 5 and a list of 3). |
| `WEB_STATION_BOARD_STEPS` | 10 | 1–100 | blocks/station-board-more.ts `STATION_BOARD_STEPS` | Folds a station board's window past its first read opens, one on-demand read of `WEB_STATION_BOARD_ROWS` each (`/fragment/more?card=board`, 2026-12-15): 10, so a window of up to 440 rows lists every one; past it the rest is counted. |
| `WEB_MOTORWAY_SPEED_ROWS` | 200 | 20–200 | blocks/motorway-page.ts `MOTORWAY_SPEED_ROWS` | Locations of each block (official, OpenStreetMap) a motorway page asks of `/v1/motorways/{road}/speed-cameras` (its `limit`): 200, the API's most, so the card lists every one; a corridor holding more says how many are not listed (review of #200, no "+N"). |
| `WEB_DEPARTURES_STEPS_PER_REQUEST` | 6 | 1–24 | lib/card-more.ts `DEPARTURES_STEPS_PER_REQUEST` | Steps a place page opens server-side in ONE request for a no-script `?stop=<id>&departures=N` (each one API read, inside the request's deadline): 6, the digest's; a step past it is opened by its own request (security review of #200: one request never amplifies into `WEB_DEPARTURES_STEPS_MAX` reads). |
| `WEB_DEPARTURES_STEPS_MAX` | 24 | 3–99 | lib/card-more.ts `DEPARTURES_STEPS_MAX` | Steps a stop's departures fold opens, one on-demand read each (`/fragment/more?card=departures`): 24 (6 before, 2026-12-15), about a day of a busy stop at 8 a step; past it the line names the time shown up to. |
| `WEB_FOLD_CARD_ROWS` | 5 | 1–50 | blocks/common.ts `FOLD_CARD_ROWS` | The most list rows a long data card (a place's roads, warnings, speed limits, neighbours; a station's around, connections) shows open on a desktop: a card listing more folds whole, its lead the summary, rows and credits in one closed fold (FS1–FS4); fuel never (FS5); open on a phone. |
| `WEB_FOLD_CREDIT_LINES` | 10 | 1–100 | blocks/common.ts `FOLD_CREDIT_LINES` | The most credit lines a card shows open (owner 2026-12-11, "Fold everything needed"): a card whose credit block holds more folds whole, its data and its credit lines in one closed `<details>` (FS1–FS4 of data-steward ruling FS-2026-11-06), its summary the card's lead and every publisher's name (FS3); a card crediting Tankerkönig never folds (FS5). 10: on the prod-sized data only the home's motorway block (14 lines, 13 publishers) is over it; the longest card after it holds 9 (the road page's parking card). |
| `WEB_STATION_ALERTS_SHOWN` | 12 | 1–12 | blocks/place-alerts.ts `STATION_ALERTS_SHOWN` | The most service alerts the stops card lists under "Alle Meldungen (N)": every alert the answer carries up to this (the API reads at most 12); N is the API's `alertsTotal`, and only its part past the alerts listed is named as "Weitere Meldungen: n". |
| `WEB_SHARING_SHOWN` | 3 | 1–20 | blocks/place-sharing.ts `SHARING_SHOWN` | The most bike-share stations with a bike the stops card's sharing block lists, nearest first (0.11.7's `SHARING_CARD_ROWS`). |
| `WEB_ALERT_HEADLINE_SHORT` | 90 | 20–500 | blocks/place-alerts.ts `ALERT_SHORT` | The characters of a German alert headline the stops card's first-alert note shows before it is cut at a word (0.11.7's `ALERT_SHORT`: one line on a phone). |
| `WEB_ALERT_HEADLINE_FULL` | 280 | 28–2000 | blocks/place-alerts.ts `ALERT_FULL` | The characters of a German alert headline the "Alle Meldungen" list shows before it is cut at a word (0.11.7's `ALERT_FULL`: three lines on a phone). |
| `WEB_MOTORWAY_CARD_PAGE_SIZE` | 12 | 4–60 | blocks/motorway-card-pager.ts `MOTORWAY_CARD_PAGE_SIZE` | Rows a motorway card shows before its pager fold (#1061, the digest's ui.card_page_size), and the rows each step of the fold loads. |
| `WEB_MOTORWAY_INDEX_SEARCH_MAX` | 40 | 12–80 | blocks/motorway-index.ts `INDEX_SEARCH_MAX` | The longest query the motorway index's form takes and reads (the main app's INDEX_SEARCH_MAX). |
| `WEB_MOTORWAY_FUEL_MAX` | 10 | 1–25 | blocks/motorway-fuel.ts `MOTORWAY_FUEL_MAX` | Stations a motorway's fuel layer shows, in the API's order (the main app's MOTORWAY_FUEL_MAX, the n of its disclosure); at most the data ruling's 25. |
| `WEB_FUEL_STATIONS_READ` | 25 | 3–25 | blocks/place-fuel.ts `FUEL_STATIONS_READ` | Stations the fuel card reads, nearest first; at most 25, the data ruling's bound, at least the 3 it shows. |
| `WEB_FUEL_STALE_AFTER_S` | 3600 | 360–36000 | blocks/fuel-board.ts `FUEL_STALE_AFTER_S` | A fuel price older than this is no longer fresh: the fuel board dates its row as older and its pill as stale (the digest's fuel stale-after). |
| `WEB_STAR_MAX_PAGES` | 12 | 2–120 | lib/star.ts `STAR_MAX_PAGES` | Starred pages a browser keeps, the oldest dropped (rendered into the script). |
| `WEB_INTL_FORMATS_MAX` | 512 | 52–5120 | lib/intl-formats.ts `INTL_FORMATS_MAX` | Intl formatters kept at once. |
| `WEB_FUEL_FILL_POLLS_SEEN` | 1000 | 100–10000 | lib/fuel-refresh.ts `FUEL_FILL_POLLS_SEEN` | The highest poll count a fill's counter carries. |
| `WEB_ANSWER_FRESH_MS` | 1200000 | 120000–12000000 | lib/ask.ts `ANSWER_FRESH_MS` | An AI answer younger than this is shown as fresh. |
| `WEB_EXAMPLES_INTERVAL_MS` | 900000 | 90000–9000000 | lib/site-examples.ts `EXAMPLES_INTERVAL_MS` | The site asks viafrei-mcp its example questions this often, one session per pass, one question after another. |
| `WEB_EXAMPLES_FIRST_DELAY_MS` | 30000 | 3000–300000 | lib/site-examples.ts `EXAMPLES_FIRST_DELAY_MS` | The first pass starts this long after the first page that shows an example, so a start does not ask at once. |
| `WEB_EXAMPLES_CALL_TIMEOUT_MS` | 20000 | 2000–200000 | lib/site-examples.ts `EXAMPLES_CALL_TIMEOUT_MS` | Each request of a pass (the handshake, each tools/call, the session's end) may take this long. |
| `WEB_EXAMPLES_MAX_AGE_MS` | 2100000 | 210000–21000000 | lib/site-examples.ts `EXAMPLES_MAX_AGE_MS` | An example answer older than this is no longer served (two passes missed, and five minutes): the card shows its error state, never an old answer as live. |
| `WEB_EXAMPLE_MAX_AGE_MS` | 86400000 | 8640000–864000000 | lib/ask.ts `EXAMPLE_MAX_AGE_MS` | An example card older than this is not shown. |
| `WEB_DEGRADED_REFRESH_S` | 5 | 1–50 | lib/degraded.ts `DEGRADED_REFRESH_S` | A degraded page's first refresh; doubled per step up to WEB_DEGRADED_REFRESH_MAX_S. |
| `WEB_DEGRADED_REFRESH_MAX_S` | 60 | 6–600 | lib/degraded.ts `DEGRADED_REFRESH_MAX_S` | A degraded page's longest refresh. |
| `WEB_HOME_REFRESH_S` | 1200 | 120–12000 | site/pages.ts `HOME_REFRESH_S` | The home reloads after this long (owner 2026-10-03: 20 min). |
| `WEB_NATIONAL_CADENCE_S` | 60 | 6–600 | home/national.ts `CADENCE_S` | The national figures' stated refresh cadence. |
| `WEB_TILE_SHOW_BY_MS` | 1500 | 150–15000 | lib/fill.ts `TILE_SHOW_BY_MS` | A tile says its error once the visitor has looked at loading this long (rendered into the script). |
| `WEB_LIVE_MAP_REFRESH_MS` | 120000 | 12000–1200000 | lib/live-map.ts `LIVE_MAP_REFRESH_MS` | The live map reloads its layer this often while visible (rendered into the script). |
| `WEB_SEO_CRAWL_DELAY_S` | 10 | 1–100 | site/discovery.ts `SEO_CRAWL_DELAY_S` | robots.txt Crawl-delay for the SEO tools and paced crawlers. |
| `WEB_LOG_MESSAGE_MAX_CHARS` | 300 | 30–3000 | lib/log-mask.ts `MESSAGE_MAX_CHARS` | A logged message is cut to this many characters. |
| `WEB_LOG_STACK_MAX_BYTES` | 2048 | 205–20480 | lib/log-mask.ts `STACK_MAX_BYTES` | A logged stack is cut to this many bytes. |
| `WEB_LOG_KEY_MAX_CHARS` | 64 | 7–640 | lib/log-mask.ts `KEY_MAX_CHARS` | A logged key is cut to this many characters. |
| `WEB_AUTO_RELOAD_IDLE_MS` | 60000 | 6000–600000 | lib/auto-reload.ts `AUTO_RELOAD_IDLE_MS` | The auto-reload waits for this long without input (rendered into the script's config). |
| `WEB_AUTO_RELOAD_RETRY_MS` | 15000 | 1500–150000 | lib/auto-reload.ts `AUTO_RELOAD_RETRY_MS` | The auto-reload tries again after this while the visitor is busy (rendered into the script's config). |
| `WEB_SEARCH_DEBOUNCE_MS` | 250 | 25–2500 | lib/motorway-search.ts `SEARCH_DEBOUNCE_MS` | The motorway search waits this long after a keystroke (rendered into the script). |
| `WEB_SW_MAX_PAGES` | 20 | 2–200 | lib/pwa.ts `SW_MAX_PAGES` | Pages the service worker keeps for offline, the oldest dropped (rendered into the worker). |
| `WEB_ISLAND_HOLD_MS` | 8000 | 800–80000 | location/island.ts `ISLAND_HOLD_MS` | The place island shows the held place after this long at the latest (rendered into its config). |
| `WEB_ISLAND_SETTLE_MS` | 10000 | 1000–100000 | location/island.ts `ISLAND_SETTLE_MS` | The place island settles after this long if the permission query never does (rendered into its config). |
| `WEB_ISLAND_SPOT_MS` | 2000 | 200–20000 | location/island.ts `SPOT_MS` (its config) | How long the island's exact-position lookup may take in the browser (rendered into its config). |

## Fixed design values (not settings)

- `.mwk--retry { min-height: 16rem; }` (`packages/web/src/styles/motorway-page.css`): the space a motorway card asked again by the browser (`WEB_CARD_RETRY`) keeps while it loads, so the card swapped in moves the page little. It is a stylesheet value and not a `WEB_*` setting because the site's `style-src` is nonce-only: an inline `style` attribute written from a setting would be blocked.

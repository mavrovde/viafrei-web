# Settings

Every limit, cap, timeout, queue bound and threshold the site's server works under is a setting: an environment
variable read once at boot, today's value its default. `readEnv` (`packages/web/src/lib/env.ts`) reads them all through
`readSettings` (`packages/web/src/lib/settings.ts`) and refuses to start, naming the variable, when a value is out of
its range or the values do not fit together:

- every API read deadline (`WEB_API_MAX_TIMEOUT_MS`, the list and page deadlines, `WEB_READ_TIMEOUT_CEILING_MS`,
  `WEB_TILE_TIMEOUT_MS` and `WEB_PLACE_TIMEOUT_MS`) is above `WEB_LIMITER_MIN_START_MS`: the limiter starts no read
  with that little left;
- the five heap shares sum to at most 1, leave `WEB_HEAP_HEADROOM_FRACTION` of the old space, and fit under
  `WEB_LIVE_MAX_FRACTION`;
- `WEB_BACKGROUND_MAX_IN_FLIGHT` is below `VIAFREI_API_MAX_IN_FLIGHT` (the pages keep a permit);
- each fresh time is at most its stale limit, each held entry at most its store, the place page's cards and name
  index fit its budget, and the fuel fill's least and head waits are at most its most.

Milliseconds, seconds and bytes are as each name says; a fraction is a decimal above 0 and at most 1. The table is
`SETTING_SPECS`; `packages/web/test/settings.test.ts` keeps it equal to this page.

| Variable | Default | Range | Read in (`packages/web/src/`) | What it bounds |
|-|-|-|-|-|
| `WEB_LIMITER_MIN_START_MS` | 200 | 1–60000 | api/cache.ts `LIMITER_MIN_START_MS` | A read with this or less left of its deadline is not started (the site key's measured storage time: p50 89 ms, p90 184 ms). |
| `WEB_BACKGROUND_MAX_IN_FLIGHT` | 1 | 1–1000 | api/cache.ts `BACKGROUND_MAX_IN_FLIGHT` | Permits the held lists (sitemaps', search's) may hold at once; below VIAFREI_API_MAX_IN_FLIGHT. |
| `WEB_ESSENTIAL_RETRIES` | 2 | 0–10 | api/cache.ts `ESSENTIAL_RETRIES` | How often an essential read refused with a 429 is asked again, and the pause before attempt n (n times this). |
| `WEB_ESSENTIAL_RETRY_PAUSE_MS` | 250 | 0–60000 | api/cache.ts `ESSENTIAL_RETRY_PAUSE_MS` | Pause before essential attempt n is n times this, or the refusal's Retry-After when longer. |
| `WEB_ESSENTIAL_MIN_ATTEMPT_MS` | 250 | 1–60000 | api/cache.ts `ESSENTIAL_MIN_ATTEMPT_MS` | The least time an essential read's next attempt is given: with less left of the caller's deadline, none is made. |
| `WEB_API_CACHE_CEILING_BYTES` | 67108864 | 1–4294967296 | api/cache.ts `DEFAULT_BUDGET_BYTES` | The most held heap a cache may have, whatever the heap limit: the fixed budget before viafrei-web#116. |
| `WEB_EVICTION_LOG_INTERVAL_MS` | 60000 | 1–86400000 | api/cache.ts `EVICTION_LOG_INTERVAL_MS` | At most one eviction line a minute per cache; each counts the evictions since the last. |
| `WEB_API_DEFAULT_FRESH_MS` | 30000 | 0–604800000 | api/cache.ts `DEFAULT_RULE` | An API answer is served without asking for this long (the default rule). |
| `WEB_API_DEFAULT_MAX_STALE_MS` | 600000 | 0–604800000 | api/cache.ts `DEFAULT_RULE` | The last good copy is served this long when the API fails (the default rule). |
| `WEB_DRIVING_RULES_FRESH_MS` | 21600000 | 0–604800000 | api/cache.ts `SITE_CACHE_RULES` | /v1/driving-rules: served without asking for this long. |
| `WEB_DRIVING_RULES_MAX_STALE_MS` | 86400000 | 0–604800000 | api/cache.ts `SITE_CACHE_RULES` | /v1/driving-rules: last good copy kept this long. |
| `WEB_SPEED_CAMERAS_FRESH_MS` | 3600000 | 0–604800000 | api/cache.ts `SITE_CACHE_RULES` | /v1/speed-cameras: served without asking for this long. |
| `WEB_SPEED_CAMERAS_MAX_STALE_MS` | 21600000 | 0–604800000 | api/cache.ts `SITE_CACHE_RULES` | /v1/speed-cameras: last good copy kept this long. |
| `WEB_READ_TIMEOUT_CEILING_MS` | 2000 | 1–60000 | lib/env.ts `MAX_TILE_TIMEOUT_MS`, `MAX_PLACE_TIMEOUT_MS` | The most WEB_TILE_TIMEOUT_MS and WEB_PLACE_TIMEOUT_MS may say (#1166: the edge proxy outlasts it by far); their default when unset, if lower than 2 s. |
| `WEB_API_MAX_TIMEOUT_MS` | 2000 | 1–60000 | api/client.ts `API_MAX_TIMEOUT_MS` | The site's two-second ceiling (#1166), the API's own hard deadline as well. |
| `WEB_HEAP_SHARE_API` | 0.16 | (0, 1] | lib/heap-budget.ts `HEAP_SHARES.api` | The site API cache's share of the old space. |
| `WEB_HEAP_SHARE_SEARCH` | 0.06 | (0, 1] | lib/heap-budget.ts `HEAP_SHARES.search` | The search's held lists' share of the old space. |
| `WEB_HEAP_SHARE_SITEMAP` | 0.06 | (0, 1] | lib/heap-budget.ts `HEAP_SHARES.sitemap` | The sitemaps' held lists' share of the old space. |
| `WEB_HEAP_SHARE_MOTORWAY` | 0.07 | (0, 1] | lib/heap-budget.ts `HEAP_SHARES.motorway` | The motorway fragment cache's share of the old space. |
| `WEB_HEAP_SHARE_STATION` | 0.03 | (0, 1] | lib/heap-budget.ts `HEAP_SHARES.station` | The station fragment cache's share of the old space. |
| `WEB_HEAP_HEADROOM_FRACTION` | 0.6 | (0, 1] | lib/heap-budget.ts `HEAP_HEADROOM_FRACTION` | The least part of the old space the stores together leave to everything else. |
| `WEB_LIVE_MAX_FRACTION` | 0.8 | (0, 1] | scripts/place-heap-load.ts `LIVE_MAX_FRACTION` | The most of the old space the heap may hold after a full collection, every store full. |
| `WEB_SEARCH_HELD_TIMEOUT_MS` | 8000 | 1–120000 | blocks/site-search.ts `SEARCH_HELD_TIMEOUT_MS` | A held list's own read deadline: the station list is ~8,500 records; the page never waits this long (`within`). |
| `WEB_SEARCH_SUGGEST_DEADLINE_MS` | 250 | 1–60000 | blocks/site-search.ts `SEARCH_SUGGEST_DEADLINE_MS` | The digest's deadlines per kind: a suggestion list 250 ms, a results page 1 200 ms. |
| `WEB_SEARCH_RESULTS_DEADLINE_MS` | 1200 | 1–60000 | blocks/site-search.ts `SEARCH_RESULTS_DEADLINE_MS` | How long the results page waits for its reads. |
| `WEB_SEARCH_HELD_FRESH_MS` | 3600000 | 0–604800000 | blocks/site-search.ts `SEARCH_HELD_RULE` | The search's held lists: asked at most this often. |
| `WEB_SEARCH_HELD_MAX_STALE_MS` | 86400000 | 0–604800000 | blocks/site-search.ts `SEARCH_HELD_RULE` | The search's held lists: the last good list kept this long. |
| `WEB_SITEMAP_API_TIMEOUT_MS` | 8000 | 1–120000 | lib/sitemap-api.ts `SITEMAP_API_TIMEOUT_MS` | The digest's lists were read with 8 s (`INDEX_TIMEOUT_MS`); the API's are given the same. |
| `WEB_CATALOGUE_FRESH_MS` | 10800000 | 0–604800000 | lib/sitemap-api.ts `CATALOGUE_RULE` | The sitemaps' catalogues: asked at most this often. |
| `WEB_CATALOGUE_MAX_STALE_MS` | 86400000 | 0–604800000 | lib/sitemap-api.ts `CATALOGUE_RULE` | The sitemaps' catalogues: the last good list kept this long. |
| `WEB_CATALOGUE_PAGE_LIMIT` | 50000 | 1–50000 | lib/sitemap-api.ts `CATALOGUE_PAGE_LIMIT` | The most the API gives in one page, and the most pages followed (a cursor that never ends is no list). |
| `WEB_CATALOGUE_MAX_PAGES` | 20 | 1–1000 | lib/sitemap-api.ts `CATALOGUE_MAX_PAGES` | The most catalogue pages one list reads. |
| `WEB_SITEMAP_PLACES_INDEX_TIMEOUT_MS` | 8000 | 1–120000 | pages/sitemap-places.xml.ts `INDEX_TIMEOUT_MS` | The digest's index can take longer than one tile: it lists every town. |
| `WEB_PAGE_HELD_MAX_BYTES` | 8388608 | 1–1073741824 | lib/page-held.ts `PAGE_HELD_MAX_BYTES` | Held crawler pages, gzip, in all. |
| `WEB_PAGE_HELD_ENTRY_MAX_BYTES` | 1048576 | 1–1073741824 | lib/page-held.ts `PAGE_HELD_ENTRY_MAX_BYTES` | One held crawler page, gzip, at most. |
| `WEB_SITEMAP_HELD_MAX` | 2000 | 1–1000000 | lib/sitemap-held.ts `SITEMAP_HELD_MAX` | Bound of the held bodies: every sitemap address of every language and part, with room to spare. |
| `WEB_SITEMAP_HELD_MAX_BYTES` | 4194304 | 1–1073741824 | lib/sitemap-held.ts `SITEMAP_HELD_MAX_BYTES` | Held sitemap bodies, gzip, in all. |
| `WEB_SITEMAP_HELD_ENTRY_MAX_BYTES` | 1048576 | 1–1073741824 | lib/sitemap-held.ts `SITEMAP_HELD_ENTRY_MAX_BYTES` | One held sitemap body, gzip, at most. |
| `WEB_MOTORWAY_FRAGMENT_CACHE_MAX` | 1000 | 1–1000000 | lib/motorway.ts `MOTORWAY_FRAGMENT_CACHE_MAX` | Motorway fragments kept, count. |
| `WEB_MOTORWAY_KEPT_SERVE_SECONDS` | 1800 | 0–604800 | lib/motorway.ts `MOTORWAY_KEPT_SERVE_SECONDS` | A kept motorway fragment is served this long when the digest fails. |
| `WEB_STATION_FRAGMENT_CACHE_MAX` | 1000 | 1–1000000 | lib/station.ts `STATION_FRAGMENT_CACHE_MAX` | At most this many fragments are kept, and this many bytes of them (the shell runs in 128 MB; a station page is ~10–25 KB). The bytes: at most 8 MiB, a share of the old space (viafrei-web#116, `lib/heap-budget.ts`; 2.88 MiB on the production flags). |
| `WEB_STATION_KEPT_SERVE_SECONDS` | 86400 | 0–604800 | lib/station.ts `STATION_KEPT_SERVE_SECONDS` | A kept station fragment is served this long when the digest fails. |
| `WEB_MOTORWAY_TOP_KEPT_SECONDS` | 600 | 0–604800 | lib/home-kept.ts `MOTORWAY_TOP_KEPT_SECONDS` | The motorway panel's kept age, s: the digest's `MOTORWAY_STALE_MAX_SECONDS` (the shell imports no digest module; the test holds them equal). |
| `WEB_STATION_TOP_KEPT_SECONDS` | 600 | 0–604800 | lib/station-top.ts `STATION_TOP_KEPT_SECONDS` | The block's kept age, s: the digest's `STATION_TOP_STALE_S` (the shell imports no digest module; the test holds them equal). |
| `WEB_PAGE_BUDGET_MS` | 2000 | 1–60000 | lib/page-budget.ts `PAGE_BUDGET_MS` | A person's page budget. |
| `WEB_CRAWLER_PAGE_BUDGET_MS` | 8000 | 1–120000 | lib/page-budget.ts `CRAWLER_PAGE_BUDGET_MS` | A verified crawler's page budget. |
| `WEB_PLACE_PAGE_BUDGET_MS` | 2000 | 1–60000 | lib/place-page.ts `PLACE_PAGE_BUDGET_MS` | A place page's budget. |
| `WEB_PLACE_PAGE_CARDS_MS` | 1200 | 1–60000 | lib/place-page.ts `PLACE_PAGE_CARDS_MS` | How long a place page's first render waits for its cards before it renders them as loading (#1166). |
| `WEB_PLACE_INDEX_RESERVE_MS` | 400 | 0–60000 | lib/place-page.ts `PLACE_INDEX_RESERVE_MS` | The part of the budget kept for the name index when the cards are late (the digest holds it in memory: no pool). |
| `WEB_PLACE_NAME_INDEX_TTL_MS` | 600000 | 1–604800000 | lib/place-page.ts `PLACE_NAME_INDEX_TTL_MS` | The place name index is read again after this. |
| `WEB_CARDS_MIN_MS` | 250 | 1–60000 | lib/place-first.ts `CARDS_MIN_MS` | The least time the cards get, ms: a warm digest answers in well under 10. |
| `WEB_PANEL_DEADLINE_MS` | 500 | 1–60000 | lib/fill.ts `PANEL_DEADLINE_MS` | A page panel's read deadline. |
| `WEB_STATE_LIST_TIMEOUT_MS` | 2000 | 1–60000 | lib/state-page.ts `STATE_LIST_TIMEOUT_MS` | The sitemap's read of the Land list: sixteen lines. |
| `WEB_ROAD_LIST_TIMEOUT_MS` | 2000 | 1–60000 | lib/road-page.ts `ROAD_LIST_TIMEOUT_MS` | The sitemap's read of the road list: the sitemaps' own deadline (a list of a few thousand lines). |
| `WEB_STATION_LIST_TIMEOUT_MS` | 2000 | 1–60000 | lib/station.ts `STATION_LIST_TIMEOUT_MS` | The station list's deadline: the digest answers it from its warm index (the two-second ceiling, owner 2026-10-26). |
| `WEB_SEARCH_PAGE_TIMEOUT_MS` | 1500 | 1–60000 | lib/search-page.ts `SEARCH_PAGE_TIMEOUT_MS` | The search page's read deadline. |
| `WEB_HEADER_SUGGEST_TIMEOUT_MS` | 300 | 1–60000 | lib/header-suggest.ts `HEADER_SUGGEST_TIMEOUT_MS` | The header suggestions' read deadline. |
| `WEB_SPOT_TIMEOUT_MS` | 1500 | 1–60000 | lib/spot.ts `SPOT_TIMEOUT_MS` | Under the island's 2 s, with the digest's own deadlines (connect 500 ms, statement 800 ms) inside it. |
| `WEB_SID_DEADLINE_MS` | 2000 | 1–60000 | lib/sid.ts `SID_DEADLINE_MS` | The visitor waits at most this long (owner 2026-10-26, the two-second ceiling). |
| `WEB_PLACE_ASKS_SSR_MS` | 400 | 1–60000 | lib/place-asks.ts `PLACE_ASKS_SSR_MS` | How long a first render waits for a place's answers, ms; the background fill waits longer. |
| `WEB_PLACE_ASKS_FILL_MS` | 2500 | 1–60000 | lib/place-asks.ts `PLACE_ASKS_FILL_MS` | How long the place questions' fill waits. |
| `WEB_LIVE_MAP_READ_MS` | 600 | 1–60000 | blocks/live-map.ts `LIVE_MAP_READ_MS` | How long a Land page waits for the live map's reads before it draws the base map instead (the main app's `LIVE_MAP_READ_MS`). |
| `WEB_AROUND_MIN_MS` | 250 | 1–60000 | lib/motorway-around.ts `AROUND_MIN_MS` | The least time worth reading a motorway's surroundings. |
| `WEB_PLACE_BUSY_REFILL_MS` | 2000 | 1–600000 | lib/fragment-route.ts `PLACE_BUSY_REFILL_MS` | #1184: how long the placeholder of a refused fill waits before it asks again (the filler's own floor). |
| `WEB_FRAGMENT_MAX_BODY_BYTES` | 512 | 1–1048576 | lib/fragment-route.ts `MAX_BODY` | The largest fragment request body. |
| `WEB_SID_MAX_BODY_BYTES` | 2048 | 1–1048576 | lib/sid.ts `MAX_BODY` | The largest SID request body. |
| `WEB_FUEL_REFRESH_BG_MS` | 1500 | 1–600000 | lib/fuel-refresh.ts `FUEL_REFRESH_BG_MS` | How long a background request (the island's POST) waits for it: just over viafrei-api's own 1 200 ms deadline for the source. |
| `WEB_FUEL_FILL_MIN_MS` | 2000 | 1–3600000 | lib/fuel-refresh.ts `FUEL_FILL_MIN_MS` | The fuel fill's least wait. |
| `WEB_FUEL_FILL_MAX_MS` | 300000 | 1–3600000 | lib/fuel-refresh.ts `FUEL_FILL_MAX_MS` | The longest wait between two re-reads of a pending card, ms. |
| `WEB_FUEL_FILL_HEAD_MAX_MS` | 60000 | 1–3600000 | lib/fuel-refresh.ts `FUEL_FILL_HEAD_MAX_MS` | The head's back-off ceiling: one key spacing, within which the head's own request is sent. |
| `WEB_FUEL_FILL_RETRY_MS` | 30000 | 1–3600000 | lib/fuel-refresh.ts `FUEL_FILL_RETRY_MS` | Our own process unreachable or answering 5xx (a restart): the re-read waits this long. |
| `WEB_FUEL_FILL_MARGIN_MS` | 1500 | 0–3600000 | lib/fuel-refresh.ts `FUEL_FILL_MARGIN_MS` | Added to the queue's ETA: the request's own time to be sent and stored. |
| `WEB_FRAGMENT_CACHE_FLUSH_MS` | 300000 | 1–86400000 | lib/fragment-cache.ts `FLUSH_MS` | The fragment cache's flush interval. |
| `WEB_STATION_NAMES_TTL_MS` | 600000 | 1–604800000 | lib/station-names.ts `STATION_NAMES_TTL_MS` | Station names are read again after this. |
| `WEB_STATION_NAMES_RETRY_MS` | 60000 | 1–86400000 | lib/station-names.ts `STATION_NAMES_RETRY_MS` | A failed ask is repeated after this long, not on every page. |
| `WEB_SLUG_NAME_RETRY_MS` | 60000 | 1–86400000 | lib/place.ts `SLUG_NAME_RETRY_MS` | #1279 review: how soon a slug whose key came without a name asks the digest for it again. |
| `WEB_SLUG_KEYS_MAX` | 12000 | 1–1000000 | lib/place.ts `SLUG_KEYS_MAX` | How many slug → key answers the shell keeps (every Gemeinde, ~11 000, fits; the bound stops a walk over invented slugs). |
| `WEB_GEOIP_RECHECK_MS` | 3600000 | 1–604800000 | location/geoip.ts `GEOIP_RECHECK_MS` | How often the shared reader looks whether the monthly refresh replaced the file (a rename keeps the old inode open). |
| `WEB_TRY_IT_MAX_AGE_MS` | 86400000 | 1–2592000000 | lib/try-it.ts `TRY_IT_MAX_AGE_MS` | The page's own ceiling (#992 "no example answer older than 24 h"); the MCP side's is far shorter. |
| `WEB_TRY_IT_MAX_BYTES` | 64000 | 1–16777216 | lib/try-it.ts `TRY_IT_MAX_BYTES` | The largest result the page prints; a bigger one is not shown rather than cut (a cut JSON is not a response). |
| `WEB_CRAWLER_VERIFIED_TTL_MS` | 86400000 | 1–2592000000 | overload/crawler-verify.ts `VERIFIED_TTL_MS` | A verified crawler's verdict is kept this long. |
| `WEB_CRAWLER_UNVERIFIED_TTL_MS` | 3600000 | 1–2592000000 | overload/crawler-verify.ts `UNVERIFIED_TTL_MS` | A refused crawler claim's verdict is kept this long. |
| `WEB_CRAWLER_UNKNOWN_TTL_MS` | 60000 | 1–2592000000 | overload/crawler-verify.ts `UNKNOWN_TTL_MS` | An undecided verdict (lookup failed) is kept this long. |
| `WEB_CRAWLER_VERDICT_MAX` | 50000 | 1–10000000 | overload/crawler-verify.ts `VERDICT_MAX` | Crawler verdicts kept, count. |
| `WEB_CRAWLER_LOOKUP_TIMEOUT_MS` | 500 | 1–60000 | overload/crawler-verify.ts `LOOKUP_TIMEOUT_MS` | A crawler's DNS lookup deadline. |
| `WEB_CRAWLER_RANGES_REFRESH_MS` | 86400000 | 1–2592000000 | overload/crawler-verify.ts `RANGES_REFRESH_MS` | A range file is fetched at most once a day; a failed fetch is tried again after an hour. |
| `WEB_CRAWLER_RANGES_RETRY_MS` | 3600000 | 1–2592000000 | overload/crawler-verify.ts `RANGES_RETRY_MS` | A failed ranges read is asked again after this. |
| `WEB_TRIP_WINDOW_MS` | 10000 | 1–86400000 | overload/trip.ts `TRIP_WINDOW_MS` | How long one client's count runs. |
| `WEB_TRIP_LIMIT` | 4 | 1–1000000 | overload/trip.ts `TRIP_LIMIT` | Requests one client may make in a trip window under pressure. |
| `WEB_TRIP_MAX_CLIENTS` | 20000 | 1–10000000 | overload/trip.ts `TRIP_MAX_CLIENTS` | The most clients counted at once; past it the oldest count is dropped. |
| `WEB_TRIP_FLUSH_MS` | 3600000 | 1–2592000000 | overload/trip.ts `TRIP_FLUSH_MS` | How often the counts are written: hourly aggregates only (#1184 P9). |
| `WEB_PRESSURE_MIN_INTERVAL_MS` | 1000 | 1–86400000 | overload/pressure.ts `PRESSURE_MIN_INTERVAL_MS` | The pressure reading is taken at most this often. |
| `WEB_PRESSURE_TIMEOUT_MS` | 250 | 1–60000 | overload/pressure.ts `PRESSURE_TIMEOUT_MS` | The pressure reading's deadline. |
| `WEB_PASS_MAX_AGE_S` | 43200 | 1–2592000 | overload/pass.ts `PASS_MAX_AGE_S` | P3: the most a pass is accepted after its signed issue time — twelve hours. |
| `WEB_PASS_MAX_USES` | 600 | 1–1000000 | overload/pass.ts `PASS_MAX_USES` | P5: how many pages one pass may carry while the overload lasts; a person reads far fewer in twelve hours. |
| `WEB_CHALLENGE_TTL_S` | 600 | 1–86400 | overload/pass.ts `CHALLENGE_TTL_S` | How long a challenge may be solved after it was issued. |
| `WEB_POW_BITS` | 12 | 1–32 | overload/pass.ts `POW_BITS` | The challenge's proof-of-work difficulty, bits. |
| `WEB_PASS_MEMORY_MAX` | 50000 | 1–10000000 | overload/pass.ts `PASS_MEMORY_MAX` | Bounds of the two in-memory maps (P5, P9's bound). |
| `WEB_CHALLENGE_RETRY_AFTER_S` | 60 | 1–86400 | overload/challenge.ts `RETRY_AFTER_S` | The challenge page's Retry-After. |
| `WEB_CHALLENGE_GUARD_S` | 30 | 0–86400 | overload/challenge.ts `GUARD_S` | How long after the challenge's server second its reload guard still stops the page (#1205): the reload right after the answer, never a later visit. Handed to the script as `data-guard`. |

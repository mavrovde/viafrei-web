/**
 * viafrei-web#116 AC4: a load test of distinct place pages under the production heap flags, against the API mock,
 * with every other heap store filled first: the search's and the sitemaps' held lists at prod-sized catalogues (one
 * German copy each, as they key), and the motorway and station fragment caches with fragments of their largest size.
 * The place pages are read through the site's own process-wide cache (`siteApiCache`), so every budget is the one
 * derived from this process's old space.
 *
 *   node --max-old-space-size=96 --max-semi-space-size=8 --expose-gc --import tsx packages/web/scripts/place-heap-load.ts [pages]
 *
 * Exit 0 when every page rendered and the heap left after a full collection is at most `LIVE_MAX_FRACTION` of the old
 * space; 1 otherwise.
 */
import { getHeapStatistics } from "node:v8";
import { API_BASE, createApiMock, snapshotOf, type MockReply } from "../test/api-mock.js";
import { siteApiCache } from "../src/home/from-api.js";
import { readHeldCatalogue, searchApiCache } from "../src/blocks/site-search.js";
import { OLD_SPACE_BYTES } from "../src/lib/heap-budget.js";
import { getMotorwayFragment, motorwayFragmentsKept, MOTORWAY_FRAGMENT_CACHE_BYTES } from "../src/lib/motorway.js";
import { fetchStationPage, stationFragmentsKept, STATION_FRAGMENT_CACHE_BYTES, type StationFetchLike } from "../src/lib/station.js";
import { readCatalogue, readIndexDays, readMotorwayRoads, sitemapApiCache } from "../src/lib/sitemap-api.js";
import { resolvePlacePageFromApi } from "../src/lib/place-page.js";
import { LIVE_LANGS } from "../src/site/pages.js";

/** The most of the old space the heap may hold after a full collection, every store full. */
const LIVE_MAX_FRACTION = 0.8;
const pages = Number(process.argv[2] ?? "4000");
const MiB = 1024 * 1024;
const mib = (n: number): number => +(n / MiB).toFixed(1);

/** A string of letters only for `i` (a place slug carries no five-digit run). */
const lettersOf = (i: number): string => i.toString(26).replace(/[0-9a-p]/gu, (c) => String.fromCharCode(97 + parseInt(c, 26)));
const numberOf = (s: string): number => parseInt([...s].map((c) => (c.charCodeAt(0) - 97).toString(26)).join(""), 26);

/** Prod-sized catalogues (the bounds `test/heap-budget-116.test.ts` measures the held sets at). */
const LIST_SIZES: Readonly<Record<string, number>> = { stations: 8_500, places: 3_000, exits: 3_000, roads: 2_000, states: 16 };
const catalogueOf = (url: URL): MockReply => {
  const kind = url.pathname.split("/").at(-1) ?? "";
  const items = Array.from({ length: LIST_SIZES[kind] ?? 0 }, (_, i) => ({ slug: `${kind}-musterstadt-sued-${lettersOf(i)}`, lastModified: "2026-12-01T18:44:09.352Z", name: `Musterstadt-Süd Bahnhof ${String(i)}`, town: `Musterstadt ${String(i % 400)}`, category: "regional", sourceFamily: "delfi_zhv" }));
  return { status: 200, body: { data: { kind, total: items.length, items }, meta: { requestId: "00000000-0000-0000-0000-000000000000", generatedAt: "2026-12-01T19:00:00Z", language: "de", asOf: null, freshness: [], attribution: [], notes: { condition: [], purpose: [] }, warnings: [], page: { limit: 50_000, hasMore: false, nextCursor: null }, query: {} } } };
};
const motorways = snapshotOf<{ data: Record<string, unknown>[] }>("listMotorways");
type Overview = { data: { place: { id: string; name: string; location: { lat: number; lon: number } } } };
const overview = snapshotOf<Overview>("getPlaceOverview");
if (overview === undefined || motorways === undefined) throw new Error("no recorded place overview or motorway list");
const motorwaysOf = (url: URL): MockReply => {
  if (url.searchParams.get("with_exits") !== "true") return { status: 200, body: motorways };
  const per = Math.ceil(3_000 / motorways.data.length);
  return { status: 200, body: { ...motorways, data: motorways.data.map((r) => ({ ...r, exits: Array.from({ length: per }, (_, i) => ({ id: `${String(r["road"])}-${String(i)}`, number: String(i), name: `Musterstadt-Süd ${String(i)}`, kind: "junction", state: "05", lat: 50.97, lon: 7.03 })) })) } };
};
const mock = createApiMock({
  fields: "all",
  respond: {
    listCatalogue: catalogueOf,
    listMotorways: motorwaysOf,
    // each place its own name and point, so the cards' reads are distinct keys too, as on production
    getPlaceOverview: (url) => {
      const i = numberOf(/ort-([a-z]+)/u.exec(url.pathname)?.[1] ?? "a");
      const body = structuredClone(overview);
      body.data.place = { ...body.data.place, id: String(i), name: `Ort ${String(i)}`, location: { lat: 47.3 + (i % 997) * 0.007, lon: 5.9 + Math.floor(i / 997) * 0.07 } };
      return { status: 200, body };
    },
  },
});
globalThis.fetch = ((url: string, init: { headers: Record<string, string>; signal: AbortSignal }) => mock.fetch(String(url), init)) as unknown as typeof fetch;

// the search's and the sitemaps' held lists
const search = searchApiCache(API_BASE);
await readHeldCatalogue(search, "stations");
await readHeldCatalogue(search, "roads");
await search.get("/v1/motorways", { with_exits: true }, { siteLang: "de", apiLang: "de" });
await search.get("/v1/motorways", {}, { siteLang: "de", apiLang: "de" });
const sitemap = sitemapApiCache(API_BASE);
await readIndexDays(sitemap);
await readCatalogue(sitemap, "places");
await readMotorwayRoads(sitemap);

// the digest fragments, of their largest size (an A7 page 150 KB, a station page 25 KB), more than each cache holds
const digest = "http://digest.test";
const fragment = (html: string) => (url: string) => Promise.resolve({ status: 200, headers: { get: (n: string) => (n === "content-type" ? "text/html; charset=utf-8" : n === "etag" ? `"f-${lettersOf(url.length)}"` : null) }, text: () => Promise.resolve(html) });
for (let k = 1; k <= 200; k++) {
  // repeated, never sliced: a slice would keep its larger parent alive, which a fragment the digest sends never does
  const html = `<section class="motorway" id="motorway">${`A${String(k)} `.repeat(Math.floor(150_000 / `A${String(k)} `.length))}</section>`;
  await getMotorwayFragment(`${digest}/internal/motorway/A${String(k)}?lang=de`, { baseUrl: digest, timeoutMs: 2_000, fetchImpl: fragment(html) }, /id="motorway"/u, "</section>");
}
const stationFetch: StationFetchLike = (url) => fragment(`<section class="stpage" id="station">${`${url} `.repeat(Math.floor(25_000 / (url.length + 1)))}</section>`)(url);
for (let k = 0; k < 600; k++) await fetchStationPage(`bahnhof-${lettersOf(k)}`, "de", { baseUrl: digest, timeoutMs: 2_000, fetchImpl: stationFetch });

const cache = siteApiCache(API_BASE);
let peak = 0;
let rendered = 0;
const t0 = Date.now();
for (let i = 0; i < pages; i++) {
  const lang = LIVE_LANGS[i % LIVE_LANGS.length]!;
  const r = await resolvePlacePageFromApi(lang, `ort-${lettersOf(i)}`, { cache, timeoutMs: 2_000 });
  if (r?.kind === "page") rendered++;
  peak = Math.max(peak, process.memoryUsage().heapUsed);
  // the mock records every call; the site holds none of them
  mock.calls.length = 0;
}
(globalThis as { gc?: () => void }).gc?.();
const live = process.memoryUsage().heapUsed;
const store = (s: { readonly entries: number; readonly bytes: number; readonly budgetBytes?: number }, budget = 0) => ({ entries: s.entries, MiB: mib(s.bytes), budgetMiB: mib(s.budgetBytes ?? budget) });
const ok = rendered === pages && live <= LIVE_MAX_FRACTION * OLD_SPACE_BYTES;
const report = {
  pages,
  rendered,
  ms: Date.now() - t0,
  heapLimitMiB: mib(getHeapStatistics().heap_size_limit),
  oldSpaceMiB: mib(OLD_SPACE_BYTES),
  peakHeapUsedMiB: mib(peak),
  liveAfterGcMiB: mib(live),
  liveMaxMiB: mib(LIVE_MAX_FRACTION * OLD_SPACE_BYTES),
  stores: { api: store(cache.stats()), search: store(search.stats()), sitemap: store(sitemap.stats()), motorway: store(motorwayFragmentsKept(), MOTORWAY_FRAGMENT_CACHE_BYTES), station: store(stationFragmentsKept(), STATION_FRAGMENT_CACHE_BYTES) },
  ok,
};
process.stdout.write(`${JSON.stringify(report)}\n`);
process.exit(ok ? 0 : 1);

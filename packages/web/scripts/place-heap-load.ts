/**
 * viafrei-web#116 AC4: a load test of distinct place pages under the production heap flags, against the API mock,
 * with every other heap store filled first: the search's and the sitemaps' held lists at prod-sized catalogues (one
 * German copy each, as they key), the motorway and station fragment caches with fragments of their largest size, and
 * the kept place keys with 12 000 distinct slugs (key and name) and as many picks, more than their share holds.
 * The place pages are read through the site's own process-wide cache (`siteApiCache`), so every budget is the one
 * derived from this process's old space.
 *
 *   node packages/web/scripts/place-heap-load-run.mjs [pages]
 *
 * (bundled and run under the production heap flags; under `tsx` the heap also holds tsx's own transformed sources,
 * which the built server never does: `place-heap-load-run.mjs`). `baselineMiB` is the heap after a full collection
 * before any store is filled: the modules, the copy and the API mock.
 *
 * Exit 0 when every page rendered and the heap left after a full collection is at most `LIVE_MAX_FRACTION` of the old
 * space; 1 otherwise. `runPlaceHeapLoad` is the run itself (`test/place-heap-load-116.test.ts` runs a short one).
 */
import { fileURLToPath } from "node:url";
import { getHeapStatistics } from "node:v8";
import { API_BASE, createApiMock, snapshotOf, type MockReply } from "../test/api-mock.js";
import { siteApiCache } from "../src/home/from-api.js";
import { readHeldCatalogue, searchApiCache } from "../src/blocks/site-search.js";
import { OLD_SPACE_BYTES } from "../src/lib/heap-budget.js";
import { getMotorwayFragment, motorwayFragmentsKept, MOTORWAY_FRAGMENT_CACHE_BYTES } from "../src/lib/motorway.js";
import { fetchStationPage, stationFragmentsKept, STATION_FRAGMENT_CACHE_BYTES, type StationFetchLike } from "../src/lib/station.js";
import { readCatalogue, readIndexDays, readMotorwayRoads, sitemapApiCache } from "../src/lib/sitemap-api.js";
import { resolvePlacePageFromApi } from "../src/lib/place-page.js";
import { placeKeyOfSlug, placeKeysKept, placePointOfPick, PLACE_KEYS_BYTES } from "../src/lib/place.js";
import { LIVE_LANGS } from "../src/site/pages.js";
import { SETTINGS } from "../src/lib/settings.js";

/** The most of the old space the heap may hold after a full collection, every store full. */
export const LIVE_MAX_FRACTION = SETTINGS.liveMaxFraction;
const MiB = 1024 * 1024;
const mib = (n: number): number => +(n / MiB).toFixed(1);

/** A string of letters only for `i` (a place slug carries no five-digit run), and back. */
export const lettersOf = (i: number): string => i.toString(26).replace(/[0-9a-p]/gu, (c) => String.fromCodePoint(97 + Number.parseInt(c, 26)));
export const numberOf = (s: string): number => Number.parseInt([...s].map((c) => ((c.codePointAt(0) ?? 97) - 97).toString(26)).join(""), 26);

/**
 * Runs `step` for 0 … n−1 one after another, never together: each step's answer is garbage before the next one is
 * made, as a crawler walks pages one at a time, and the peak heap is read per step. A concurrent fill would hold
 * every fragment of the fill at once (200 × 150 KB), which is not the load being measured.
 */
const inTurn = (n: number, step: (i: number) => Promise<void>): Promise<void> =>
  Array.from({ length: n }, (_, i) => i).reduce<Promise<void>>((p, i) => p.then(() => step(i)), Promise.resolve());

/** Prod-sized catalogues (the bounds `test/heap-budget-116.test.ts` measures the held sets at). */
/** Slugs, and as many picks, the place keys are walked with: every Gemeinde's, about 11 000, rounded up. */
const PLACE_KEYS_FILL = 12_000;
const LIST_SIZES: Readonly<Record<string, number>> = { stations: 8_500, places: 3_000, exits: 3_000, roads: 2_000, states: 16 };
const catalogueOf = (url: URL): MockReply => {
  const kind = url.pathname.split("/").at(-1) ?? "";
  const items = Array.from({ length: LIST_SIZES[kind] ?? 0 }, (_, i) => ({ slug: `${kind}-musterstadt-sued-${lettersOf(i)}`, lastModified: "2026-12-01T18:44:09.352Z", name: `Musterstadt-Süd Bahnhof ${String(i)}`, town: `Musterstadt ${String(i % 400)}`, category: "regional", sourceFamily: "delfi_zhv" }));
  return { status: 200, body: { data: { kind, total: items.length, items }, meta: { requestId: "00000000-0000-0000-0000-000000000000", generatedAt: "2026-12-01T19:00:00Z", language: "de", asOf: null, freshness: [], attribution: [], notes: { condition: [], purpose: [] }, warnings: [], page: { limit: 50_000, hasMore: false, nextCursor: null }, query: {} } } };
};
type Motorways = { data: Record<string, unknown>[] };
const motorwaysOf = (motorways: Motorways) => (url: URL): MockReply => {
  if (url.searchParams.get("with_exits") !== "true") return { status: 200, body: motorways };
  const per = Math.ceil(3_000 / motorways.data.length);
  return { status: 200, body: { ...motorways, data: motorways.data.map((r) => ({ ...r, exits: Array.from({ length: per }, (_, i) => ({ id: `${String(r["road"])}-${String(i)}`, number: String(i), name: `Musterstadt-Süd ${String(i)}`, kind: "junction", state: "05", lat: 50.97, lon: 7.03 })) })) } };
};
type Overview = { data: { place: { id: string; name: string; location: { lat: number; lon: number } } } };

/** A digest fragment's answer: 200, HTML, an ETag of its own per URL. */
const fragment = (html: string) => (url: string) => {
  const headers: Readonly<Record<string, string>> = { "content-type": "text/html; charset=utf-8", etag: `"f-${lettersOf(url.length)}"` };
  return Promise.resolve({ status: 200, headers: { get: (n: string) => headers[n] ?? null }, text: () => Promise.resolve(html) });
};
/** `unit` repeated to about `chars` characters inside `open` … `</section>`: repeated, never sliced (a slice keeps its larger parent alive, which a fragment the digest sends never does). */
const sized = (open: string, unit: string, chars: number): string => {
  const inner = unit.repeat(Math.floor(chars / unit.length));
  return `${open}${inner}</section>`;
};

type StoreFill = { readonly entries: number; readonly MiB: number; readonly budgetMiB: number };
export type PlaceHeapReport = {
  readonly pages: number;
  readonly rendered: number;
  readonly ms: number;
  readonly heapLimitMiB: number;
  readonly oldSpaceMiB: number;
  readonly peakHeapUsedMiB: number;
  readonly baselineMiB: number;
  readonly liveAfterGcMiB: number;
  readonly liveMaxMiB: number;
  readonly stores: Readonly<Record<"api" | "search" | "sitemap" | "motorway" | "station" | "place", StoreFill>>;
  readonly ok: boolean;
};

/** Fills every heap store, reads `pages` distinct place pages one after another, and reports the heap. */
export async function runPlaceHeapLoad(pages: number): Promise<PlaceHeapReport> {
  const motorways = snapshotOf<Motorways>("listMotorways");
  const overview = snapshotOf<Overview>("getPlaceOverview");
  if (overview === undefined || motorways === undefined) throw new Error("no recorded place overview or motorway list");
  const mock = createApiMock({
    fields: "all",
    respond: {
      listCatalogue: catalogueOf,
      listMotorways: motorwaysOf(motorways),
      // each place its own name and point, so the cards' reads are distinct keys too, as on production
      getPlaceOverview: (url) => {
        const i = numberOf(/ort-([a-z]+)/u.exec(url.pathname)?.[1] ?? "a");
        const body = structuredClone(overview);
        body.data.place = { ...body.data.place, id: String(i), name: `Ort ${String(i)}`, location: { lat: 47.3 + (i % 997) * 0.007, lon: 5.9 + Math.floor(i / 997) * 0.07 } };
        return { status: 200, body };
      },
    },
  });
  (globalThis as { gc?: () => void }).gc?.();
  const baseline = process.memoryUsage().heapUsed;
  const platformFetch = globalThis.fetch;
  globalThis.fetch = ((url: string, init: { headers: Record<string, string>; signal: AbortSignal }) => mock.fetch(String(url), init)) as unknown as typeof fetch;
  try {
    // the search's and the sitemaps' held lists
    const search = searchApiCache(API_BASE);
    await readHeldCatalogue(search, "stations");
    await readHeldCatalogue(search, "roads");
    await search.get("/v1/motorways", { with_exits: true }, { apiLang: "de" });
    await search.get("/v1/motorways", {}, { apiLang: "de" });
    const sitemap = sitemapApiCache(API_BASE);
    await readIndexDays(sitemap);
    await readCatalogue(sitemap, "places");
    await readMotorwayRoads(sitemap);

    // the digest fragments, of their largest size (an A7 page 150 KB, a station page 25 KB), more than each cache holds
    const digest = "http://digest.test";
    await inTurn(200, async (k) => {
      const road = `A${String(k + 1)}`;
      const html = sized('<section class="motorway" id="motorway">', `${road} `, 150_000);
      await getMotorwayFragment(`${digest}/internal/motorway/${road}?lang=de`, { baseUrl: digest, timeoutMs: 2_000, fetchImpl: fragment(html) }, /id="motorway"/u, "</section>");
    });
    const stationFetch: StationFetchLike = (url) => fragment(sized('<section class="stpage" id="station">', `${url} `, 25_000))(url);
    await inTurn(600, async (k) => {
      await fetchStationPage(`bahnhof-${lettersOf(k)}`, "de", { baseUrl: digest, timeoutMs: 2_000, fetchImpl: stationFetch });
    });
    // the place keys: every Gemeinde's slug with its key and name, and as many district and postcode picks
    const placeFetch = (url: string) => {
      const q = new URL(url).searchParams;
      const slug = q.get("slug");
      const i = slug === null ? Number((q.get("pick") ?? "").replace(/\D/gu, "")) : numberOf(slug.slice("ort-".length));
      const html = slug === null ? `<p class="place-key">pt:${(47 + (i % 7) + 0.123456).toFixed(6)},${(6 + (i % 9) + 0.654321).toFixed(6)}</p>` : `<p class="place-key">ags:${String(10_000_000 + i)}</p>`;
      const headers: Readonly<Record<string, string>> = { "content-type": "text/html; charset=utf-8", ...(slug === null ? {} : { "place-label": encodeURIComponent(`Musterstadt-Süd ${String(i)}`) }) };
      return Promise.resolve({ status: 200, headers: { get: (n: string) => headers[n] ?? null }, text: () => Promise.resolve(html) });
    };
    await inTurn(PLACE_KEYS_FILL, async (k) => {
      await placeKeyOfSlug(`ort-${lettersOf(k)}`, { baseUrl: digest, timeoutMs: 2_000, fetchImpl: placeFetch });
    });
    await inTurn(PLACE_KEYS_FILL, async (k) => {
      await placePointOfPick(k % 2 === 0 ? `dst:${String(100_000_000 + k)}` : `plz:${String(10_000 + k).padStart(5, "0")}`, { baseUrl: digest, timeoutMs: 2_000, fetchImpl: placeFetch });
    });

    const cache = siteApiCache(API_BASE);
    let peak = 0;
    let rendered = 0;
    const t0 = Date.now();
    await inTurn(pages, async (i) => {
      const lang = LIVE_LANGS[i % LIVE_LANGS.length]!;
      const r = await resolvePlacePageFromApi(lang, `ort-${lettersOf(i)}`, { cache, timeoutMs: 2_000 });
      if (r?.kind === "page") rendered++;
      peak = Math.max(peak, process.memoryUsage().heapUsed);
      // the mock records every call; the site holds none of them
      mock.calls.length = 0;
    });
    (globalThis as { gc?: () => void }).gc?.();
    const live = process.memoryUsage().heapUsed;
    const places = placeKeysKept();
    const store = (s: { readonly entries: number; readonly bytes: number; readonly budgetBytes?: number }, budget = 0): StoreFill => ({ entries: s.entries, MiB: mib(s.bytes), budgetMiB: mib(s.budgetBytes ?? budget) });
    return {
      pages,
      rendered,
      ms: Date.now() - t0,
      heapLimitMiB: mib(getHeapStatistics().heap_size_limit),
      oldSpaceMiB: mib(OLD_SPACE_BYTES),
      peakHeapUsedMiB: mib(peak),
      baselineMiB: mib(baseline),
      liveAfterGcMiB: mib(live),
      liveMaxMiB: mib(LIVE_MAX_FRACTION * OLD_SPACE_BYTES),
      stores: { api: store(cache.stats()), search: store(search.stats()), sitemap: store(sitemap.stats()), motorway: store(motorwayFragmentsKept(), MOTORWAY_FRAGMENT_CACHE_BYTES), station: store(stationFragmentsKept(), STATION_FRAGMENT_CACHE_BYTES), place: store({ entries: places.slugs + places.picks, bytes: places.bytes }, PLACE_KEYS_BYTES) },
      ok: rendered === pages && live <= LIVE_MAX_FRACTION * OLD_SPACE_BYTES,
    };
  } finally {
    globalThis.fetch = platformFetch;
  }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const report = await runPlaceHeapLoad(Number(process.argv[2] ?? "4000"));
  process.stdout.write(`${JSON.stringify(report)}\n`);
  process.exit(report.ok ? 0 : 1);
}

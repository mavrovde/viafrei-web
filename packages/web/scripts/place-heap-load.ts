/**
 * viafrei-web#116 AC4: a load test of distinct place pages under the production heap flags, against the API mock.
 * It reads every page through the site's own process-wide cache (`siteApiCache`, the one the place group reads with),
 * so the budget is the one derived from this process's heap limit, and reports the peak heap and the cache's lines.
 *
 *   node --max-old-space-size=96 --max-semi-space-size=8 --expose-gc --import tsx packages/web/scripts/place-heap-load.ts [pages]
 *
 * Exit 0 when every page rendered and the heap stayed below its limit; 1 otherwise.
 */
import { getHeapStatistics } from "node:v8";
import { API_BASE, createApiMock, snapshotOf } from "../test/api-mock.js";
import { siteApiCache } from "../src/home/from-api.js";
import { resolvePlacePageFromApi } from "../src/lib/place-page.js";
import { LIVE_LANGS } from "../src/site/pages.js";

const pages = Number(process.argv[2] ?? "4000");
const MiB = 1024 * 1024;
const limit = getHeapStatistics().heap_size_limit;

/** A slug of letters only (a place slug carries no five-digit run). */
const slugOf = (i: number): string => `ort-${i.toString(26).replace(/[0-9a-p]/gu, (c) => String.fromCharCode(97 + parseInt(c, 26)))}`;

type Overview = { data: { place: { id: string; name: string; location: { lat: number; lon: number } } } };
const overview = snapshotOf<Overview>("getPlaceOverview");
if (overview === undefined) throw new Error("no recorded place overview");
const mock = createApiMock({
  fields: "all",
  respond: {
    // each place its own name and point, so the cards' reads are distinct keys too, as on production
    getPlaceOverview: (url) => {
      const i = Number(/ort-([a-z]+)/u.exec(url.pathname)?.[1]?.split("").map((c) => (c.charCodeAt(0) - 97).toString(26)).join("") ?? "0");
      const body = structuredClone(overview);
      body.data.place = { ...body.data.place, id: String(i), name: `Ort ${String(i)}`, location: { lat: 47.3 + (i % 997) * 0.007, lon: 5.9 + Math.floor(i / 997) * 0.07 } };
      return { status: 200, body };
    },
  },
});
globalThis.fetch = ((url: string, init: { headers: Record<string, string>; signal: AbortSignal }) => mock.fetch(String(url), init)) as unknown as typeof fetch;

const cache = siteApiCache(API_BASE);
let peak = 0;
let rendered = 0;
const t0 = Date.now();
for (let i = 0; i < pages; i++) {
  const lang = LIVE_LANGS[i % LIVE_LANGS.length]!;
  const r = await resolvePlacePageFromApi(lang, slugOf(i), { cache, timeoutMs: 2_000 });
  if (r?.kind === "page") rendered++;
  peak = Math.max(peak, process.memoryUsage().heapUsed);
  // the mock records every call; the site holds none of them
  mock.calls.length = 0;
}
(globalThis as { gc?: () => void }).gc?.();
const after = process.memoryUsage().heapUsed;
const s = cache.stats();
const line = { pages, rendered, ms: Date.now() - t0, heapLimitMiB: +(limit / MiB).toFixed(1), peakHeapUsedMiB: +(peak / MiB).toFixed(1), heapUsedAfterGcMiB: +(after / MiB).toFixed(1), cache: { entries: s.entries, MiB: +(s.bytes / MiB).toFixed(1), budgetMiB: +(s.budgetBytes / MiB).toFixed(1), apiCalls: s.apiCalls } };
process.stdout.write(`${JSON.stringify(line)}\n`);
process.exit(rendered === pages && peak < limit ? 0 : 1);

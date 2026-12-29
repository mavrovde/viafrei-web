/**
 * The sitemaps from viafrei-api (viafrei-web#13): GET /v1/catalogue/{kind} (the proposal,
 * final, with its SYNTHETIC shape: no recorded answer exists) for the place, exit, station, road and Land files and the
 * index, and the recorded GET /v1/motorways for the motorway file. For the same input rows the API's path writes the
 * same files, byte for byte, as the digest's lists do. Every outcome: a list (several pages too), an empty one, a stale
 * one (the API failing, the site's cache holding it), one the API does not give (the held body, else the 503), one
 * that is malformed or does not add up; robots.txt and the index name the same files (the parted charging, fuel and stop files are `sitemaps-parts.test.ts`'s);
 * no fuel operation is asked and no Tankerkönig datum is written.
 */
import { clearSiteApiCache } from "../src/home/from-api.js";
import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { APIContext } from "astro";
import { createApiCache, DEFAULT_RULE, SITE_CACHE_RULES } from "../src/api/cache.js";
import { clearStationWarm, readStationIndex, warmStationIndex } from "../src/blocks/station-index.js";
import { CATALOGUE_MAX_PAGES, CATALOGUE_RULE, SITEMAP_API_BUDGET_BYTES, SITEMAP_API_TIMEOUT_MS, clearSitemapApiCache, placeSlugsOf, readCatalogue, readIndexDays, readMotorwayRoads, roadEntriesOf, sitemapApiCache, stateEntriesOf, stationEntriesOf, type CatalogueRow, type SitemapCatalogueKind } from "../src/lib/sitemap-api.js";
import { EXITS_WARM_PAUSE_MS, clearHeldExits, exitVerdict, hasNoExits, warmExitList } from "../src/lib/exit-list.js";
import { clearHeldRoads, roadIsLasting } from "../src/lib/road-list.js";
import { setLogSink } from "../src/lib/log.js";
import { clearHeldSitemaps, heldSitemaps, sitemapInLang, sitemapOutdated, type SitemapWritten } from "../src/lib/sitemap-held.js";
import { LIVE_LANGS } from "../src/site/pages.js";
import { ALL_SITEMAPS, indexFiles, sitemapIndexXml } from "../src/site/sitemaps.js";
import { STATES } from "../src/site/states.js";
import { robotsBody } from "../src/pages/robots.txt.js";
import { GET as placesRoute } from "../src/pages/sitemap-places-[lang].xml.js";
import { GET as motorwaysRoute } from "../src/pages/sitemap-motorways-[lang].xml.js";
import { GET as exitsRoute } from "../src/pages/sitemap-exits-[lang].xml.js";
import { GET as stationsRoute } from "../src/pages/sitemap-stations-[lang].xml.js";
import { GET as roadsRoute } from "../src/pages/sitemap-roads-[lang].xml.js";
import { GET as statesRoute } from "../src/pages/sitemap-states-[lang].xml.js";
import { GET as indexRoute } from "../src/pages/sitemap-index.xml.js";
import { API_BASE, createApiMock, problem, RELEASE_A, snapshotOf, type ApiMock, type MockReply } from "./api-mock.js";

/** Every Tankerkönig marker a file could carry: the name, the domain, the credit, a fuel station's page. */
const FUEL = /tankerk(?:ö|oe)nig|MTS-K|\/fuel\/|fuel-price|\be10\b|diesel/iu;
const locs = (xml: string): string[] => [...xml.matchAll(/<loc>([^<]+)<\/loc>/gu)].map((m) => m[1] ?? "");

/** The input rows, as the catalogue states them: a station changed at 00:30 Berlin, 23:30 UTC the day before. */
const ROWS: Readonly<Record<SitemapCatalogueKind, readonly CatalogueRow[]>> = {
  places: [{ slug: "berlin", lastModified: null }, { slug: "hamburg", lastModified: null }, { slug: "muenchen", lastModified: null }, { slug: "koeln", lastModified: "2026-12-01T10:00:00.000Z" }],
  stations: [{ slug: "aachen-hbf", lastModified: "2026-11-30T23:30:00.000Z" }, { slug: "koeln-hbf", lastModified: "2026-12-01T18:40:00.000Z" }],
  roads: [{ slug: "b51", lastModified: "2026-11-01T08:00:00.000Z", permanent: true }, { slug: "nw/l249", lastModified: "2026-11-02T08:00:00.000Z", permanent: true }],
  // the catalogue's Länder by slug; the file lists them by their code, as the digest's list does
  states: [...STATES].sort((a, b) => a.slug.localeCompare(b.slug)).map((s, i) => ({ slug: s.slug, lastModified: `2026-11-${String(10 + i).padStart(2, "0")}T12:00:00.000Z` })),
};

type Envelope = { data: { kind: string; total: number; items: CatalogueRow[] }; meta: Record<string, unknown> };
/** The catalogue's answer in its proposed shape, `perPage` records a page behind an offset cursor. */
const catalogueReply = (rows: Readonly<Record<string, readonly CatalogueRow[]>>, perPage = 50_000, over: Partial<Envelope["data"]> = {}) => (url: URL): MockReply => {
  const kind = url.pathname.split("/").at(-1) ?? "";
  const all = rows[kind];
  if (all === undefined) return problem(404, "not-found");
  const from = Number(url.searchParams.get("cursor") ?? "0");
  const items = all.slice(from, from + perPage);
  const more = from + perPage < all.length;
  const body: Envelope = {
    data: { kind, total: all.length, items: [...items], ...over },
    meta: { requestId: "00000000-0000-0000-0000-000000000000", generatedAt: "2026-12-01T19:00:00Z", language: "de", asOf: null, freshness: [], attribution: [], notes: { condition: [], purpose: [] }, warnings: [], page: { limit: perPage, hasMore: more, nextCursor: more ? String(from + perPage) : null }, query: {} },
  };
  return { status: 200, body };
};

/** The motorway register with every junction, as `listMotorways?with_exits=true` answers it (SYNTHETIC rows). */
const junction = (id: number, number: string | null, name: string) => ({ id: `58:1:${String(id)}`, kind: "junction", number, name, lat: 50 + id / 100, lon: 9 });
const REGISTER = [
  { road: "A1", exits: [junction(1, "1", "Hamburg-Horn"), junction(2, "2", "Hamburg-Billstedt")] },
  { road: "A7", exits: [junction(3, null, "Nesselwang")] },
];
const registerReply = (data: readonly unknown[] = REGISTER) => (): MockReply => ({ status: 200, body: { ...(snapshotOf<Record<string, unknown>>("listMotorways") ?? {}), data } });
/** The page an exit verdict names. */
const HORN = { road: "A1", slug: "exit-1-hamburg-horn" };

let mocks: ApiMock[] = [];
afterEach(() => {
  for (const m of mocks) m.assertClean();
  mocks = [];
});
const apiOf = (respond: Readonly<Record<string, (url: URL) => MockReply>> = { listCatalogue: catalogueReply(ROWS) }, now: () => number = Date.now) => {
  const m = createApiMock({ respond });
  mocks.push(m);
  return { m, cache: createApiCache({ baseUrl: API_BASE, fetchImpl: m.fetch, env: {}, maxTimeoutMs: SITEMAP_API_TIMEOUT_MS, defaultRule: CATALOGUE_RULE, now }) };
};
const rowsOf = async (kind: SitemapCatalogueKind, respond?: Readonly<Record<string, (url: URL) => MockReply>>) => readCatalogue(apiOf(respond).cache, kind);
const must = <T,>(x: T | null | undefined): T => {
  if (x === null || x === undefined) throw new Error("no list");
  return x;
};

describe("the same input rows give the same files as the digest's lists", () => {

  it("a station's day is the UTC day of its change, as the digest's list states it", () => {
    expect(must(stationEntriesOf(ROWS.stations))[0]).toEqual({ slug: "aachen-hbf", day: "2026-11-30" });
  });

  it("follows the catalogue's cursor and lists every page", async () => {
    const { cache, m } = apiOf({ listCatalogue: catalogueReply(ROWS, 5) });
    expect(must(await readCatalogue(cache, "states")).map((r) => r.slug)).toEqual(ROWS.states.map((r) => r.slug));
    expect(m.calls.map((c) => c.url.searchParams.get("cursor"))).toEqual([null, "5", "10", "15"]);
  });
});

describe("every outcome of a list", () => {
  it("empty: no file (the route's 503), never an empty urlset", async () => {
    const empty = { listCatalogue: catalogueReply({ places: [], stations: [], roads: [], states: [] }) };
    expect(placeSlugsOf(must(await rowsOf("places", empty)))).toBeNull();
    expect(stationEntriesOf(must(await rowsOf("stations", empty)))).toBeNull();
    expect(roadEntriesOf(must(await rowsOf("roads", empty)))).toBeNull();
    expect(stateEntriesOf(must(await rowsOf("states", empty)))).toBeNull();
  });

  it("malformed or short: no list, never a shorter one", async () => {
    // a page that does not add up to its total, a record without a slug, a lastModified that is no instant, another kind
    expect(await rowsOf("stations", { listCatalogue: catalogueReply(ROWS, 50_000, { total: 3 }) })).toBeNull();
    expect(await rowsOf("stations", { listCatalogue: catalogueReply({ stations: [{ slug: "", lastModified: null }] }) })).toBeNull();
    expect(await rowsOf("stations", { listCatalogue: catalogueReply({ stations: [{ slug: "koeln-hbf", lastModified: "yesterday" }] }) })).toBeNull();
    expect(await rowsOf("stations", { listCatalogue: catalogueReply(ROWS, 50_000, { kind: "places" }) })).toBeNull();
    // a record no page answers for: the whole list refused, as the digest's list is
    expect(stationEntriesOf([...ROWS.stations, { slug: "Not A Slug", lastModified: null }])).toBeNull();
    expect(roadEntriesOf([...ROWS.roads, { slug: "x", lastModified: null }])).toBeNull();
    expect(stateEntriesOf(ROWS.states.slice(1))).toBeNull();
    expect(stateEntriesOf([...ROWS.states.slice(1), ROWS.states[1] ?? { slug: "", lastModified: null }])).toBeNull();
  });

  it("paged: a total that changes between pages, or more pages than the cap, gives no list", async () => {
    const paged = (totalOf: (from: number) => number, always: boolean) => (url: URL): MockReply => {
      const r = catalogueReply({ stations: ROWS.stations }, 1)(url) as { status: number; body: Envelope };
      const from = Number(url.searchParams.get("cursor") ?? "0");
      const page = always ? { limit: 1, hasMore: true, nextCursor: String(from + 1) } : r.body.meta.page;
      return { status: 200, body: { ...r.body, data: { ...r.body.data, total: totalOf(from), items: [{ slug: `beispiel-${String(from)}`, lastModified: null }] }, meta: { ...r.body.meta, page } } };
    };
    expect(ROWS.stations.length).toBeGreaterThan(1);
    expect(await rowsOf("stations", { listCatalogue: paged((from) => ROWS.stations.length + from, false) })).toBeNull();
    const { m, cache } = apiOf({ listCatalogue: paged(() => 1_000_000, true) });
    expect(await readCatalogue(cache, "stations")).toBeNull();
    expect(m.calls).toHaveLength(CATALOGUE_MAX_PAGES);
  });

  it("the motorway file's roads: no answer, or no list, gives none", async () => {
    expect(await readMotorwayRoads(apiOf({ listMotorways: () => problem(503, "unavailable") }).cache)).toBeNull();
    const { cache } = apiOf({ listMotorways: () => ({ status: 200, body: { ...(snapshotOf<Record<string, unknown>>("listMotorways") ?? {}), data: {} } }) });
    expect(await readMotorwayRoads(cache)).toBeNull();
  });

  it("unavailable: the API failing, answering 404 (today's API) or not at all gives no list", async () => {
    expect(await rowsOf("stations", { listCatalogue: () => problem(503, "unavailable") })).toBeNull();
    expect(await rowsOf("stations", { listCatalogue: () => problem(500, "error") })).toBeNull();
    expect(await readCatalogue(createApiCache({ baseUrl: API_BASE, fetchImpl: () => Promise.reject(new Error("down")), env: {} }), "stations")).toBeNull();
    const today = createApiMock();
    mocks.push(today);
    expect(await readCatalogue(createApiCache({ baseUrl: API_BASE, fetchImpl: today.fetch, env: {} }), "stations")).toBeNull();
  });

  it("stale: kept for hours, the API asked again only after them, its last list served for a day while it fails", async () => {
    let t = 0;
    let down = false;
    const { cache, m } = apiOf({ listCatalogue: (u) => (down ? problem(503, "unavailable") : catalogueReply(ROWS)(u)) }, () => t);
    expect(await readCatalogue(cache, "roads")).toHaveLength(2);
    t = CATALOGUE_RULE.freshMs - 1;
    expect(await readCatalogue(cache, "roads")).toHaveLength(2);
    expect(m.calls).toHaveLength(1);
    down = true;
    t = CATALOGUE_RULE.maxStaleMs;
    expect(await readCatalogue(cache, "roads")).toHaveLength(2);
    expect(m.calls).toHaveLength(2);
    t = CATALOGUE_RULE.maxStaleMs + 1;
    expect(await readCatalogue(cache, "roads")).toBeNull();
  });

  it("the lists' own cache: three hours fresh, a day stale, its heap bounded, a read given the digest's 8 s", () => {
    expect(CATALOGUE_RULE).toEqual({ freshMs: 3 * 3_600_000, maxStaleMs: 24 * 3_600_000 });
    expect(sitemapApiCache("http://one.test").stats().budgetBytes).toBe(SITEMAP_API_BUDGET_BYTES);
    expect(sitemapApiCache("http://one.test")).toBe(sitemapApiCache("http://one.test"));
    expect(SITEMAP_API_TIMEOUT_MS).toBe(8_000);
    clearSitemapApiCache();
    clearSiteApiCache();
  });
});

describe("the sitemap routes", () => {
  let m: ApiMock;
  let respond: (url: URL) => MockReply;
  let register: () => MockReply;
  beforeEach(() => {
    respond = catalogueReply(ROWS);
    register = registerReply();
    m = createApiMock({ offered: RELEASE_A, respond: { listCatalogue: (u) => respond(u), listMotorways: () => register() } });
    mocks.push(m);
    clearSitemapApiCache();
    clearSiteApiCache();
    clearHeldSitemaps();
    clearHeldExits();
    clearHeldRoads();
    vi.stubEnv("VIAFREI_API_URL", API_BASE);
    vi.stubGlobal("fetch", (u: string, init: { headers: Record<string, string>; signal: AbortSignal }) => m.fetch(u, init));
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
    clearSitemapApiCache();
    clearSiteApiCache();
    clearHeldSitemaps();
    clearHeldExits();
    clearHeldRoads();
  });
  const ctx = (lang: string): APIContext => ({ params: { lang } }) as unknown as APIContext;
  const body = async (r: Response | Promise<Response>): Promise<{ status: number; text: string; degraded: string | null }> => {
    const res = await r;
    return { status: res.status, text: await res.text(), degraded: res.headers.get("x-vf-degraded") };
  };


  it("the index: the same files robots.txt names, dated from the catalogue, no charging file", async () => {
    // the catalogue answers that it holds none of the parted kinds: that is an answer, and the index has no part of them
    respond = catalogueReply({ ...ROWS, charging: [], fuel: [], stops: [] });
    const r = await body(indexRoute(ctx("de")) as Promise<Response>);
    expect(r.status).toBe(200);
    const days = { stations: "2026-12-01", roads: "2026-11-02" };
    expect(r.text).toBe(sitemapIndexXml(indexFiles(days.stations, days.roads)));
    expect(await readIndexDays(sitemapApiCache(API_BASE))).toEqual(days);
    const named = locs(r.text).map((u) => u.replace("https://viafrei.de", ""));
    expect(named.every((p) => ALL_SITEMAPS.includes(p as `/${string}`))).toBe(true);
    expect(named.some((p) => /charging|energy|fuel/u.test(p))).toBe(false);
    expect(r.text).not.toMatch(FUEL);
  });

  it("the index without the days of the lists: every file named, none with a day the lists would have given", async () => {
    const parts = catalogueReply({ charging: [], fuel: [], stops: [] });
    respond = (u) => (/\/(?:charging|fuel|stops)$/u.test(u.pathname) ? parts(u) : problem(503, "unavailable"));
    const r = await body(indexRoute(ctx("de")) as Promise<Response>);
    expect(r.text).toBe(sitemapIndexXml(indexFiles()));
  });

  it("a file whose writer fails is the last one kept, else the 503, and the log says it: never a 500 (viafrei-web#358)", async () => {
    const lines: string[] = [];
    const back = setLogSink((l) => lines.push(l));
    try {
      const fails = (): Promise<never> => Promise.reject(new Error("no slug"));
      const none = await body(sitemapInLang("sitemap-x", "fr", fails, 300));
      expect(none.status).toBe(503);
      expect((await body(sitemapInLang("sitemap-x", "de", () => Promise.resolve({ xml: "<a/>" }), 300))).degraded).toBeNull();
      sitemapOutdated("sitemap-x");
      expect(await body(sitemapInLang("sitemap-x", "de", fails, 300))).toEqual({ status: 200, text: "<a/>", degraded: "1" });
      expect(lines.filter((l) => l.includes("sitemap_write_failed") && l.includes("no slug") && l.includes("sitemap-x"))).toHaveLength(2);
    } finally {
      back();
    }
  });

  it("a kept or held file is the answer for the time its crawler is told to wait, then the list is asked for again (viafrei-web#358)", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    try {
      let asked = 0;
      let gives: SitemapWritten | null = { xml: "<a/>" };
      const get = () => body(sitemapInLang("sitemap-y", "de", () => (asked++, Promise.resolve(gives)), 300));
      const later = (s: number): void => void vi.setSystemTime(Date.now() + s * 1000);
      await get();
      for (const [answer, text] of [[null, "<a/>"], [{ xml: "<b/>", degraded: true }, "<b/>"]] as const) {
        gives = answer;
        sitemapOutdated("sitemap-y");
        const before = asked;
        for (let i = 0; i < 44; i++) expect(await get()).toEqual({ status: 200, text, degraded: "1" });
        later(299);
        await get();
        expect(asked - before).toBe(1);
        later(1);
        await get();
        expect(asked - before).toBe(2);
      }
      // a list read now ends it at once, and is fresh for the catalogue's own time
      gives = { xml: "<c/>" };
      later(300);
      expect(await get()).toEqual({ status: 200, text: "<c/>", degraded: null });
      later(301);
      expect(await get()).toEqual({ status: 200, text: "<c/>", degraded: null });
      expect(asked).toBe(6);
    } finally {
      vi.useRealTimers();
    }
  });

  it("robots.txt is the same with the switch on: every file, the parted kinds by their kind index alone", () => {
    const on = robotsBody({ VIAFREI_API_URL: API_BASE });
    expect(on).toBe(robotsBody({}));
    expect(on.split("\n").filter((l) => l.startsWith("Sitemap: "))).toHaveLength(ALL_SITEMAPS.length);
    expect(on).not.toMatch(/Sitemap: .*(?:energy|-\d+\.xml$)/mu);
  });

  it("the API failing: the last file this process built (degraded), else the 503 with its Retry-After", async () => {
    respond = () => problem(503, "unavailable");
    register = () => problem(503, "unavailable");
    const none = await stationsRoute(ctx("en"));
    expect((none as Response).status).toBe(503);
    expect((none as Response).headers.get("retry-after")).toBe("300");
    expect((await exitsRoute(ctx("en")) as Response).headers.get("retry-after")).toBe("180");
    respond = catalogueReply(ROWS);
    const good = await body(stationsRoute(ctx("en")) as Promise<Response>);
    expect(good.status).toBe(200);
    sitemapOutdated();
    clearSitemapApiCache();
    clearSiteApiCache();
    respond = () => problem(503, "unavailable");
    const held = await body(stationsRoute(ctx("en")) as Promise<Response>);
    expect(held).toEqual({ status: 200, text: good.text, degraded: "1" });
  });

  // viafrei-web#13 review: the exit pages' robots and the exit file read ONE list (`readExits`), so after one good read
  // a register that fails past the cache's day, answers a 4xx or holds no junction never makes them disagree
  it.each([
    ["a 4xx", () => problem(404, "not-found")],
    ["a register without junctions", registerReply([{ road: "A1", exits: [] }])],
    ["the API away", () => problem(503, "unavailable")],
  ] as const)("after one good read, %s: the page and the exit file give the same answer, from the held list", async (_, fail) => {
    const good = await body(exitsRoute(ctx("en")) as Promise<Response>);
    expect(good.status).toBe(200);
    expect(locs(good.text)).toEqual(["a1/exit-1-hamburg-horn", "a1/exit-2-hamburg-billstedt", "a7/exit-nesselwang"].map((x) => `https://viafrei.de/en/autobahn/${x}`));
    expect(await exitVerdict(sitemapApiCache(API_BASE), "a1", "exit-1-hamburg-horn")).toEqual(HORN);
    // a motorway has no exit when the register read now holds others' and none of its own
    const none = (): Promise<boolean[]> => Promise.all(["A1", "A320"].map((road) => hasNoExits(sitemapApiCache(API_BASE), road)));
    expect(await none()).toEqual([false, true]);
    // the cache's copy gone (its day over, or a new list refused) and the register failing
    sitemapOutdated();
    clearSitemapApiCache();
    clearSiteApiCache();
    register = fail;
    const held = await body(exitsRoute(ctx("en")) as Promise<Response>);
    expect(held).toEqual({ status: 200, text: good.text, degraded: "1" });
    // the held list says nothing of that
    expect(await none()).toEqual([false, false]);
    const after = sitemapApiCache(API_BASE);
    expect(await exitVerdict(after, "a1", "exit-1-hamburg-horn")).toEqual(HORN);
    expect(await exitVerdict(after, "a7", "exit-nesselwang")).toEqual({ road: "A7", slug: "exit-nesselwang" });
    expect(await exitVerdict(after, "a1", "exit-9-not-listed")).toBe("unlisted");
  });

  it("a newer list a page read last is the one the exit file holds too, never the file's own older body", async () => {
    expect((await exitsRoute(ctx("en")) as Response).status).toBe(200);
    clearSitemapApiCache();
    const passau = { road: "A3", slug: "exit-115-passau-nord" };
    register = registerReply([...REGISTER, { road: "A3", exits: [junction(4, "115", "AS Passau-Nord")] }]);
    expect(await exitVerdict(sitemapApiCache(API_BASE), "a3", passau.slug)).toEqual(passau);
    clearSitemapApiCache();
    register = () => problem(503, "unavailable");
    const held = await body(exitsRoute(ctx("en")) as Promise<Response>);
    expect(held.degraded).toBe("1");
    expect(locs(held.text)).toContain("https://viafrei.de/en/autobahn/a3/exit-115-passau-nord");
    expect(await exitVerdict(sitemapApiCache(API_BASE), "a3", passau.slug)).toEqual(passau);
  });

  it("no list ever read: the page has no verdict and the exit file is the 503, the same answer", async () => {
    register = () => problem(404, "not-found");
    expect(await exitVerdict(sitemapApiCache(API_BASE), "a1", "exit-1-hamburg-horn")).toBe("unknown");
    expect((await exitsRoute(ctx("en")) as Response).status).toBe(503);
  });

  it("a register without a junction is no list: unknown and the 503 in a fresh process, and asked again at once", async () => {
    register = registerReply([]);
    expect(await exitVerdict(sitemapApiCache(API_BASE), "a1", "exit-1-hamburg-horn")).toBe("unknown");
    expect((await exitsRoute(ctx("en")) as Response).status).toBe(503);
    // a 200, but no copy of it is kept: the next read asks the API and finds the list
    register = registerReply();
    expect(await exitVerdict(sitemapApiCache(API_BASE), "a1", "exit-1-hamburg-horn")).toEqual(HORN);
  });

  it("the traffic of the moment is never asked: the exit file and the verdict read the register alone", async () => {
    await exitsRoute(ctx("de"));
    await exitVerdict(sitemapApiCache(API_BASE), "a1", "exit-1-hamburg-horn");
    expect(m.calls.map((c) => `${c.url.pathname}${c.url.searchParams.get("with_exits") === "true" ? " with every junction" : ""}`)).toEqual(["/v1/motorways with every junction"]);
  });

  it("the road pages and the road file read ONE list, held when the catalogue fails", async () => {
    const good = await body(roadsRoute(ctx("de")) as Promise<Response>);
    expect(locs(good.text)).toEqual(["https://viafrei.de/de/road/b51", "https://viafrei.de/de/road/nw/l249"]);
    const asked = async (): Promise<readonly (boolean | null)[]> => Promise.all(["b51", "nw/l249", "b2"].map((id) => roadIsLasting(sitemapApiCache(API_BASE), id)));
    expect(await asked()).toEqual([true, true, false]);
    clearSitemapApiCache();
    sitemapOutdated();
    respond = () => problem(503, "unavailable");
    expect(await asked()).toEqual([true, true, false]);
    expect(await body(roadsRoute(ctx("de")) as Promise<Response>)).toEqual({ status: 200, text: good.text, degraded: "1" });
    clearHeldRoads();
    expect(await asked()).toEqual([null, null, null]);
  });

  it("another list a page has read is another file at once, the exits' and the roads': no page says one thing and its file another", async () => {
    const road = async (): Promise<readonly string[]> => locs((await body(roadsRoute(ctx("de")) as Promise<Response>)).text);
    const exit = async (): Promise<number> => locs((await body(exitsRoute(ctx("de")) as Promise<Response>)).text).length;
    expect([(await road()).length, await exit()]).toEqual([2, 3]);
    clearSitemapApiCache();
    respond = catalogueReply({ ...ROWS, roads: [ROWS.roads[0]!, { slug: "b2", lastModified: null, permanent: true }] });
    register = registerReply(REGISTER.slice(1));
    // the files are still fresh, but a page reads the lists anew
    expect(await roadIsLasting(sitemapApiCache(API_BASE), "b2")).toBe(true);
    expect(await exitVerdict(sitemapApiCache(API_BASE), "a1", "exit-1-hamburg-horn")).toBe("unlisted");
    expect([await road(), await exit()]).toEqual([["https://viafrei.de/de/road/b51", "https://viafrei.de/de/road/b2"], 1]);
  });

  it("the road file lists the lasting roads alone; an answer without one is no list and never an empty file", async () => {
    const passing = { slug: "b2", lastModified: "2026-11-03T08:00:00.000Z" };
    respond = catalogueReply({ ...ROWS, roads: [...ROWS.roads, passing, { ...passing, slug: "b3", permanent: false as unknown as true }] });
    const good = await body(roadsRoute(ctx("de")) as Promise<Response>);
    expect(locs(good.text)).toEqual(["https://viafrei.de/de/road/b51", "https://viafrei.de/de/road/nw/l249"]);
    // the API is up and its catalogue answers, but no road is lasting yet: the last file stands, marked degraded
    clearSitemapApiCache();
    sitemapOutdated();
    respond = catalogueReply({ ...ROWS, roads: [passing] });
    expect(await body(roadsRoute(ctx("de")) as Promise<Response>)).toEqual({ status: 200, text: good.text, degraded: "1" });
    // a process that never held one says so
    clearSitemapApiCache();
    clearHeldRoads();
    clearHeldSitemaps();
    expect(await roadIsLasting(sitemapApiCache(API_BASE), "b2")).toBeNull();
    expect((await roadsRoute(ctx("de")) as Response).status).toBe(503);
  });

  it("cold start: the exit list is asked once from the first request, so the first exit page under its short deadline reads it", async () => {
    warmExitList(API_BASE);
    warmExitList(API_BASE);
    await vi.waitFor(() => expect(m.calls.filter((c) => c.url.pathname === "/v1/motorways")).toHaveLength(1));
    await vi.waitFor(async () => expect(await exitVerdict(sitemapApiCache(API_BASE), "a1", "exit-1-hamburg-horn", 1)).toEqual(HORN));
    expect(m.calls.filter((c) => c.url.pathname === "/v1/motorways")).toHaveLength(1);
    // asked from every request of a process (idempotent), the way the station list is
    const mw = readFileSync(new URL("../src/middleware.ts", import.meta.url), "utf8");
    expect(mw).toMatch(/^  warmExitList\(env\.apiUrl\);$/mu);
  });

  it("cold start with the API failing: the exit list is asked again after each pause until it is held, then never again", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    try {
      const reads = (): number => m.calls.filter((c) => c.url.pathname === "/v1/motorways").length;
      const turns = async (): Promise<void> => {
        for (let i = 0; i < 50; i++) await new Promise((r) => setImmediate(r));
      };
      // a page's own read is not the warm-up's: the verdict is asked with no time to read
      const verdict = () => exitVerdict(sitemapApiCache(API_BASE), "a1", "exit-1-hamburg-horn", 1);
      register = () => problem(503, "unavailable");
      warmExitList(API_BASE);
      await turns();
      expect(reads()).toBe(1);
      expect(await verdict()).toBe("unknown");
      vi.advanceTimersByTime(EXITS_WARM_PAUSE_MS - 1);
      await turns();
      expect(reads()).toBe(1);
      vi.advanceTimersByTime(1);
      await turns();
      expect(reads()).toBe(2);
      register = registerReply();
      vi.advanceTimersByTime(EXITS_WARM_PAUSE_MS);
      await turns();
      expect(reads()).toBe(3);
      expect(await verdict()).toEqual(HORN);
      vi.advanceTimersByTime(EXITS_WARM_PAUSE_MS * 10);
      await turns();
      expect(reads()).toBe(3);
    } finally {
      vi.useRealTimers();
    }
  });

  it("cold start: the station catalogue is asked once from the first request, so a station page's short read finds it held", async () => {
    clearStationWarm();
    const cache = sitemapApiCache(API_BASE);
    const reads = (): number => m.calls.filter((c) => c.url.pathname === "/v1/catalogue/stations").length;
    warmStationIndex(cache, API_BASE);
    warmStationIndex(cache, API_BASE);
    await vi.waitFor(() => expect(reads()).toBeGreaterThan(0));
    const asked = reads();
    await vi.waitFor(async () => expect(await readStationIndex(cache, 1)).not.toBeNull());
    expect(reads()).toBe(asked);
    // the stations' sitemap and the index read the same address from the same cache: no second read of the list
    expect(await readCatalogue(cache, "stations")).not.toBeNull();
    expect(reads()).toBe(asked);
    expect(readFileSync(new URL("../src/lib/sitemap-files.ts", import.meta.url), "utf8")).toContain('readCatalogue(siteApiCache(apiUrl), "stations")');
    expect(readFileSync(new URL("../src/pages/sitemap-index.xml.ts", import.meta.url), "utf8")).toContain("readIndexDays(sitemapApiCache(env.apiUrl), siteApiCache(env.apiUrl))");
    expect(SITE_CACHE_RULES["/v1/catalogue/{kind}"]).toEqual({ ...CATALOGUE_RULE, only: { kind: "stations" } });
    const mw = readFileSync(new URL("../src/middleware.ts", import.meta.url), "utf8");
    expect(mw).toMatch(/^  warmStationIndex\(siteApiCache\(env\.apiUrl\), env\.apiUrl\);$/mu);
  });

  it("the site keeps the station catalogue for hours, the roads with a situation in force only for the default time", async () => {
    let clock = 0;
    const calls: string[] = [];
    const site = createApiCache({ baseUrl: API_BASE, env: {}, rules: SITE_CACHE_RULES, now: () => clock, fetchImpl: (u, i) => (calls.push(new URL(String(u)).pathname), m.fetch(u, i)) });
    const asks = (kind: string): number => calls.filter((p) => p === `/v1/catalogue/${kind}`).length;
    for (const kind of ["stations", "roads"] as const) await readCatalogue(site, kind);
    const before = [asks("stations"), asks("roads")];
    clock = DEFAULT_RULE.freshMs + 1;
    for (const kind of ["stations", "roads"] as const) await readCatalogue(site, kind);
    await vi.waitFor(() => expect(asks("roads")).toBeGreaterThan(before[1]!));
    expect(asks("stations")).toBe(before[0]);
  });

  it("what is no language of the site answers 404 before the API is asked", async () => {
    for (const r of [placesRoute, motorwaysRoute, exitsRoute, stationsRoute, roadsRoute, statesRoute]) expect(((await r(ctx("xx"))) as Response).status).toBe(404);
    expect(m.calls).toEqual([]);
  });

  it("the 22 languages cost one read and one kept file a list: the first writes it, nobody asks the API again while it is fresh", async () => {
    const routes = { places: placesRoute, motorways: motorwaysRoute, exits: exitsRoute, stations: stationsRoute, roads: roadsRoute, states: statesRoute };
    for (const [kind, route] of Object.entries(routes)) {
      // two rounds of every language, and the languages of a round all at once
      for (const round of [1, 2]) for (const r of await Promise.all(LIVE_LANGS.map((l) => body(route(ctx(l)) as Promise<Response>)))) expect([r.status, r.degraded], `${kind}, round ${String(round)}`).toEqual([200, null]);
      // not even when the lists' own cache has let go of the list
      clearSitemapApiCache();
      clearSiteApiCache();
    }
    // places, the motorways, their junctions, stations, roads, the Länder
    expect(m.calls).toHaveLength(6);
    expect(heldSitemaps().lists).toBe(6);
  });

  it("a file is written anew from the API's list after its time, and served from the kept one until then", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    try {
      const asked = async (): Promise<readonly string[]> => locs((await body(placesRoute(ctx("fr")) as Promise<Response>)).text);
      const first = await asked();
      respond = catalogueReply({ ...ROWS, places: [...ROWS.places, { slug: "bonn", lastModified: null }] });
      vi.advanceTimersByTime(CATALOGUE_RULE.freshMs - 1);
      expect(await asked()).toEqual(first);
      vi.advanceTimersByTime(1);
      clearSitemapApiCache();
      expect(await asked()).toEqual([...first, "https://viafrei.de/fr/place/bonn"]);
    } finally {
      vi.useRealTimers();
    }
  });
});

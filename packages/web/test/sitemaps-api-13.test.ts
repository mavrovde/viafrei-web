/**
 * The sitemaps from viafrei-api (viafrei-web#13, `WEB_API_SOURCES=sitemaps`): GET /v1/catalogue/{kind} (the proposal,
 * final, with its SYNTHETIC shape: no recorded answer exists) for the place, exit, station, road and Land files and the
 * index, and the recorded GET /v1/motorways for the motorway file. For the same input rows the API's path writes the
 * same files, byte for byte, as the digest's lists do. Every outcome: a list (several pages too), an empty one, a stale
 * one (the API failing, the site's cache holding it), one the API does not give (the held body, else the 503), one
 * that is malformed or does not add up; robots.txt and the index name the same de and en files and no charging file;
 * no fuel operation is asked and no Tankerkönig datum is written.
 */
import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { APIContext } from "astro";
import { createApiCache } from "../src/api/cache.js";
import { CATALOGUE_MAX_PAGES, CATALOGUE_RULE, SITEMAP_API_BUDGET_BYTES, SITEMAP_API_TIMEOUT_MS, clearHeldExits, clearSitemapApiCache, exitEntriesOf, exitListed, warmExitCatalogue, placeSlugsOf, readCatalogue, readIndexDays, readMotorwayRoads, roadEntriesOf, sitemapApiCache, stateEntriesOf, stationEntriesOf, type CatalogueRow, type SitemapCatalogueKind } from "../src/lib/sitemap-api.js";
import { fetchStationList } from "../src/lib/station.js";
import { fetchRoadList } from "../src/lib/road-page.js";
import { fetchStateList } from "../src/lib/state-page.js";
import { fetchPlaceIndex } from "../src/lib/place.js";
import { clearHeldSitemaps } from "../src/lib/sitemap-held.js";
import { ALL_SITEMAPS, SITEMAP_LANGS, exitsLangXml, indexFiles, motorwaysLangXml, placesLangXml, roadsLangXml, sitemapIndexXml, stationsLangXml, statesLangXml } from "../src/site/sitemaps.js";
import { STATES } from "../src/site/states.js";
import { robotsBody } from "../src/pages/robots.txt.js";
import { GET as placesRoute } from "../src/pages/sitemap-places-[lang].xml.js";
import { GET as motorwaysRoute } from "../src/pages/sitemap-motorways-[lang].xml.js";
import { GET as exitsRoute } from "../src/pages/sitemap-exits-[lang].xml.js";
import { GET as stationsRoute } from "../src/pages/sitemap-stations-[lang].xml.js";
import { GET as roadsRoute } from "../src/pages/sitemap-roads-[lang].xml.js";
import { GET as statesRoute } from "../src/pages/sitemap-states-[lang].xml.js";
import { GET as indexRoute } from "../src/pages/sitemap-index.xml.js";
import { API_BASE, createApiMock, problem, snapshotOf, type ApiMock, type MockReply } from "./api-mock.js";

/** Every Tankerkönig marker a file could carry: the name, the domain, the credit, a fuel station's page. */
const FUEL = /tankerk(?:ö|oe)nig|MTS-K|\/fuel\/|fuel-price|\be10\b|diesel/iu;
const locs = (xml: string): string[] => [...xml.matchAll(/<loc>([^<]+)<\/loc>/gu)].map((m) => m[1] ?? "");

/** The input rows, as the catalogue states them: an exit and a station changed at 00:30 Berlin, 23:30 UTC the day before. */
const ROWS: Readonly<Record<SitemapCatalogueKind, readonly CatalogueRow[]>> = {
  places: [{ slug: "berlin", lastModified: null }, { slug: "hamburg", lastModified: null }, { slug: "muenchen", lastModified: null }, { slug: "koeln", lastModified: "2026-12-01T10:00:00.000Z" }],
  exits: [
    { slug: "A1/exit-1-hamburg-horn", lastModified: "2026-11-30T23:30:00.000Z" },
    { slug: "A1/exit-2-hamburg-billstedt", lastModified: null },
    { slug: "A7/exit-nesselwang", lastModified: "2026-12-01T18:40:00.000Z" },
  ],
  stations: [{ slug: "aachen-hbf", lastModified: "2026-11-30T23:30:00.000Z" }, { slug: "koeln-hbf", lastModified: "2026-12-01T18:40:00.000Z" }],
  roads: [{ slug: "b51", lastModified: "2026-11-01T08:00:00.000Z" }, { slug: "nw/l249", lastModified: "2026-11-02T08:00:00.000Z" }],
  // the catalogue's Länder by slug; the file lists them by their code, as the digest's list does
  states: [...STATES].sort((a, b) => a.slug.localeCompare(b.slug)).map((s, i) => ({ slug: s.slug, lastModified: `2026-11-${String(10 + i).padStart(2, "0")}T12:00:00.000Z` })),
};
/** The same rows as the digest's lists state them (its days: the exits' Berlin day, the others' UTC day). */
const DIGEST: Readonly<Record<string, string>> = {
  "/internal/motorway/exits": "A1\texit-1-hamburg-horn\t2026-12-01\nA1\texit-2-hamburg-billstedt\t-\nA7\texit-nesselwang\t2026-12-01\n",
  "/internal/station/list": "aachen-hbf\t2026-11-30\tAachen Hbf\nkoeln-hbf\t2026-12-01\tKöln Hbf\n",
  "/internal/road/list": "b51\t2026-11-01\nnw/l249\t2026-11-02\n",
  "/internal/state/list": STATES.map((s) => `${s.slug}\t${ROWS.states.find((r) => r.slug === s.slug)?.lastModified?.slice(0, 10) ?? ""}\n`).join(""),
};
/** The exits as the digest's register stated the same rows (its days: the Berlin day). */
const REGISTER_EXITS = [
  { road: "A1", slug: "exit-1-hamburg-horn", day: "2026-12-01" },
  { road: "A1", slug: "exit-2-hamburg-billstedt", day: null },
  { road: "A7", slug: "exit-nesselwang", day: "2026-12-01" },
];
const ROADS = (snapshotOf<{ data: { road: string }[] }>("listMotorways")?.data ?? []).map((m) => m.road);
const digestHtml = (path: string): string | null =>
  path === "/internal/place/index"
    ? `<ul class="place-index">${ROWS.places.map((p) => `<li><a href="/de/place/${p.slug}">${p.slug}</a></li>`).join("")}</ul>`
    : path === "/internal/motorway/list"
      ? `<ul class="motorway-list">${ROADS.map((r) => `<li><a href="/de/autobahn/${r.toLowerCase()}">${r}</a></li>`).join("")}</ul>`
      : null;
const digestFetch = (u: string): Promise<Response> => {
  const path = new URL(u).pathname;
  const html = digestHtml(path);
  if (html !== null) return Promise.resolve(new Response(html, { headers: { "content-type": "text/html; charset=utf-8" } }));
  const text = DIGEST[path];
  return Promise.resolve(text === undefined ? new Response(null, { status: 404 }) : new Response(text, { headers: { "content-type": "text/plain; charset=utf-8" } }));
};
const digest = { baseUrl: "http://digest.test", timeoutMs: 1000, fetchImpl: digestFetch };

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
  it.each(SITEMAP_LANGS)("%s: places, motorways, exits, stations, roads and Länder byte for byte", async (lang) => {
    const { cache, m } = apiOf();
    const places = must(placeSlugsOf(must(await readCatalogue(cache, "places"))));
    expect(placesLangXml(lang, places)).toBe(placesLangXml(lang, must(await fetchPlaceIndex(digest)).map((p) => p.slug)));
    expect(motorwaysLangXml(lang, must(await readMotorwayRoads(cache)))).toBe(motorwaysLangXml(lang, ROADS));
    expect(exitsLangXml(lang, exitEntriesOf(must(await readCatalogue(cache, "exits"))))).toBe(exitsLangXml(lang, REGISTER_EXITS));
    expect(stationsLangXml(lang, must(stationEntriesOf(must(await readCatalogue(cache, "stations")))))).toBe(stationsLangXml(lang, must(await fetchStationList(digest))));
    expect(roadsLangXml(lang, must(roadEntriesOf(must(await readCatalogue(cache, "roads")))))).toBe(roadsLangXml(lang, must(await fetchRoadList(digest))));
    expect(statesLangXml(lang, must(stateEntriesOf(must(await readCatalogue(cache, "states")))))).toBe(statesLangXml(lang, must(await fetchStateList(digest))));
    // the places asked with the main app's floor; the catalogue asked once per kind, never the charging sites
    expect(m.calls.filter((c) => c.operationId === "listCatalogue").map((c) => `${c.url.pathname}?${c.url.searchParams.toString()}`)).toEqual([
      "/v1/catalogue/places?limit=50000&min_population=10000",
      "/v1/catalogue/exits?limit=50000",
      "/v1/catalogue/stations?limit=50000",
      "/v1/catalogue/roads?limit=50000",
      "/v1/catalogue/states?limit=50000",
    ]);
  });

  it("an exit's day is the Berlin day of its change, a station's the UTC day, as the digest's lists state them", () => {
    expect(exitEntriesOf(ROWS.exits)[0]).toEqual({ road: "A1", slug: "exit-1-hamburg-horn", day: "2026-12-01" });
    expect(must(stationEntriesOf(ROWS.stations))[0]).toEqual({ slug: "aachen-hbf", day: "2026-11-30" });
    // a lower-case road is the register's road; a record in no exit shape is left out, as the register's line is
    expect(exitEntriesOf([{ slug: "a3/exit-koeln-ost", lastModified: null }, { slug: "A3", lastModified: null }, { slug: "B51/exit-x", lastModified: null }, { slug: "A3/exit-x/y", lastModified: null }])).toEqual([{ road: "A3", slug: "exit-koeln-ost", day: null }]);
  });

  it("follows the catalogue's cursor and lists every page", async () => {
    const { cache, m } = apiOf({ listCatalogue: catalogueReply(ROWS, 5) });
    expect(must(await readCatalogue(cache, "states")).map((r) => r.slug)).toEqual(ROWS.states.map((r) => r.slug));
    expect(m.calls.map((c) => c.url.searchParams.get("cursor"))).toEqual([null, "5", "10", "15"]);
  });
});

describe("every outcome of a list", () => {
  it("empty: no file (the route's 503), never an empty urlset", async () => {
    const empty = { listCatalogue: catalogueReply({ places: [], stations: [], roads: [], states: [], exits: [] }) };
    expect(placeSlugsOf(must(await rowsOf("places", empty)))).toBeNull();
    expect(stationEntriesOf(must(await rowsOf("stations", empty)))).toBeNull();
    expect(roadEntriesOf(must(await rowsOf("roads", empty)))).toBeNull();
    expect(stateEntriesOf(must(await rowsOf("states", empty)))).toBeNull();
    // the exit file may be empty, as the register may (the digest's path writes it so)
    expect(exitEntriesOf(must(await rowsOf("exits", empty)))).toEqual([]);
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
  });
});

describe("the routes behind WEB_API_SOURCES=sitemaps", () => {
  let m: ApiMock;
  let respond: (url: URL) => MockReply;
  beforeEach(() => {
    respond = catalogueReply(ROWS);
    m = createApiMock({ respond: { listCatalogue: (u) => respond(u) } });
    mocks.push(m);
    clearSitemapApiCache();
    clearHeldSitemaps();
    clearHeldExits();
    vi.stubEnv("VIAFREI_API_URL", API_BASE);
    vi.stubEnv("WEB_API_SOURCES", "sitemaps,exit");
    vi.stubGlobal("fetch", (u: string, init: { headers: Record<string, string>; signal: AbortSignal }) => m.fetch(u, init));
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
    clearSitemapApiCache();
    clearHeldSitemaps();
    clearHeldExits();
  });
  const ctx = (lang: string): APIContext => ({ params: { lang } }) as unknown as APIContext;
  const body = async (r: Response | Promise<Response>): Promise<{ status: number; text: string; degraded: string | null }> => {
    const res = await r;
    return { status: res.status, text: await res.text(), degraded: res.headers.get("x-vf-degraded") };
  };

  it.each(SITEMAP_LANGS)("%s: every file from the API, the same as the digest's for the same rows, no fuel anywhere", async (lang) => {
    const files = await Promise.all([placesRoute, motorwaysRoute, exitsRoute, stationsRoute, roadsRoute, statesRoute].map(async (r) => body(r(ctx(lang)) as Promise<Response>)));
    expect(files.map((f) => f.status)).toEqual([200, 200, 200, 200, 200, 200]);
    expect(files.map((f) => f.text)).toEqual([
      placesLangXml(lang, must(await fetchPlaceIndex(digest)).map((p) => p.slug)),
      motorwaysLangXml(lang, ROADS),
      exitsLangXml(lang, REGISTER_EXITS),
      stationsLangXml(lang, must(await fetchStationList(digest))),
      roadsLangXml(lang, must(await fetchRoadList(digest))),
      statesLangXml(lang, must(await fetchStateList(digest))),
    ]);
    for (const f of files) {
      expect(f.text).not.toMatch(FUEL);
      for (const u of locs(f.text)) expect(u.startsWith(`https://viafrei.de/${lang}/`), u).toBe(true);
    }
    expect(m.calls.some((c) => /fuel|charging/u.test(c.url.pathname))).toBe(false);
  });

  it("switched off, the places file is the digest's list, the API asked nothing", async () => {
    vi.stubEnv("WEB_API_SOURCES", "");
    const asked: string[] = [];
    vi.stubGlobal("fetch", (u: string) => {
      asked.push(u);
      return digestFetch(u.replace(/^https?:\/\/[^/]+/u, "http://digest.test"));
    });
    const r = await body(placesRoute(ctx("de")) as Promise<Response>);
    expect(r.status).toBe(200);
    expect(r.text).toBe(placesLangXml("de", ROWS.places.map((p) => p.slug)));
    expect(asked.every((u) => !u.startsWith(API_BASE))).toBe(true);
  });

  it("the index: the same de and en files robots.txt names, dated from the catalogue, no charging file", async () => {
    const r = await body(indexRoute(ctx("de")) as Promise<Response>);
    expect(r.status).toBe(200);
    const days = { exits: "2026-12-01", stations: "2026-12-01", roads: "2026-11-02", states: "2026-11-25" };
    expect(r.text).toBe(sitemapIndexXml(indexFiles(days.exits, days.stations, days.roads, days.states)));
    expect(await readIndexDays(sitemapApiCache(API_BASE))).toEqual(days);
    const named = locs(r.text).map((u) => u.replace("https://viafrei.de", ""));
    expect(named.every((p) => ALL_SITEMAPS.includes(p as `/${string}`))).toBe(true);
    expect(named.some((p) => /charging|energy|fuel/u.test(p))).toBe(false);
    expect(r.text).not.toMatch(FUEL);
  });

  it("the index with no catalogue: the files' template days, as the digest's index when its lists do not answer", async () => {
    respond = () => problem(503, "unavailable");
    const r = await body(indexRoute(ctx("de")) as Promise<Response>);
    expect(r.text).toBe(sitemapIndexXml(indexFiles(null, null, null, null)));
  });

  it("robots.txt is the same with the switch on: the de and en files, no charging file", () => {
    const on = robotsBody({ VIAFREI_API_URL: API_BASE, WEB_API_SOURCES: "sitemaps" });
    expect(on).toBe(robotsBody({}));
    expect(on.split("\n").filter((l) => l.startsWith("Sitemap: "))).toHaveLength(15);
    expect(on).not.toMatch(/Sitemap: .*(?:charging|energy)/u);
  });

  it("the API failing: the last file this process built (degraded), else the 503 with its Retry-After", async () => {
    respond = () => problem(503, "unavailable");
    const none = await stationsRoute(ctx("en"));
    expect((none as Response).status).toBe(503);
    expect((none as Response).headers.get("retry-after")).toBe("300");
    expect((await exitsRoute(ctx("en")) as Response).headers.get("retry-after")).toBe("180");
    respond = catalogueReply(ROWS);
    const good = await body(stationsRoute(ctx("en")) as Promise<Response>);
    expect(good.status).toBe(200);
    clearSitemapApiCache();
    respond = () => problem(503, "unavailable");
    const held = await body(stationsRoute(ctx("en")) as Promise<Response>);
    expect(held).toEqual({ status: 200, text: good.text, degraded: "1" });
  });

  // viafrei-web#13 review: the exit pages' robots and the exit file read ONE list (`readExits`), so after one good read
  // a catalogue that fails past the cache's day, answers a 4xx or is malformed never makes them disagree
  it.each([
    ["a 4xx", () => problem(404, "not-found")],
    ["a malformed list", catalogueReply(ROWS, 50_000, { total: 99 })],
    ["the API away", () => problem(503, "unavailable")],
  ] as const)("after one good read, %s: the page and the exit file give the same answer, from the held list", async (_, fail) => {
    const cache = sitemapApiCache(API_BASE);
    const good = await body(exitsRoute(ctx("en")) as Promise<Response>);
    expect(good.status).toBe(200);
    expect(locs(good.text)).toContain("https://viafrei.de/en/autobahn/a1/exit-1-hamburg-horn");
    expect(await exitListed(cache, "a1", "exit-1-hamburg-horn")).toBe(true);
    // the cache's copy gone (its day over, or a new list refused) and the catalogue failing
    clearSitemapApiCache();
    respond = fail;
    const held = await body(exitsRoute(ctx("en")) as Promise<Response>);
    expect(held).toEqual({ status: 200, text: good.text, degraded: "1" });
    const after = sitemapApiCache(API_BASE);
    expect(await exitListed(after, "a1", "exit-1-hamburg-horn")).toBe(true);
    expect(await exitListed(after, "a7", "exit-nesselwang")).toBe(true);
    expect(await exitListed(after, "a1", "exit-9-not-listed")).toBe(false);
    expect(locs(held.text).some((u) => u.endsWith("/exit-9-not-listed"))).toBe(false);
  });

  it("a newer list a page read last is the one the exit file holds too, never the file's own older body", async () => {
    expect((await exitsRoute(ctx("en")) as Response).status).toBe(200);
    clearSitemapApiCache();
    respond = catalogueReply({ ...ROWS, exits: [...ROWS.exits, { slug: "A3/exit-115-passau-nord", lastModified: null }] });
    expect(await exitListed(sitemapApiCache(API_BASE), "a3", "exit-115-passau-nord")).toBe(true);
    clearSitemapApiCache();
    respond = () => problem(503, "unavailable");
    const held = await body(exitsRoute(ctx("en")) as Promise<Response>);
    expect(held.degraded).toBe("1");
    expect(locs(held.text)).toContain("https://viafrei.de/en/autobahn/a3/exit-115-passau-nord");
    expect(await exitListed(sitemapApiCache(API_BASE), "a3", "exit-115-passau-nord")).toBe(true);
  });

  it("no list ever read: the page is noindex and the exit file the 503, the same answer", async () => {
    respond = () => problem(404, "not-found");
    expect(await exitListed(sitemapApiCache(API_BASE), "a1", "exit-1-hamburg-horn")).toBe(false);
    expect((await exitsRoute(ctx("en")) as Response).status).toBe(503);
  });

  it("cold start: the exit catalogue is asked once from the first request, so the first exit page under its short deadline reads it", async () => {
    warmExitCatalogue(API_BASE);
    warmExitCatalogue(API_BASE);
    await vi.waitFor(() => expect(m.calls.filter((c) => c.url.pathname === "/v1/catalogue/exits")).toHaveLength(1));
    await vi.waitFor(async () => expect(await exitListed(sitemapApiCache(API_BASE), "a1", "exit-1-hamburg-horn", 1)).toBe(true));
    expect(m.calls.filter((c) => c.url.pathname === "/v1/catalogue/exits")).toHaveLength(1);
    // asked from every request of a process whose exit pages read the API (idempotent), the way the station list is
    const mw = readFileSync(new URL("../src/middleware.ts", import.meta.url), "utf8");
    expect(mw).toMatch(/if \(fromApi\(env, "exit"\)\) warmExitCatalogue\(env\.apiUrl\);/);
  });

  it("another language answers 404 before the API is asked", async () => {
    for (const r of [placesRoute, motorwaysRoute, exitsRoute, stationsRoute, roadsRoute, statesRoute]) expect(((await r(ctx("fr"))) as Response).status).toBe(404);
    expect(m.calls).toEqual([]);
  });
});

/**
 * The station page and catalogue from viafrei-api carry what today's carry (the station API gaps): each nearby stop's
 * lines and alerts, the station's DS100 and IFOPT beside its EVA, the catalogue at /<lang>/station by Land, and the
 * OpenStreetMap match's ODbL notice wherever a station only that match decided is shown. Each part is held to the main
 * app's own renderer (the pinned digest build) in every live language.
 * FIXTURES: the RECORDED production answers at Köln (`api-snapshots/`), the proposal's SYNTHETIC register record of Köln
 * Hbf, and the SYNTHETIC catalogue, stops, lines and alerts each case names.
 */
import { all, first, text } from "@viafrei/design/testing";
import { afterEach, describe, expect, it } from "vitest";
import { createApiCache } from "../src/api/cache.js";
import type { BlockRead } from "../src/blocks/common.js";
import { linkedStationSlugs, OSM_STATION_FAMILY, osmNoticeOf, osmStationNoticeHtml, withLinkedOsmNotice } from "../src/features/station/osm-notice.js";
import { readHeldCatalogue } from "../src/features/search/store.js";
import { indexStationsOf, readStationIndex, renderStationIndex, searchIndex } from "../src/blocks/station-index.js";
import { codesOf } from "../src/features/station/head.js";
import { renderStationPage } from "../src/features/station/page.js";
import type { StationReads } from "../src/features/station/read.js";
import { stationOsmOf } from "../src/features/station/sections.js";
import type { Attribution } from "../src/shared/answer-meta.js";
import { resolveStationPageFromApi } from "../src/features/station/resolve.js";
import { resolveStationIndexFromApi } from "../src/features/station/resolve-index.js";
import { resolvePlacePageFromApi } from "./place-page-api.js";
import { placeCardsArea } from "../src/features/place/set.js";
import { stationLinksOf } from "../src/features/place/station-links.js";
import { LIVE_LANGS, type Lang } from "../src/site/pages.js";
import { API_BASE, UNRECORDED, createApiMock, snapshotOf, type ApiMock, type MockReply } from "./api-mock.js";
import { appReference } from "./app-reference.js";
const { renderStationIndex: todaysIndex } = await appReference(import.meta.url, "digest:src/presentation/station-page-html.js");
const { osmStationAttribution, osmStationNoticeHtml: todaysNotice } = await appReference(import.meta.url, "digest:src/presentation/osm-station-notice.js");
const { stopAlertsHtml: todaysStopAlerts } = await appReference(import.meta.url, "digest:src/presentation/station-nearby-html.js");
const { setStationSlugs } = await appReference(import.meta.url, "digest:src/analysis/station-slugs.js");
const { registerLine } = await appReference(import.meta.url, "digest:src/cards/shared/judge.js");

type Env = { data: unknown; meta: Record<string, unknown> & { generatedAt: string; attribution: Attribution[] } };
const snap = (id: string): Env => {
  const s = snapshotOf<Env>(id);
  if (s === undefined) throw new Error(`no recorded ${id}`);
  return structuredClone(s);
};
const ok = (body: unknown): MockReply => ({ status: 200, body });
const NOW = new Date(snap("getStationPage").meta.generatedAt);
const metaOf = (e: Env): BlockRead["meta"] => ({ ...(e.meta as unknown as BlockRead["meta"]), notesByFamily: {} });
const read = (e: Env): BlockRead => ({ data: e.data, meta: metaOf(e), heldS: 0, heldMs: 0, stale: false }) as unknown as BlockRead;

/** The match's credit as the API gives it: the register's German line (today's `registerLine`), its link and licence. */
const TODAY_OSM = osmStationAttribution() as { text: string; url: string | null };
const OSM: Attribution = {
  family: OSM_STATION_FAMILY,
  domain: "transit",
  publisher: "OpenStreetMap-Mitwirkende",
  text: TODAY_OSM.text,
  licence: "ODbL 1.0",
  licenceUrl: "https://opendatacommons.org/licenses/odbl/1-0/",
  shareAlike: true,
  shareAlikeOffer: "https://viafrei.de/impressum",
  termsUrl: null,
  sourceUrl: TODAY_OSM.url,
};

let mocks: ApiMock[] = [];
afterEach(() => {
  for (const m of mocks) m.assertClean();
  mocks = [];
});

// ---------------------------------------------------------------- the ODbL notice

/** Only what a reader reads: tags gone, entities read. */
const plain = (h: string): string => text(first(`<div>${h}</div>`, "div") ?? (() => { throw new Error("no div"); })());

describe("the OpenStreetMap match's notice: today's words in every live language", () => {
  const meta = metaOf({ ...snap("getStationPage"), meta: { ...snap("getStationPage").meta, attribution: [OSM] } });

  it.each(LIVE_LANGS)("%s: the line, the offer and the Impressum link read as today's, once, marked", (lang) => {
    const mine = osmStationNoticeHtml(lang, meta, OSM);
    const today = todaysNotice(lang) as string;
    expect(plain(mine)).toBe(plain(today));
    expect(all(mine, "a").map((a) => a.attrs["href"]).at(-1)).toBe(all(today, "a").map((a) => a.attrs["href"]).at(-1));
    expect(mine).toMatch(/^<div class="credit-osmst" data-osm-stations="1">/u);
    expect(mine.match(/data-osm-stations/gu)).toHaveLength(1);
  });

  it("named and credited: the notice; named without its credit: unshowable; not named: none", () => {
    expect(osmNoticeOf(true, meta)).toEqual(OSM);
    expect(osmNoticeOf(true, { ...meta, attribution: [] })).toBe("unshowable");
    expect(osmNoticeOf(false, meta)).toBeNull();
  });
});

// ---------------------------------------------------------------- the page

type Section = Record<string, unknown> & { id: string };
type Example = { header: Record<string, unknown>; flags: string[]; steplessAccess: string };
const EXAMPLE = UNRECORDED.keys["getStationPage.stationId"]?.["x-example"] as Example;
/** The recorded page answer with the SYNTHETIC register record, matched to OpenStreetMap when `osm` says so. */
const pageOf = (osm: "none" | "credited" | "uncredited"): Env => {
  const s = snap("getStationPage");
  for (const x of (s.data as { sections: Section[] }).sections) if (x.id === "header") x["header"] = { ...EXAMPLE.header };
  if (osm !== "none") (s.data as Record<string, unknown>)["odblDatabases"] = ["OpenStreetMap"];
  if (osm === "credited") s.meta.attribution = [...s.meta.attribution, OSM];
  return s;
};
const page = (lang: Lang, p: Env, o: Partial<StationReads> = {}): string | null => renderStationPage(lang, { page: read(p), board: null, lifts: null, ...o }, NOW)?.html ?? null;

describe("the station page of a station the match alone decided carries today's notice", () => {
  it.each(LIVE_LANGS)("%s: once, at the end of the sources card", (lang) => {
    const html = page(lang, pageOf("credited")) ?? "";
    expect(html.match(/data-osm-stations/gu)).toHaveLength(1);
    const sources = /<section[^>]*id="station-sources"[\s\S]*?<\/section>/u.exec(html)?.[0] ?? "";
    expect(plain(sources)).toContain(plain(todaysNotice(lang) as string));
  });

  it("a station the register knows carries none; one matched without its credit is not shown", () => {
    expect(page("de", pageOf("none"))).not.toMatch(/data-osm-stations|ODbL/u);
    expect(stationOsmOf(read(pageOf("uncredited")))).toBe("unshowable");
    expect(page("de", pageOf("uncredited"))).toBeNull();
  });

  it("the resolver answers no page for a match without its credit, never one without the notice", async () => {
    const m = createApiMock({ fields: ["StopBoard.slug", "StopBoard.pageKeys"], respond: { getStationPage: () => ok(pageOf("uncredited")) } });
    mocks.push(m);
    const a = await resolveStationPageFromApi("de", "koeln-hbf", { cache: createApiCache({ baseUrl: API_BASE, fetchImpl: m.fetch, env: {} }), now: () => NOW });
    expect(a.state).toBe("untold");
  });

  it("the codes: EVA, DS100 and IFOPT as today's head prints them, each only when known", () => {
    const h = { eva: "8000207", ds100: "KK", ifopt: "de:05315:11201" } as unknown as Parameters<typeof codesOf>[0];
    expect(codesOf(h)).toEqual(["EVA 8000207", "DS100 KK", "IFOPT de:05315:11201"]);
    expect(codesOf({ ...h, ds100: null } as typeof h)).toEqual(["EVA 8000207", "IFOPT de:05315:11201"]);
    // one untranslated span holding the three codes, nothing else inside it
    const codes = all(page("de", pageOf("none")) ?? "", 'span[translate="no"]').find((x) => text(x).startsWith("EVA "));
    expect(codes === undefined ? null : [text(codes), codes.children.every((c) => !("tag" in c))]).toEqual(["EVA 8000207 · DS100 KK · IFOPT de:05315:11201", true]);
  });
});

// ---------------------------------------------------------------- the stops nearby: lines and alerts

const dep = (min: number, line: string) => ({ ...(snap("listStopBoards").data as { stops: { departures: Record<string, unknown>[] }[] }).stops.flatMap((s) => s.departures)[0], line, destination: `Ziel ${line}`, plannedAt: new Date(NOW.getTime() + min * 60_000).toISOString(), expectedAt: null, delayMin: null, realtime: false });
const ALERT = { header: "Wegen Bauarbeiten hält die Linie 16 nicht an dieser Haltestelle", lines: ["16"], until: "2026-12-03T22:00:00Z" };
const OPEN = { header: "Aufzug außer Betrieb", lines: [], until: null };
const STOPS = {
  stops: [
    { id: "1:de:05315:11213:1:1", stopId: "de:05315:11213:1:1", name: "Breslauer Platz", slug: null, distanceM: 230, location: { lat: 50.94, lon: 6.96 }, departures: [dep(2, "16")], lines: [{ line: "16", mode: "tram" }, { line: "18", mode: "tram" }], alerts: [ALERT, OPEN] },
    { id: "1:de:05315:11211:1:11", stopId: "de:05315:11211:1:11", name: "Dom/Hbf", slug: null, distanceM: 75, location: { lat: 50.94, lon: 6.96 }, departures: [dep(3, "5")], lines: [], alerts: [] },
  ],
};
const nearbyCard = (lang: Lang): string => {
  const html = page(lang, pageOf("none"), { stops: read({ ...snap("listStopBoards"), data: STOPS }) }) ?? "";
  return /<article[^>]*id="pcard-station-nearby"[\s\S]*?<\/article>/u.exec(html)?.[0] ?? "";
};

describe("each stop nearby carries its lines and its alerts as today's", () => {
  it.each(LIVE_LANGS)("%s: the alerts naming the stop, byte for byte today's list", (lang) => {
    const today = todaysStopAlerts(lang, { alerts: [ALERT, OPEN].map((a) => ({ header: a.header, until: a.until === null ? null : new Date(a.until) })) }, NOW) as string;
    expect(nearbyCard(lang)).toContain(today);
  });

  it("the lines after the walk as badges; a stop without lines has none; an alert marks the card", () => {
    const card = nearbyCard("de");
    const metas = all(card, ".stlive__stopmeta");
    expect(metas.map((m) => all(m, ".pcard__badge").map((x) => `${text(x)}:${x.attrs["data-mode"] ?? ""}`))).toEqual([[], ["16:regional", "18:tram"]]); // a line's departure names its mode (the recorded one is regional), else the line's own
    expect(card).toContain("pcard--attention");
  });

  it("a page in another language says the alert's words are German only", () => {
    expect(all(nearbyCard("en"), ".pcard__note").length).toBeGreaterThan(0);
    expect(all(nearbyCard("de"), ".pcard__note")).toEqual([]);
  });
});

// ---------------------------------------------------------------- the catalogue

type Row = { slug: string; name: string; town: string | null; category: number | null; land: string | null; municipalityCode: string | null; sourceFamily: string; odblDatabases: string[] };
const row = (slug: string, name: string, ags: string | null, category: number | null, family = "db_stada", osm = false): Row => ({
  slug,
  name,
  town: name.split(" ")[0] ?? null,
  category,
  land: ags === null ? null : ({ "05": "Nordrhein-Westfalen", "09": "Bayern", "11": "Berlin" } as Record<string, string>)[ags.slice(0, 2)] ?? null,
  municipalityCode: ags,
  sourceFamily: family,
  odblDatabases: osm ? ["OpenStreetMap"] : [],
});
const ROWS: Row[] = [
  row("koeln-hbf", "Köln Hbf", "05315000", 1),
  row("koeln-messe-deutz", "Köln Messe/Deutz", "05315000", 2),
  row("koeln-ehrenfeld", "Köln-Ehrenfeld", "05315000", 4),
  row("muenchen-hbf", "München Hbf", "09162000", 1),
  row("muenchen-marienplatz", "München Marienplatz", "09162000", null, "delfi_static"),
  row("berlin-hbf", "Berlin Hbf", "11000000", 1),
  row("irgendwo", "Irgendwo", null, 6),
];
const OSM_ROW = row("koeln-neumarkt", "Köln Neumarkt", "05315000", null, "delfi_static", true);
/** A recorded credit, the shape the catalogue's lines are given in. */
const RECORDED_CREDIT = snap("getStationPage").meta.attribution.find((a) => a.family === "delfi_static") as Attribution;
/** The zHV's line as the register words it (today's `registerLine("delfi_zhv")`): the API credits it for the stations the zHV keys. */
const ZHV: Attribution = { ...RECORDED_CREDIT, family: "delfi_zhv", publisher: "DELFI e.V. (zentrales Haltestellenverzeichnis)", text: (registerLine("delfi_zhv") as { text: string }).text };
const catalogue = (rows: Row[], osm = true): Env => {
  const e = snap("getStationPage");
  const db: Attribution = { ...RECORDED_CREDIT, family: "db_stada", publisher: "DB InfraGO AG", text: "Stationsdaten: DB InfraGO AG, CC BY 4.0" };
  // as the API credits: StaDa, the zHV when a station it keys is listed, the match when a matched one is
  const zhv = rows.some((r) => r.sourceFamily === "delfi_static") ? [ZHV] : [];
  return { data: { kind: "stations", total: rows.length, items: rows }, meta: { ...e.meta, attribution: [db, ...zhv, ...(osm ? [OSM] : [])] } };
};
/** Today's rows for the same stations (`station_index`'s columns). */
const todaysRows = (rows: Row[]) => rows.map((r) => ({ slug: r.slug, name: r.name, city: r.town, category: r.category, federal_state: r.land, municipality_code: r.municipalityCode, source_id: r.sourceFamily, osm_decided: r.odblDatabases.length > 0, ifopt: null, lat: null, lon: null }));
/** The catalogue up to its credits: the lead, the search, the Länder or the hits. */
const body = (h: string): string => h.replace(/<footer class="pcard__foot">[\s\S]*$/u, "").replace(/<div class="credit-osmst"[\s\S]*$/u, "");

describe("the catalogue at /<lang>/station is today's", () => {
  const queries: [string, { q: string; land: string | null }][] = [
    ["the Länder", { q: "", land: null }],
    ["one Land", { q: "", land: "05" }],
    ["a search", { q: "koln", land: null }],
    ["a search with nothing found", { q: "Xyz", land: null }],
  ];
  it.each(LIVE_LANGS.flatMap((lang) => queries.map(([n, q]) => [lang, n, q] as const)))("%s, %s: byte for byte today's body", (lang, _n, q) => {
    setStationSlugs(todaysRows(ROWS));
    const mine = renderStationIndex(lang, read(catalogue(ROWS)), q) ?? "";
    const today = todaysIndex(lang, todaysRows(ROWS), q) as string;
    // today's page counts the stations without a municipality key and links none of them: here they stand in their group
    const whole = `<section class="stpage-land"><h3>–</h3><ul class="stpage-list"><li><a href="/${lang}/station/irgendwo" translate="no">Irgendwo</a></li></ul>`;
    if (q.q === "" && q.land === null) expect(body(mine)).toContain(whole);
    expect(body(mine).replace(whole, whole.replace(/<ul.*<\/ul>/u, ""))).toBe(body(today));
    expect(mine).not.toContain("data-osm-stations");
  });

  it("the search finds by either fold, the largest first, as today's", () => {
    const rows = indexStationsOf(catalogue(ROWS).data) ?? [];
    expect(searchIndex(rows, "muenchen").map((r) => r.slug)).toEqual(["muenchen-hbf", "muenchen-marienplatz"]);
    expect(searchIndex(rows, "koln").map((r) => r.slug)).toEqual(["koeln-hbf", "koeln-messe-deutz", "koeln-ehrenfeld"]);
  });

  it("credits the families its stations are read from, once each; never the match's line outside its notice", () => {
    const foot = /<footer class="pcard__foot">[\s\S]*?<\/footer>/u.exec(renderStationIndex("de", read(catalogue(ROWS)), { q: "", land: null }) ?? "")?.[0] ?? "";
    expect(foot).toContain("Stationsdaten: DB InfraGO AG");
    expect(ZHV.text).toMatch(/^Haltestellendaten: DELFI e\.V\. \(zentrales Haltestellenverzeichnis\)/u);
    expect(foot).toContain(ZHV.text);
    expect(foot).not.toContain(OSM.text);
    const onlyDb = /<footer[\s\S]*?<\/footer>/u.exec(renderStationIndex("de", read(catalogue(ROWS.filter((r) => r.sourceFamily === "db_stada"))), { q: "", land: null }) ?? "")?.[0] ?? "";
    expect(onlyDb).not.toContain(ZHV.text);
  });

  it.each(LIVE_LANGS)("%s: a list showing a station the match decided ends with today's notice, once", (lang) => {
    const rows = [...ROWS, OSM_ROW];
    setStationSlugs(todaysRows(rows));
    const q = { q: "", land: "05" };
    const mine = renderStationIndex(lang, read(catalogue(rows)), q) ?? "";
    const today = todaysIndex(lang, todaysRows(rows), q) as string;
    expect(mine.match(/data-osm-stations/gu)).toHaveLength(1);
    expect(mine).toMatch(/<\/div><\/section>$/u);
    expect(plain(/<div class="credit-osmst"[\s\S]*<\/div>/u.exec(mine)?.[0] ?? "")).toBe(plain(/<div class="credit-osmst"[\s\S]*<\/div>/u.exec(today)?.[0] ?? "x"));
  });

  it("a Land list not showing the matched station carries no notice; a shown one without its credit is no page", () => {
    const rows = [...ROWS, OSM_ROW];
    expect(renderStationIndex("de", read(catalogue(rows)), { q: "", land: "09" })).not.toContain("data-osm-stations");
    expect(renderStationIndex("de", read(catalogue(rows, false)), { q: "", land: "05" })).toBeNull();
  });

  it("the resolver reads the catalogue and answers the page, its choice a variant", async () => {
    const m = createApiMock({ respond: { listCatalogue: () => ok(catalogue(ROWS)) } });
    mocks.push(m);
    const cache = createApiCache({ baseUrl: API_BASE, fetchImpl: m.fetch, env: {} });
    const a = await resolveStationIndexFromApi("de", { cache, timeoutMs: 1_000 }, new URLSearchParams("land=05"));
    expect(a.kind).toBe("page");
    if (a.kind !== "page") return;
    expect(a.variant).toBe(true);
    expect(all(a.html, ".stpage-list a").map((x) => text(x))).toEqual(["Köln Hbf", "Köln Messe/Deutz", "Köln-Ehrenfeld"]);
  });

  it("the catalogue failing is no page, never an empty catalogue", async () => {
    const m = createApiMock({ respond: { listCatalogue: () => ({ status: 503, body: { type: "about:blank", title: "unavailable", status: 503 } }) } });
    mocks.push(m);
    const a = await resolveStationIndexFromApi("de", { cache: createApiCache({ baseUrl: API_BASE, fetchImpl: m.fetch, env: {} }), timeoutMs: 1_000 });
    expect(a.kind).toBe("unavailable");
  });
});

describe("the held catalogue credits every page's families, once each", () => {
  it("a family only the second page credits is credited; one both pages credit once", async () => {
    const rows = [...ROWS, OSM_ROW];
    const one = catalogue(rows.slice(0, 4), false);
    const two = catalogue(rows.slice(4));
    const pageOf2 = (e: Env, next: string | null): Env => ({ data: { ...(e.data as object), total: rows.length }, meta: { ...e.meta, attribution: e.meta.attribution.filter((a) => next === null || a.family === "db_stada"), page: next === null ? { hasMore: false } : { hasMore: true, nextCursor: next } } });
    const m = createApiMock({ respond: { listCatalogue: (url) => ok(url.searchParams.get("cursor") === "c2" ? pageOf2(two, null) : pageOf2(one, "c2")) } });
    mocks.push(m);
    const r = await readHeldCatalogue(createApiCache({ baseUrl: API_BASE, fetchImpl: m.fetch, env: {} }), "stations");
    expect(r?.meta.attribution.map((a) => a.family)).toEqual(["db_stada", "delfi_zhv", OSM_STATION_FAMILY]);
    expect(indexStationsOf(r?.data)).toHaveLength(rows.length);
    // the matched station shown on the merged list carries its notice: its credit came with the second page
    expect(renderStationIndex("de", r as BlockRead, { q: "", land: "05" })).toContain("data-osm-stations");
  });
});

describe("the held catalogue is read within the caller's time", () => {
  it("the caller's timeout when given, the held search's otherwise", async () => {
    const m = createApiMock({ respond: { listCatalogue: () => ok(catalogue(ROWS)) } });
    mocks.push(m);
    const base = createApiCache({ baseUrl: API_BASE, fetchImpl: m.fetch, env: {} });
    const asked: (number | undefined)[] = [];
    const cache = new Proxy(base, { get: (c, k) => (k === "get" ? (path: string, q: unknown, o: { timeoutMs?: number }) => (asked.push(o.timeoutMs), c.get(path as never, q as never, o as never)) : Reflect.get(c, k)) });
    await readHeldCatalogue(cache, "stations", { timeoutMs: 1_234 });
    await readHeldCatalogue(cache, "stations");
    await readStationIndex(cache, 2_345);
    expect(asked[0]).toBe(1_234);
    expect(asked.at(-1)).toBe(2_345);
    expect(asked[1]).not.toBe(1_234);
    expect(typeof asked[1]).toBe("number");
  });
});

// ---------------------------------------------------------------- a neighbour the match decided

describe("a station page linking a neighbour the match alone decided carries today's notice", () => {
  /** The recorded stations around Köln, the first two with their pages (SYNTHETIC slugs). */
  const STATIONS = (() => {
    const s = snap("listStations");
    const rows = s.data as Record<string, unknown>[];
    rows[0] = { ...rows[0], slug: "koeln-dom-hbf" };
    rows[1] = { ...rows[1], slug: "koeln-neumarkt" };
    return s;
  })();
  const neighbours = [row("koeln-dom-hbf", "Köln Dom/Hbf", "05315000", null, "delfi_static"), OSM_ROW, ...ROWS];
  const resolve = async (cat: Env | null, p: Env = pageOf("none")) => {
    const m = createApiMock({ fields: ["StopBoard.slug", "StopBoard.pageKeys"], respond: { getStationPage: () => ok(p), listStations: () => ok(STATIONS), listCatalogue: () => (cat === null ? { status: 503, body: { type: "about:blank", title: "unavailable", status: 503 } } : ok(cat)) } });
    mocks.push(m);
    return resolveStationPageFromApi("de", "koeln-hbf", { cache: createApiCache({ baseUrl: API_BASE, fetchImpl: m.fetch, env: {} }), now: () => NOW });
  };

  it("the neighbour linked and credited: the notice once, at the page's end, today's words", async () => {
    const cat = catalogue(neighbours);
    // the catalogue's notes are other sources', as its split says
    const a = await resolve({ ...cat, meta: { ...cat.meta, notesByFamily: { kvb_aufzugsstoerung: metaOf(cat).notes } } } as Env);
    expect(a.state).toBe("current");
    if (a.state !== "current") return;
    expect(linkedStationSlugs("de", a.html)).toContain("koeln-neumarkt");
    expect(a.html.match(/data-osm-stations/gu)).toHaveLength(1);
    const notice = /<div class="credit-osmst"[\s\S]*?<\/p><\/div>/u.exec(a.html)?.[0] ?? "";
    expect(plain(notice)).toBe(plain(todaysNotice("de") as string));
    expect(a.html.endsWith(`${notice}</section>`) || a.html.endsWith(`${notice}</article>`) || a.html.endsWith(`${notice}</div>`)).toBe(true);
  });

  it("the neighbour decided but the match not credited, or the catalogue unread: no page", async () => {
    expect((await resolve(catalogue(neighbours, false))).state).toBe("untold");
    expect((await resolve(null)).state).toBe("untold");
  });

  it("no linked neighbour decided by the match: no notice", async () => {
    const a = await resolve(catalogue([row("koeln-dom-hbf", "Köln Dom/Hbf", "05315000", null, "delfi_static"), { ...OSM_ROW, odblDatabases: [] }, ...ROWS]));
    expect(a.state === "current" ? a.html : "x").not.toContain("data-osm-stations");
  });

  it("the notice of a linked neighbour stands alone, so it prints the match's own note and one the catalogue gives to no source", () => {
    const cat = catalogue(neighbours);
    const notes = (...condition: string[]) => ({ condition, purpose: [] });
    const meta = { ...metaOf(cat), notes: notes("Own note", "Another's note", "Caveat"), notesByFamily: { [OSM_STATION_FAMILY]: notes("Own note"), other: notes("Another's note") } };
    const html = withLinkedOsmNotice("de", "<section><a href=\"/de/station/koeln-neumarkt\">Köln Neumarkt</a></section>", { data: cat.data, meta }) ?? "";
    expect(all(html, ".credit__note").map(text)).toEqual(["Own note", "Caveat"]);
    // beside the other lines of its answer the notice leaves the caveat to them
    expect(all(osmStationNoticeHtml("de", meta, OSM), ".credit__note").map(text)).toEqual(["Own note"]);
  });

  it("a fragment carrying the notice already gets no second, whatever it links", () => {
    const cat = catalogue(neighbours);
    const html = `<section><a href="/de/station/koeln-neumarkt">Köln Neumarkt</a>${osmStationNoticeHtml("de", metaOf(cat), OSM)}</section>`;
    expect(withLinkedOsmNotice("de", html, { data: cat.data, meta: metaOf(cat) })).toBe(html);
    const bare = "<section><a href=\"/de/station/koeln-neumarkt\">Köln Neumarkt</a></section>";
    expect(withLinkedOsmNotice("de", bare, { data: cat.data, meta: metaOf(cat) })?.match(/data-osm-stations/gu)).toHaveLength(1);
  });

  it("the station itself matched and a matched neighbour: one notice, never two", async () => {
    const a = await resolve(catalogue(neighbours), pageOf("credited"));
    expect(a.state === "current" ? a.html.match(/data-osm-stations/gu)?.length : 0).toBe(1);
  });
});

// ---------------------------------------------------------------- the place cards' stations card

describe("the stations card links a stop's page against the held catalogue, a matched one with today's notice", () => {
  /** The stop boards' stops with their pages (the proposed `StopBoard.slug`, SYNTHETIC), Köln Rathaus the one the match decided. */
  const SLUG = ["StopBoard.slug"];
  const MATCHED = row("koeln-rathaus", "Köln Rathaus", "05315000", null, "delfi_static", true);
  const UNREAD: MockReply = { status: 503, body: { type: "about:blank", title: "unavailable", status: 503 } };
  const mock = (cat: Env | null) => {
    const m = createApiMock({ fields: SLUG, respond: { listCatalogue: () => (cat === null ? UNREAD : ok(cat)) } });
    mocks.push(m);
    return { m, cache: createApiCache({ baseUrl: API_BASE, fetchImpl: m.fetch, env: {} }) };
  };
  const placePage = async (cat: Env | null): Promise<string> => {
    const a = await resolvePlacePageFromApi("de", "koeln", { cache: mock(cat).cache, now: () => NOW });
    if (a?.state !== "current") throw new Error(`no place page: ${String(a?.state)}`);
    return a.place.html;
  };
  const card = (html: string): string => /<article class="pcard[^"]*" id="pcard-stations"[\s\S]*?<\/article>/u.exec(html)?.[0] ?? "";
  const links = (html: string): string[] => all(card(html), ".pcard__stop a").map((x) => x.attrs["href"] ?? "");
  const notices = (html: string): number => html.match(/data-osm-stations/gu)?.length ?? 0;

  it("the place page: the matched stop linked, the notice once, in the card's foot, today's words", async () => {
    const html = await placePage(catalogue([MATCHED, ...ROWS]));
    expect(links(html)).toContain("/de/station/koeln-rathaus");
    expect(notices(html)).toBe(1);
    const foot = first(card(html), "footer.pcard__foot");
    expect(foot === null ? 0 : all(foot, "[data-osm-stations]").length).toBe(1);
    const notice = /<div class="credit-osmst"[\s\S]*?<\/p><\/div>/u.exec(card(html))?.[0] ?? "";
    expect(plain(notice)).toBe(plain(todaysNotice("de") as string));
  });

  it("no stop's page the match decided: each linked, no notice", async () => {
    const html = await placePage(catalogue([{ ...MATCHED, odblDatabases: [] }, ...ROWS]));
    expect(links(html)).toContain("/de/station/koeln-rathaus");
    expect(links(html).length).toBeGreaterThan(1);
    expect(notices(html)).toBe(0);
  });

  it("the matched stop's credit missing from the catalogue: that stop named, not linked, the others linked; no notice, the page served", async () => {
    const credited = links(await placePage(catalogue([MATCHED, ...ROWS])));
    const html = await placePage(catalogue([MATCHED, ...ROWS], false));
    expect(links(html)).toEqual(credited.filter((h) => h !== "/de/station/koeln-rathaus"));
    expect(all(card(html), ".pcard__stop").map((x) => text(x))).toContain("Köln Rathaus");
    expect(notices(html)).toBe(0);
  });

  it("the catalogue unread: every stop named, none linked, no notice; the page served, never a 503", async () => {
    const html = await placePage(null);
    expect(all(card(html), ".pcard__stop").length).toBeGreaterThan(0);
    expect(links(html)).toEqual([]);
    expect(notices(html)).toBe(0);
  });

  it("an object page's around block (a station's): the same card, the same notice; unread, the stops named", async () => {
    const area = async (cat: Env | null): Promise<string> => {
      const a = await placeCardsArea(mock(cat).cache, "de", "50.94130,6.95810", "Köln Hbf", { now: NOW, place: null });
      if (a.kind !== "ok") throw new Error(`no area: ${a.kind}`);
      return a.html;
    };
    const credited = await area(catalogue([MATCHED, ...ROWS]));
    expect(links(credited)).toContain("/de/station/koeln-rathaus");
    expect(all(first(card(credited), "footer.pcard__foot") ?? "", "[data-osm-stations]").length).toBe(1);
    const unread = await area(null);
    expect(links(unread)).toEqual([]);
    expect(notices(unread)).toBe(0);
  });

  it("a station page's around block carries it too", async () => {
    const m = createApiMock({ fields: SLUG, respond: { getStationPage: () => ok(pageOf("none")), listCatalogue: () => ok(catalogue([MATCHED, ...ROWS])) } });
    mocks.push(m);
    const a = await resolveStationPageFromApi("de", "koeln-hbf", { cache: createApiCache({ baseUrl: API_BASE, fetchImpl: m.fetch, env: {} }), now: () => NOW });
    expect(a.state).toBe("current");
    const area = a.state === "current" && a.area?.kind === "ok" ? a.area.html : "";
    expect(links(area)).toContain("/de/station/koeln-rathaus");
    expect(notices(card(area))).toBe(1);
  });

  it("the catalogue is read only when a stop names a page, within the caller's time", async () => {
    const { m, cache } = mock(catalogue(ROWS));
    const stops = (slug: string | null): BlockRead => read({ data: { stops: [{ name: "Halt", slug, distanceM: 10, departures: [] }] }, meta: snap("getStationPage").meta });
    expect(await stationLinksOf(cache, null)).toBeUndefined();
    expect(await stationLinksOf(cache, stops(null))).toBeUndefined();
    expect(await stationLinksOf(cache, stops("Not A Slug"))).toBeUndefined();
    expect(m.calls.some((c) => c.operationId === "listCatalogue")).toBe(false);
    expect((await stationLinksOf(cache, stops("koeln-hbf"), 1_000))?.data).toEqual(catalogue(ROWS).data);
  });

  it("the catalogue is read within the time its caller has: the page's what is left of it, the area's its own", async () => {
    // the station catalogue's reads; a read of the place index (kind places) through the page's cache is counted apart:
    // there is none, the stations card's region lead takes its key from the index the process holds
    const asked: (number | undefined)[] = [];
    const others: (number | undefined)[] = [];
    const kindOf = (q: unknown): unknown => (typeof q === "object" && q !== null ? (q as Record<string, unknown>)["kind"] : undefined);
    const timed = (cat: Env) => {
      const base = mock(cat).cache;
      return new Proxy(base, { get: (c, k) => (k === "get" ? (path: string, q: unknown, o: { timeoutMs?: number }) => (path.startsWith("/v1/catalogue") && (kindOf(q) === "places" ? others : asked).push(o.timeoutMs), c.get(path as never, q as never, o as never)) : Reflect.get(c, k)) });
    };
    const stops = read({ data: { stops: [{ name: "Halt", slug: "koeln-hbf", distanceM: 10, departures: [] }] }, meta: snap("getStationPage").meta });
    await stationLinksOf(timed(catalogue(ROWS)), stops, 1_234);
    expect(asked).toEqual([1_234]);
    asked.length = 0;
    const a = await resolvePlacePageFromApi("de", "koeln", { cache: timed(catalogue([MATCHED, ...ROWS])), now: () => NOW, timeoutMs: 4_321 });
    expect(a?.state).toBe("current");
    expect(asked).toHaveLength(1);
    expect(asked[0]).toBeGreaterThan(0);
    expect(asked[0]).toBeLessThanOrEqual(4_321);
    expect(others).toEqual([]);
    asked.length = 0;
    await placeCardsArea(timed(catalogue([MATCHED, ...ROWS])), "de", "50.94130,6.95810", "Köln Hbf", { now: NOW, place: null, timeoutMs: 2_345 });
    expect(asked).toEqual([2_345]);
  });
});

/**
 * viafrei-web#97: the live map written from viafrei-api — the figure, the overlay and the two geometry layers from the
 * map operations of the contract, and the Land page's map: the live map cropped to the Land when its reads answer in
 * time, the base map when they are late or fail.
 *
 * FIXTURE, SYNTHETIC: the map operations were not recorded; their answers here are the contract's examples with the
 * features replaced by a few hand-made ones (A1 through North Rhine-Westphalia, A9 through Bavaria), so a test can
 * say which road is in which frame.
 */
import { alteredLineOf } from "../src/site/summary-credit.js";
import { afterEach, beforeAll, describe, expect, it } from "vitest";
import { all, first } from "@viafrei/design/testing";
import { createApiCache } from "../src/api/cache.js";
import { RAIL_INFRAGO } from "../src/generated/rail-infrago.js";
import { VG2500, VG2500_CREDIT_DE } from "../src/generated/vg2500.js";
import { VG2500_KREISE } from "../src/generated/vg2500-kreise.js";
import { RAIL_INFRAGO_CREDIT_DE } from "../src/features/live-map/credits.js";
import { liveMapHtml, type LiveMapReads } from "../src/features/live-map/figure.js";
import { kreiseLayerSvg, railLayerSvg } from "../src/features/live-map/geometry.js";
import { drawnAs, LAYER_KEYS } from "../src/features/live-map/layers.js";
import { pathsOf } from "../src/features/live-map/lines.js";
import { kreiseOnMap, overlayPayload } from "../src/features/live-map/overlay.js";
import { readLiveMapWithin, readOverlay } from "../src/features/live-map/read.js";
import { hoursOf, roadsOnMap } from "../src/features/live-map/roads.js";
import { STATE_LIVE_MAP_ID } from "../src/features/live-map/rules.js";
import type { BlockRead } from "../src/blocks/common.js";
import { liveMapFigureFromApi, mapLayerFromApi, motorwayOverlayFromApi } from "../src/features/live-map/answers.js";
import { saLayerOf } from "../src/features/live-map/delays.js";
import { hasLiveMap } from "../src/features/live-map/figure.js";
import { isCreditBlock, isGeoLayer, isHomeFigure, isOverlay, isSaLayer } from "../src/features/live-map/guards.js";
import { simplifyPts } from "../src/features/map/geometry.js";
import { metaOf } from "../src/shared/answer-meta.js";
import { setLogSink } from "../src/lib/log.js";
import { sourcesLineHtml } from "../src/lib/sources-line.js";
import { creditsOf } from "../src/shared/credit-lines.js";
import { type Lang, LIVE_LANGS } from "../src/site/pages.js";
import { holdSourceRows, sourceRowsOf } from "../src/site/source-list.js";
import { API_BASE, createApiMock, exampleOf, problem, RECORDED, snapshotOf, type ApiMock, type MockReply } from "./api-mock.js";
import { statePageOf } from "./state-page-of.js";

type Env = { data: unknown; meta: Record<string, unknown> & { generatedAt: string; attribution: Record<string, unknown>[] } };
const ok = (body: unknown): MockReply => ({ status: 200, body });

const A1: number[][][] = [[[6.95, 50.94], [7.1, 51.15], [7.25, 51.35], [7.45, 51.5], [7.6, 51.8]]];
const A9: number[][][] = [[[11.55, 48.2], [11.45, 48.75], [11.2, 49.4], [11.1, 49.9]]];
const lines = (): Env => {
  const e = exampleOf<Env>("getMapMotorways");
  e.data = { type: "FeatureCollection", features: [{ type: "Feature", geometry: { type: "MultiLineString", coordinates: A1 }, properties: { road: "A1" } }, { type: "Feature", geometry: { type: "MultiLineString", coordinates: A9 }, properties: { road: "A9" } }] };
  return e;
};
const AUTOBAHN = { family: "autobahn", domain: "roads", publisher: "Autobahn GmbH des Bundes", text: "Autobahn GmbH des Bundes, dl-de/by-2-0", licence: "dl-de/by-2-0", licenceUrl: "https://www.govdata.de/dl-de/by-2-0", shareAlike: false, shareAlikeOffer: null, termsUrl: null, sourceUrl: "https://verkehr.autobahn.de" };
const states = (hour: number | null = null): Env => {
  const e = exampleOf<Env>("listMotorwayStates");
  e.data = {
    at: hour === null ? null : `2026-12-04T${String(hour - 1).padStart(2, "0")}:00:00Z`,
    hours: [{ hour: 0, at: "2026-12-03T23:00:00Z" }, { hour: 1, at: "2026-12-04T00:00:00Z" }],
    roads: [{ road: "A1", state: "jam", works: true, counts: { closures: 0, jams: 2, warnings: 0, roadworks: 3 } }, { road: "A9", state: "free", works: false, counts: { closures: 0, jams: 0, warnings: 0, roadworks: 0 } }],
  };
  e.meta.attribution = [...e.meta.attribution, AUTOBAHN];
  return e;
};
const stations = (): Env => {
  const e = exampleOf<Env>("getMapRailStations");
  e.data = { type: "FeatureCollection", features: [{ type: "Feature", geometry: { type: "Point", coordinates: [6.9583, 50.9430] }, properties: { slug: "koeln-hbf", name: "Köln Hbf" } }, { type: "Feature", geometry: { type: "Point", coordinates: [6.9, 50.9] }, properties: { slug: "Bad Slug!", name: "x" } }] };
  return e;
};
const read = (e: Env, stale = false): BlockRead => {
  const meta = metaOf(e.meta);
  if (meta === null) throw new Error("not an API meta");
  return { data: e.data, meta, heldMs: 0, stale };
};
const reads = (withStates = true): LiveMapReads => ({ lines: read(lines()), states: withStates ? read(states()) : null });
const NRW_FRAME = { x: 30, y: 280, w: 260, h: 260 };

let mocks: ApiMock[] = [];
afterEach(() => {
  for (const m of mocks) m.assertClean();
  mocks = [];
});
const mockApi = (respond: Readonly<Record<string, (url: URL) => MockReply>> = {}) => {
  const m = createApiMock({
    respond: {
      getMapMotorways: () => ok(lines()),
      listMotorwayStates: (u) => (u.searchParams.has("hour") && !["0", "1"].includes(u.searchParams.get("hour") ?? "") ? problem(404, "not-found") : ok(states(u.searchParams.has("hour") ? Number(u.searchParams.get("hour")) : null))),
      getMapRailStations: () => ok(stations()),
      ...respond,
    },
  });
  mocks.push(m);
  return { m, api: { cache: createApiCache({ baseUrl: API_BASE, fetchImpl: m.fetch, env: {} }), timeoutMs: 2_000 } };
};
const get = (path: string, headers: Record<string, string> = {}): Request => new Request(`http://site.test${path}`, { headers });

describe("the live map's lines from the API (viafrei-web#97)", () => {
  it("draws each motorway's chains in the asset's frame, simplified to whole kilometres, once per answer", () => {
    const e = lines();
    const p = pathsOf(e.data);
    expect([...p.keys()]).toEqual(["A1", "A9"]);
    expect(p.get("A1")).toMatch(/^M\d+ \d+(?:L\d+ \d+)+$/u);
    expect(pathsOf(e.data)).toBe(p);
  });

  it("leaves out what is not a motorway's line", () => {
    const bad = { type: "FeatureCollection", features: [null, { properties: { road: "B1" }, geometry: { type: "MultiLineString", coordinates: A1 } }, { properties: { road: "A2" }, geometry: { type: "Point", coordinates: [7, 51] } }, { properties: { road: "A3" }, geometry: { type: "MultiLineString", coordinates: [[[7, 51]]] } }] };
    expect(pathsOf(bad).size).toBe(0);
    expect(pathsOf(null).size).toBe(0);
  });

  it("simplifies by Douglas–Peucker: a point within the tolerance goes, one beyond it stays", () => {
    expect(simplifyPts([{ x: 0, y: 0 }, { x: 5, y: 1 }, { x: 10, y: 0 }], 2)).toHaveLength(2);
    expect(simplifyPts([{ x: 0, y: 0 }, { x: 5, y: 3 }, { x: 10, y: 0 }], 2)).toHaveLength(3);
  });
});

describe("the roads' states and words", () => {
  it("takes each road's state and counts from the states answer; a road without one is coloured by nothing", () => {
    const r = roadsOnMap("de", ["A9", "A1", "A3"], states().data);
    expect(r.map((x) => [x.road, x.state, x.works])).toEqual([["A1", "jam", true], ["A3", null, false], ["A9", "free", false]]);
    expect(r[0]!.label).toMatch(/^A1 · .*2.*·.*3/u);
    expect(r[1]!.label).toBe("A3");
    expect(r[2]!.label).not.toMatch(/\d · \d/u);
  });

  it("offers the past hours as the overlay carries them", () => {
    expect(hoursOf(states().data)).toEqual([[0, "00:00"], [1, "01:00"]]);
    expect(hoursOf({ hours: [{ hour: 25 }, { hour: "1" }] })).toEqual([]);
  });

  it("draws a road under the toggles by the main app's rule", () => {
    const L = { roads: true, works: true, rail: false, warn: false };
    expect(drawnAs({ state: "roadworks", works: true }, L)).toBe("roadworks");
    expect(drawnAs({ state: "roadworks", works: true }, { ...L, works: false })).toBe("line");
    expect(drawnAs({ state: null, works: false }, L)).toBe("line");
    expect(drawnAs({ state: "jam", works: true }, { ...L, roads: false })).toBe("roadworks");
    expect(drawnAs({ state: "jam", works: false }, { ...L, roads: false })).toBeNull();
  });
});

describe("the figure", () => {
  it("is the one live map: every road a link, the hot ones again on top, the credits of what is drawn", () => {
    const html = liveMapHtml("de", reads(), { id: "lmap-home", frame: null, title: "Karte", heading: false });
    expect(isHomeFigure(html)).toBe(true);
    expect(hasLiveMap(html)).toBe(true);
    expect(first(html, "#lmap-home-A1")?.tag).toBe("path");
    expect(all(html, "use").map((e) => e.attrs["href"])).toEqual(["#lmap-home-A1"]);
    expect(html).toContain(VG2500_CREDIT_DE);
    expect(html).toContain("TMC Location Code List");
    expect(html).toContain("Autobahn GmbH des Bundes");
  });

  it("without the states draws every line coloured by nothing, and credits no state's source", () => {
    const html = liveMapHtml("en", reads(false), { id: "lmap-home", frame: null, title: "Map", heading: false });
    expect(all(html, "use")).toHaveLength(0);
    expect(html).not.toContain("Autobahn GmbH");
    expect(html).toContain('aria-label="A1"');
  });

  it("cropped, draws only the roads in its frame; none in it is no figure", () => {
    const html = liveMapHtml("de", reads(), { id: STATE_LIVE_MAP_ID, frame: NRW_FRAME, title: "NRW", heading: false });
    expect(html).toContain(`id="${STATE_LIVE_MAP_ID}-A1"`);
    expect(html).not.toContain(`id="${STATE_LIVE_MAP_ID}-A9"`);
    expect(html).toContain('data-gw="650"');
    expect(liveMapHtml("de", reads(), { id: STATE_LIVE_MAP_ID, frame: { x: 600, y: 0, w: 10, h: 10 }, title: "x", heading: false })).toBe("");
  });
});

/** What the base map alone owes. */
const BASE = sourcesLineHtml("de", VG2500_CREDIT_DE);

describe("the overlay", () => {
  it("is a payload the script applies, its credits per combination of the toggles", () => {
    const warn = exampleOf<Env>("getMapWeatherDistricts");
    const p = overlayPayload("de", { ...reads(), states: read(states()), stations: read(stations()), warn: read(warn), hour: null });
    expect(isOverlay(JSON.stringify(p))).toBe(true);
    expect(p.roads).toEqual([["A1", "jam", 1, expect.stringMatching(/^A1 · /u)], ["A9", "free", 0, expect.any(String)]]);
    expect(Object.keys(p.credits).sort()).toEqual([...LAYER_KEYS].sort());
    expect(p.credits["0000"]).toBe(BASE);
    expect(p.credits["1000"]).toContain("Autobahn GmbH");
    expect(p.credits["0010"]).toContain(RAIL_INFRAGO_CREDIT_DE);
    expect(p.credits["0010"]).toContain("Bahnhofsdaten");
    expect(p.kreise?.length).toBeGreaterThan(0);
    expect(p.credits["0001"]).not.toBe(BASE);
    expect(p.at).toBeNull();
    expect(p.warnAt).toBeNull();
  });

  it("credits the weather per Kreis, our summary, by the DWD's own line for it, never its \"Quelle:\" line", () => {
    const warn = structuredClone(snapshotOf<Env>("listStateWeatherWarnings"));
    if (warn === undefined) throw new Error("no recorded listStateWeatherWarnings");
    expect(warn.meta.attribution.map((a) => a["family"])).toEqual(expect.arrayContaining(["dwd_warnings", "dwd_warnings_en"]));
    expect(alteredLineOf("dwd_warnings")).toBe("Datenbasis: Deutscher Wetterdienst, zusammengefasst");
    expect(alteredLineOf("dwd_road_forecast")).toMatch(/^Datenbasis: Deutscher Wetterdienst/u);
    expect(alteredLineOf("autobahn")).toBeNull();
    warn.data = { features: [{ id: "05315", properties: { level: 2, events: ["STURMBÖEN"] } }] };
    const p = overlayPayload("de", { ...reads(), states: read(states()), stations: read(stations()), warn: read(warn), hour: null });
    for (const k of LAYER_KEYS) {
      // neither inside the closed line nor in view beside it
      expect(p.credits[k]).not.toContain("Quelle: Deutscher Wetterdienst");
      if (k[3] === "1") {
        expect(p.credits[k]!.split("Datenbasis: Deutscher Wetterdienst, zusammengefasst"), "inside, word for word").toHaveLength(2);
        expect(p.credits[k]!.split("Datenbasis: Deutscher Wetterdienst"), "and in view").toHaveLength(3);
      }
      else expect(p.credits[k]).not.toContain("Deutscher Wetterdienst");
    }
  });

  it("at a past hour names the hour and draws no weather, credited nothing", () => {
    const p = overlayPayload("en", { ...reads(), states: read(states(1)), stations: null, warn: null, hour: 1 });
    expect(p.at).toBe("01:00");
    expect(p.kreise).toBeNull();
    expect(p.credits["0001"]).toBe(sourcesLineHtml("en", VG2500_CREDIT_DE));
  });

  it("names a warned Kreis by its VG2500 name, the Warnstufe (glossed outside German) and the events", () => {
    const k = kreiseOnMap("en", { features: [{ id: "05315", properties: { level: 3, events: ["GEWITTER"] } }, { id: "99999", properties: { level: 4, events: [] } }, { id: "05111", properties: { level: 0, events: [] } }] });
    expect(k).toHaveLength(1);
    expect(k[0]![0]).toBe("05315");
    expect(k[0]![2]).toMatch(/^Köln · Warnstufe 3 .*\(.+\) · GEWITTER$/u);
  });

  it("says when a kept copy of the warnings was read", () => {
    const warn = exampleOf<Env>("getMapWeatherDistricts");
    warn.meta.generatedAt = "2026-12-04T09:05:00Z";
    const p = overlayPayload("de", { ...reads(), states: read(states()), stations: null, warn: read(warn, true), hour: null });
    expect(p.warnAt).toBe("10:05");
  });
});

describe("the geometry layers", () => {
  it("draws from the site's own copies: the Kreise from the base's zip, the rail lines with their credit year", () => {
    expect(VG2500_KREISE.zipSha256).toBe(VG2500.zipSha256);
    expect(VG2500_KREISE.kreise).toHaveLength(400);
    expect(VG2500_KREISE.kreise.every(([ags, name, d]) => /^\d{5}$/u.test(ags) && name !== "" && d.startsWith("M"))).toBe(true);
    expect(RAIL_INFRAGO.year).toBe(2026);
    expect(RAIL_INFRAGO_CREDIT_DE).toContain("Bahn-Geodaten / 2026, CC BY 4.0, bearbeitet");
  });

  it("rail: DB InfraGO's lines and one dot per station read, each a link to its page; a bad slug is left out", () => {
    const g = railLayerSvg("de", stations().data);
    expect(isGeoLayer("rail", g)).toBe(true);
    expect(g).toContain('href="/de/station/koeln-hbf"');
    expect(g).toContain('id="lms-koeln-hbf"');
    expect((g.match(/<circle/gu) ?? []).length).toBe(1);
  });

  it("Kreise: every Kreis of the site's asset, keyed by its AGS", () => {
    const g = kreiseLayerSvg();
    expect(isGeoLayer("kreise", g)).toBe(true);
    expect(g).toContain('id="lmk-05315"');
  });
});

describe("the live map's routes", () => {
  it("the home's figure: 200 in its fold with an ETag, 304 for the same tag, 504 without the lines", async () => {
    const { api } = mockApi();
    const r = await liveMapFigureFromApi(get("/fragment/live-map?lang=de"), api);
    expect(r.status).toBe(200);
    const etag = r.headers.get("etag") ?? "";
    expect(etag).toMatch(/^"mw-lm-[A-Za-z0-9_-]{16}"$/u);
    expect(await r.text()).toContain('id="lmap-home"');
    expect((await liveMapFigureFromApi(get("/fragment/live-map?lang=de", { "if-none-match": etag }), api)).status).toBe(304);
    expect((await liveMapFigureFromApi(get("/fragment/live-map?lang=xx"), api)).status).toBe(400);
    const { api: down } = mockApi({ getMapMotorways: () => problem(503, "unavailable") });
    expect((await liveMapFigureFromApi(get("/fragment/live-map?lang=de"), down)).status).toBe(504);
  });

  it("the overlay: now revalidated, a past hour kept ten minutes, an hour not offered 404", async () => {
    const { api, m } = mockApi({ getMapWeatherDistricts: () => ok(exampleOf("getMapWeatherDistricts")) });
    const now = await motorwayOverlayFromApi(get("/fragment/motorway-overlay?lang=en"), api);
    expect(now.status).toBe(200);
    expect(now.headers.get("cache-control")).toBe("no-cache");
    expect(isOverlay(await now.text())).toBe(true);
    const past = await motorwayOverlayFromApi(get("/fragment/motorway-overlay?lang=en&h=1"), api);
    expect(past.status).toBe(200);
    expect(past.headers.get("cache-control")).toBe("private, max-age=600");
    expect((JSON.parse(await past.text()) as { at: string }).at).toBe("01:00");
    expect(m.calls.filter((c) => c.operationId === "getMapWeatherDistricts")).toHaveLength(1);
    expect((await motorwayOverlayFromApi(get("/fragment/motorway-overlay?lang=en&h=5"), api)).status).toBe(404);
    expect((await motorwayOverlayFromApi(get("/fragment/motorway-overlay?lang=en&h=24"), api)).status).toBe(400);
  });

  it("the layers: rail from the stations read, Kreise from the asset", async () => {
    const { api } = mockApi();
    const rail = await mapLayerFromApi(get("/fragment/map-layer?l=rail&lang=de"), api);
    expect(rail.status).toBe(200);
    expect(rail.headers.get("cache-control")).toBe("public, max-age=86400");
    expect(await rail.text()).toContain("lms-koeln-hbf");
    expect((await mapLayerFromApi(get("/fragment/map-layer?l=kreise&lang=de"), api)).status).toBe(200);
    expect((await mapLayerFromApi(get("/fragment/map-layer?l=sa&x=1&lang=de"), api)).status).toBe(400);
  });

  it("the CC BY-SA delay layer from its own API layer, kept apart: its licence, its stations, its share-alike line; revalidated on every ask", async () => {
    const m = createApiMock({ offered: ["getMapRailDelays"] });
    mocks.push(m);
    const api = { cache: createApiCache({ baseUrl: API_BASE, fetchImpl: m.fetch, env: {} }), timeoutMs: 2_000 };
    const r = await mapLayerFromApi(get("/fragment/map-layer?l=sa&lang=de"), api);
    expect(r.status).toBe(200);
    expect(r.headers.get("cache-control")).toBe("no-cache");
    const body = await r.text();
    expect(isSaLayer(body)).toBe(true);
    const p = JSON.parse(body) as { license: string; stations: unknown[]; credits: string };
    expect(p.license).toBe("CC BY-SA 4.0");
    expect(p.stations).toEqual([["koeln-hbf", "late", "Köln Hbf"], ["hamburg-hbf", "bad", "Hamburg Hbf"]]);
    expect(p.credits).toContain("DELFI");
    // as the platform's layer: the share-alike notice naming the dataset the SIRI ET credit quotes, then every family credited, DB's register too
    expect(p.credits).toMatch(/<p class="tile__licence">[^<]*<span lang="de">DELFI-Realtime SIRI ET<\/span>[^<]*<a href="https:\/\/creativecommons\.org\/licenses\/by-sa\/4\.0\/" rel="license">CC BY-SA 4\.0<\/a>/u);
    expect(p.credits).toContain("Bahnhofsdaten: Deutsche Bahn AG");
    expect(m.calls.map((c) => c.operationId)).toEqual(["getMapRailDelays"]);
    // the same tag again: 304
    expect((await mapLayerFromApi(get("/fragment/map-layer?l=sa&lang=de", { "if-none-match": r.headers.get("etag") ?? "" }), api)).status).toBe(304);
  });

  it("the delay layer: stations without a share-alike line, another licence or no lines text is a 502; no station is an empty layer", () => {
    const read = (data: unknown, attribution: unknown[]): BlockRead => ({ data, meta: { ...metaOf(exampleOf("getMapRailDelays").meta)!, attribution: attribution as BlockRead["meta"]["attribution"] }, heldMs: 0, stale: false });
    const ex = exampleOf<{ data: { items: unknown[] }; meta: { attribution: unknown[] } }>("getMapRailDelays");
    expect(saLayerOf("de", read(ex.data, ex.meta.attribution))).not.toBeNull();
    expect(saLayerOf("de", read(ex.data, []))).toBeNull();
    expect(saLayerOf("de", read({ ...ex.data, licence: "CC BY 4.0" }, ex.meta.attribution))).toBeNull();
    expect(saLayerOf("de", read({ ...ex.data, items: [{ slug: "Köln", state: "late", label: "x" }] }, ex.meta.attribution))).toBeNull();
    expect(saLayerOf("de", read({ ...ex.data, lines: null }, ex.meta.attribution)), "lines is text").toBeNull();
    // a layer drawing no station: lines empty, nothing credited — an empty layer, never a 502
    const none = exampleOf<{ data: unknown; meta: { attribution: unknown[] } }>("getMapRailDelays", "none");
    expect(JSON.parse(saLayerOf("en", read(none.data, none.meta.attribution))!)).toEqual({ license: "CC BY-SA 4.0", stations: [], credits: "" });
    // the notice in the page's language, from the site's copy (the API words it in German or English only)
    expect(saLayerOf("en", read(ex.data, ex.meta.attribution))).toContain("The rail layer with delay colours");
  });

  it("an overlay without the states answer is a 504", async () => {
    const { api } = mockApi({ listMotorwayStates: () => problem(503, "unavailable") });
    expect(await readOverlay(api.cache, "de", null)).toBeNull();
    expect((await motorwayOverlayFromApi(get("/fragment/motorway-overlay?lang=de"), api)).status).toBe(504);
  });

  it("a past hour not read in time is a 503 the script retries, kept nowhere", async () => {
    const { api } = mockApi({ listMotorwayStates: () => problem(503, "unavailable") });
    const r = await motorwayOverlayFromApi(get("/fragment/motorway-overlay?lang=de&h=1"), api);
    expect(r.status).toBe(503);
    expect(r.headers.get("retry-after")).toBe("1");
    expect(r.headers.get("cache-control")).toBe("no-store");
  });
});

describe("the Land page's map (viafrei-web#97)", () => {
  const NRW_EXTENT = { lat0: 50.33, lon0: 5.97, lat1: 52.47, lon1: 9.39 };
  const facts = (u: URL): MockReply => {
    const e = exampleOf<Env>("getStateFacts");
    (e.data as Record<string, unknown>)["extent"] = NRW_EXTENT;
    return u.pathname === "/v1/states/05/facts" ? ok(e) : problem(404, "not-found");
  };
  const page = async (respond: Readonly<Record<string, (url: URL) => MockReply>>): Promise<string> => {
    const { api } = mockApi({ getStateFacts: facts, ...respond });
    const a = await statePageOf("de", "nordrhein-westfalen", { cache: api.cache });
    if (a.state !== "current") throw new Error(`no page: ${a.state}`);
    return a.html;
  };

  it("an answered overview gives the live map cropped to the Land", async () => {
    const html = await page({});
    expect(first(html, `figure.lmap#${STATE_LIVE_MAP_ID}`)).not.toBeNull();
    expect(html).toContain(`id="${STATE_LIVE_MAP_ID}-A1"`);
    expect(html).not.toContain(`id="${STATE_LIVE_MAP_ID}-A9"`);
    expect(all(html, ".stmap__svg")).toHaveLength(0);
    expect(hasLiveMap(html)).toBe(true);
  });

  it("a failed overview gives the base map, and the page still stands", async () => {
    const html = await page({ getMapMotorways: () => problem(503, "unavailable") });
    expect(all(html, ".stmap__svg")).toHaveLength(1);
    expect(hasLiveMap(html)).toBe(false);
  });

  it("a late overview is dropped at the page's budget for its map", async () => {
    const { api } = mockApi();
    const never = { ...api.cache, get: () => new Promise<never>(() => undefined) } as typeof api.cache;
    const t0 = Date.now();
    expect(await readLiveMapWithin(never, "de", 30)).toBeNull();
    expect(Date.now() - t0).toBeLessThan(500);
  });
});

describe("the check of what is sent lets every answer of today pass", () => {
  /** The sources as recorded, so a credit line carries the link to its entry too. */
  const sources = snapshotOf<{ data: readonly Record<string, unknown>[]; meta: Record<string, unknown> }>("listSources");
  if (sources === undefined) throw new Error("no recorded listSources");
  beforeAll(() => { holdSourceRows(sourceRowsOf(sources)); });

  it.each([...LIVE_LANGS])("%s: each of the map's answers", async (lang: Lang) => {
    const { api } = mockApi({ getMapWeatherDistricts: () => ok(exampleOf("getMapWeatherDistricts")), getMapRailDelays: () => ok(exampleOf("getMapRailDelays")) });
    const asked = [
      await liveMapFigureFromApi(get(`/fragment/live-map?lang=${lang}`), api),
      await motorwayOverlayFromApi(get(`/fragment/motorway-overlay?lang=${lang}`), api),
      await motorwayOverlayFromApi(get(`/fragment/motorway-overlay?lang=${lang}&h=1`), api),
      ...(await Promise.all(["rail", "kreise", "sa"].map((l) => mapLayerFromApi(get(`/fragment/map-layer?l=${l}&lang=${lang}`), api)))),
    ];
    expect(asked.map((r) => r.status)).toEqual([200, 200, 200, 200, 200, 200]);
    expect(await asked[1]?.text()).toContain("credit__entry");
  });

  it("the credits of every recorded answer and of every source, with their notes, in every language", () => {
    const answers = Object.keys(RECORDED.requests).flatMap((id) => {
      const recorded = snapshotOf<{ meta?: unknown }>(id)?.meta;
      return recorded === undefined ? [] : (metaOf(recorded as Record<string, unknown>) ?? []);
    });
    const [base] = answers;
    if (base === undefined) throw new Error("no recorded answer");
    const listed = metaOf({ ...sources.meta, attribution: sources.data.map((r) => ({ domain: "roads", ...r, text: r["attribution"] })) });
    expect([answers.length, listed?.attribution.length ?? 0].map((n) => n > 25)).toEqual([true, true]);
    for (const lang of LIVE_LANGS) for (const meta of [...answers, ...(listed === null ? [] : [listed])]) {
      const html = sourcesLineHtml(lang, creditsOf({ lang, meta }));
      expect(isCreditBlock(html), `${lang} ${html.slice(0, 400)}`).toBe(true);
    }
  });

  it("one that does not pass is not sent, and the log names its layer", async () => {
    const lines: string[] = [];
    const restore = setLogSink((l) => lines.push(l));
    try {
      const bad = exampleOf<Env>("getMapRailDelays");
      const { api } = mockApi({ getMapRailDelays: () => ok({ ...bad, data: { ...(bad.data as object), licence: "none" } }) });
      expect((await mapLayerFromApi(get("/fragment/map-layer?l=sa&lang=de"), api)).status).toBe(502);
    } finally {
      restore();
    }
    const said = lines.map((l) => JSON.parse(l) as Record<string, unknown>).filter((l) => l["kind"] === "live_map_refused");
    expect(said.map((l) => [l["level"], l["key"], l["status"]])).toEqual([[50, "sa", 502]]);
  });
});

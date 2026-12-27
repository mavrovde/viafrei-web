/**
 * Rows #22, #23 and #27 of the move off the digest: a stop around a station (`/<lang>/station/<slug>/stop/<key>`) is
 * read from viafrei-api (the station's page, its stop boards, its own stop place), and the station index's two live
 * blocks (the stations most delayed now, the stations near the visitor) and the station page's every address are the
 * API's — no page of the station family names the digest.
 */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { all, text } from "@viafrei/design/testing";
import { createApiCache } from "../src/api/cache.js";
import { resolveStationStop } from "../src/features/station/resolve-stop.js";
import { API_BASE, createApiMock, problem } from "./api-mock.js";

const NOW = new Date("2026-12-01T18:45:00Z");
const setup = () => {
  const m = createApiMock({ fields: "all" });
  return { m, api: { cache: createApiCache({ baseUrl: API_BASE, fetchImpl: m.fetch, env: {} }), timeoutMs: 1000, now: () => NOW } };
};
const src = (rel: string): string => readFileSync(new URL(`../src/${rel}`, import.meta.url), "utf8");

describe("#27: a stop around a station on viafrei-api", () => {
  it("a stop of the walk: the way back, the walk from the station, its lines, its alerts and every departure the board lists", async () => {
    const { m, api } = setup();
    const a = await resolveStationStop("de", "koeln-hbf", "de-05315-11212", api);
    expect(a.kind).toBe("page");
    if (a.kind !== "page") return;
    expect([a.stop, a.station, a.path, a.back]).toEqual(["Köln Breslauer Platz/Hbf", "Köln Dom/Hbf", "/de/station/koeln-hbf/stop/de-05315-11212", "/de/station/koeln-hbf#pcard-station-nearby"]);
    expect(all(a.html, ".stlive__back a").map((x) => x.attrs["href"])).toEqual(["/de/station/koeln-hbf#pcard-station-nearby"]);
    expect(text(all(a.html, ".stpage__lead")[0]!)).toBe("A 250 m · 3 Min. zu Fuß vom Bahnhof Köln Dom/Hbf");
    expect(all(a.html, ".stlive__stopmeta .pcard__badgetext").map(text)).toEqual(["16", "18", "N26"]);
    expect(all(a.html, ".stlive__stopalerts li")).toHaveLength(1);
    expect(all(a.html, "tr.pcard__dep").length).toBeGreaterThan(0);
    expect(all(a.html, ".pcard__foot")).toHaveLength(1);
    // one read of each: the page, the stop boards over the walk with the whole window, the station's own board
    expect(m.calls.map((c) => c.operationId).sort()).toEqual(["getStationPage", "listStationDepartures", "listStopBoards"]);
    const boards = m.calls.find((c) => c.operationId === "listStopBoards")!.url.searchParams;
    expect([boards.get("radius_m"), boards.get("per_stop"), boards.get("duration_min"), boards.get("modes")]).toEqual(["400", "15", "60", "subway,tram,bus"]);
  });

  it("another language: the copy is the language's, the publisher's German words are named, not quoted", async () => {
    const a = await resolveStationStop("en", "koeln-hbf", "de-05315-11114", setup().api);
    expect(a.kind).toBe("page");
    if (a.kind !== "page") return;
    expect(text(all(a.html, ".stlive__back a")[0]!)).toBe("← Back to Köln Dom/Hbf");
    expect(all(a.html, ".pcard__official")).toHaveLength(0);
    expect(all(a.html, ".pcard__note")).toHaveLength(1);
  });

  it("404 for the station's own stop place, a stop outside the walk, an unknown key; no read for a key of another shape", async () => {
    for (const k of ["de-05315-11211", "de-05315-11801", "de-05315-99999"]) expect((await resolveStationStop("de", "koeln-hbf", k, setup().api)).kind, k).toBe("missing");
    const { m, api } = setup();
    for (const k of ["x", "de:05315:11212", "de-0531-1", `de-05315-${"a".repeat(61)}`]) expect((await resolveStationStop("de", "koeln-hbf", k, api)).kind, k).toBe("missing");
    expect(m.calls).toEqual([]);
  });

  it("410 for an old five-part address (the 0.11 site's quay key) of a known station; 404 for any other key it names no stop by, and for an unknown station", async () => {
    // the 0.11 site linked DELFI quay ids folded, five parts: today's views are keyed by the stop place (three parts)
    for (const k of ["de-05315-11212-1-1", "de-08317-33014-1-1", "de-05315-11201-2-A"]) expect((await resolveStationStop("de", "koeln-hbf", k, setup().api)).kind, k).toBe("gone");
    // three parts (today's shape) naming no stop of the walk, four parts, an empty part, a part past its bound: 404
    for (const k of ["de-05315-99999", "de-05315-11212-1", "de-02000-21060--210148", `de-05315-11212-1-${"a".repeat(21)}`]) expect((await resolveStationStop("de", "koeln-hbf", k, setup().api)).kind, k).toBe("missing");
    // an unknown station: the API's 404, whatever the key's shape
    const m = createApiMock({ fields: "all", respond: { getStationPage: () => problem(404, "not-found") } });
    const unknown = { cache: createApiCache({ baseUrl: API_BASE, fetchImpl: m.fetch, env: {} }), timeoutMs: 1000, now: () => NOW };
    expect((await resolveStationStop("de", "nirgendwo-hbf", "de-08317-33014-1-1", unknown)).kind).toBe("missing");
    // a station that is gone (the API's 410): each of its stop pages is, and nothing more is read
    const g = createApiMock({ fields: "all", respond: { getStationPage: () => problem(410, "gone") } });
    const closed = { cache: createApiCache({ baseUrl: API_BASE, fetchImpl: g.fetch, env: {} }), timeoutMs: 1000, now: () => NOW };
    for (const k of ["de-05315-11212", "de-05315-99999", "de-08317-33014-1-1"]) expect((await resolveStationStop("de", "koeln-hbf", k, closed)).kind, k).toBe("gone");
    expect(new Set(g.calls.map((c) => c.operationId))).toEqual(new Set(["getStationPage"]));
  });

  it("the station's own board unread: a stop not found is the 503, a three-part key and an old one alike; a stop found is its page", async () => {
    const m = createApiMock({ fields: "all", respond: { listStationDepartures: () => problem(503, "upstream-unavailable") } });
    const api = { cache: createApiCache({ baseUrl: API_BASE, fetchImpl: m.fetch, env: {} }), timeoutMs: 1000, now: () => NOW };
    for (const k of ["de-05315-99999", "de-08317-33014-1-1"]) expect(await resolveStationStop("de", "koeln-hbf", k, api), k).toEqual({ kind: "unavailable" });
    expect((await resolveStationStop("de", "koeln-hbf", "de-05315-11212", api)).kind).toBe("page");
  });

  it("a station without a board of its own (the API's 404 of type not-found): nothing is unread, so an old key is gone and another one a 404; a 404 that is anybody's settles nothing", async () => {
    const kindOf = async (k: string, type: string): Promise<string> => {
      const m = createApiMock({ fields: "all", respond: { listStationDepartures: () => problem(404, type) } });
      const api = { cache: createApiCache({ baseUrl: API_BASE, fetchImpl: m.fetch, env: {} }), timeoutMs: 1000, now: () => NOW };
      return (await resolveStationStop("de", "koeln-hbf", k, api)).kind;
    };
    expect(await kindOf("de-08317-33014-1-1", "not-found")).toBe("gone");
    expect(await kindOf("de-05315-99999", "not-found")).toBe("missing");
    expect(await kindOf("de-05315-11212", "not-found")).toBe("page");
    expect(await kindOf("de-08317-33014-1-1", "something-else")).toBe("unavailable");
  });

  it("only the API's own word on the station names the stop's address gone (`gonePath`), never a key its boards do not list", async () => {
    const with_ = (status: number, name: string) => ({ cache: createApiCache({ baseUrl: API_BASE, fetchImpl: createApiMock({ fields: "all", respond: { getStationPage: () => problem(status, name) } }).fetch, env: {} }), timeoutMs: 1000, now: () => NOW });
    const gonePath = "/de/station/koeln-hbf/stop/de-05315-11212";
    expect(await resolveStationStop("de", "koeln-hbf", "de-05315-11212", with_(410, "gone"))).toEqual({ kind: "gone", gonePath });
    expect(await resolveStationStop("de", "koeln-hbf", "de-05315-11212", with_(404, "not-found"))).toEqual({ kind: "missing", gonePath });
    expect(await resolveStationStop("de", "koeln-hbf", "de-05315-99999", setup().api)).toEqual({ kind: "missing" });
    expect(await resolveStationStop("de", "koeln-hbf", "de-08317-33014-1-1", setup().api)).toEqual({ kind: "gone" });
  });

  it("another spelling of the station is a 301 to its stop under the canonical slug", async () => {
    expect(await resolveStationStop("de", "Koeln-Hbf", "de-05315-11212", setup().api)).toEqual({ kind: "redirect", to: "/de/station/koeln-hbf/stop/de-05315-11212" });
  });
});

describe("#22, #23, #27: the station pages name no digest", () => {
  it("the stop page, the station page and the index read the API's operations alone", () => {
    const stop = src("pages/[lang]/station/[slug]/stop/[stop].astro");
    expect(stop).toContain("resolveStationStop(lang, Astro.params[\"slug\"] ?? \"\", Astro.params[\"stop\"] ?? \"\", { cache: siteApiCache(env.apiUrl)");
    const index = src("pages/[lang]/station.astro");
    expect(index).toContain("fetchStationTopFromApi(lang, cache, panel)");
    expect(index).toContain("stationNearIp(Astro.request.headers, lang, { ...panel, geoipFile: env.geoipFile })");
    expect(src("pages/fragment/station-near.ts")).toContain("stationNearRoute(request, { cache: siteApiCache(env.apiUrl), timeoutMs: env.placeTimeoutMs })");
    for (const [f, s] of [["stop", stop], ["index", index], ["page", src("pages/[lang]/station/[slug].astro")]] as const) expect(s, f).not.toMatch(/baseUrl:/u);
  });
});

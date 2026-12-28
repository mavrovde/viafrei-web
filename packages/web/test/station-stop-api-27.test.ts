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
import type { ApiFetch } from "../src/api/client.js";
import { resolveStationStop } from "../src/features/station/resolve-stop.js";
import { setLogSink } from "../src/lib/log.js";
import { API_BASE, createApiMock, problem, RELEASE_A, snapshotOf, withAddedFields, type MockReply } from "./api-mock.js";

const NOW = new Date("2026-12-01T18:45:00Z");
type Respond = Readonly<Record<string, (url: URL) => MockReply>>;
const setup = (respond: Respond = {}, offered: readonly string[] = RELEASE_A) => {
  const m = createApiMock({ fields: "all", offered, respond });
  return { m, api: { cache: createApiCache({ baseUrl: API_BASE, fetchImpl: m.fetch, env: {} }), timeoutMs: 1000, now: () => NOW } };
};
const resolve = (key: string, respond: Respond = {}) => resolveStationStop("de", "koeln-hbf", key, setup(respond).api);
type Boards = { readonly data: { readonly stops: readonly Record<string, unknown>[] } };
/** The recorded walk, one stop of it changed. */
const walkWith = (key: string, change: Record<string, unknown>): Respond => ({
  listStopBoards: () => {
    const b = withAddedFields("listStopBoards", snapshotOf<Boards>("listStopBoards")!);
    return { status: 200, body: { ...b, data: { ...b.data, stops: b.data.stops.map((s) => ((s["pageKeys"] as string[])[0] === key ? { ...s, ...change } : s)) } } };
  },
});
/** The stop `de-05315-11212` asked for by its key, its answer changed after the API found it. */
const resolveChanged = (change: Record<string, unknown>) => {
  const { m } = setup();
  const fetchImpl: ApiFetch = async (url, init) => {
    const r = await m.fetch(url, init);
    if (!url.includes("/v1/stop-boards")) return r;
    const b = (await r.json()) as Boards;
    return { status: r.status, headers: r.headers, json: () => Promise.resolve({ ...b, data: { ...b.data, stops: b.data.stops.map((s) => ({ ...s, ...change })) } }) };
  };
  return resolveStationStop("de", "koeln-hbf", "de-05315-11212", { cache: createApiCache({ baseUrl: API_BASE, fetchImpl, env: {} }), timeoutMs: 1000, now: () => NOW });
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
    expect(text(all(a.html, ".stpage__lead")[0]!)).toBe("250 m · 3 Min. zu Fuß vom Bahnhof Köln Dom/Hbf");
    expect(all(a.html, ".stlive__stopmeta .pcard__badgetext").map(text)).toEqual(["16", "18", "N26"]);
    expect(all(a.html, ".stlive__stopalerts li")).toHaveLength(1);
    expect(all(a.html, "tr.pcard__dep").length).toBeGreaterThan(0);
    expect(all(a.html, ".pcard__foot")).toHaveLength(1);
    // two reads: the page, and the one stop with the whole window; the walk of 400 m and a metre, for the point sent is a rounded one
    expect(m.calls.map((c) => c.operationId)).toEqual(["getStationPage", "listStopBoards"]);
    const boards = Object.fromEntries(m.calls[1]!.url.searchParams);
    expect(boards).toEqual({ at: boards["at"], radius_m: "401", per_stop: "15", duration_min: "60", modes: "subway,tram,bus", stop_key: "de-05315-11212", lang: boards["lang"] });
  });

  it("another language: the copy is the language's, the publisher's German words are named, not quoted", async () => {
    const a = await resolveStationStop("en", "koeln-hbf", "de-05315-11114", setup().api);
    expect(a.kind).toBe("page");
    if (a.kind !== "page") return;
    expect(text(all(a.html, ".stlive__back a")[0]!)).toBe("← Back to Köln Dom/Hbf");
    expect(all(a.html, ".pcard__official")).toHaveLength(0);
    expect(all(a.html, ".pcard__note")).toHaveLength(1);
  });

  it("404 for a key no stop of the walk holds; no read for a key of another shape", async () => {
    expect(await resolve("de-05315-99999")).toEqual({ kind: "missing" });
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

  it("the station's own stop is a 301 to the station's page, by the API's word alone", async () => {
    expect(await resolve("de-05315-11211")).toEqual({ kind: "redirect", to: "/de/station/koeln-hbf" });
    // a stop that is another station's, or none's, has its page here
    for (const slug of ["koeln-rathaus", null]) expect((await resolve("de-05315-11211", walkWith("de-05315-11211", { slug }))).kind, String(slug)).toBe("page");
  });

  it("the key of a stop place folded into another stop is a 301 to that stop's own page", async () => {
    const folded = walkWith("de-05315-11212", { pageKeys: ["de-05315-11212", "de-05315-11999"] });
    expect(await resolve("de-05315-11999", folded)).toEqual({ kind: "redirect", to: "/de/station/koeln-hbf/stop/de-05315-11212" });
    expect((await resolve("de-05315-11212", folded)).kind).toBe("page");
    // folded into the station's own stop: the station's page at once, not over a second address
    expect(await resolve("de-05315-11999", walkWith("de-05315-11211", { pageKeys: ["de-05315-11211", "de-05315-11999"] }))).toEqual({ kind: "redirect", to: "/de/station/koeln-hbf" });
  });

  it("a stop far down the station's list has its page: no card's length cuts it off", async () => {
    const far = Array.from({ length: 30 }, (_, i) => ({ ...withAddedFields("listStopBoards", snapshotOf<Boards>("listStopBoards")!).data.stops[2]!, name: `Halt ${String(i)}`, pageKeys: [`de-05315-${String(20_000 + i)}`] }));
    const a = await resolve("de-05315-20029", { listStopBoards: () => ({ status: 200, body: { ...snapshotOf<Boards>("listStopBoards")!, data: { stops: far } } }) });
    expect(a).toMatchObject({ kind: "page", stop: "Halt 29", path: "/de/station/koeln-hbf/stop/de-05315-20029" });
  });

  it("a read that failed, or an answer that is no list or leaves a field of the stop out says nothing about the address: the 503; a stop whose own key fits no address is a 404", async () => {
    const answers: readonly (readonly [string, Respond])[] = [
      ["503", { listStopBoards: () => problem(503, "upstream-unavailable") }],
      ["404", { listStopBoards: () => problem(404, "not-found") }],
      ["no list", { listStopBoards: () => ({ status: 200, body: { ...snapshotOf<Boards>("listStopBoards")!, data: { stops: null } } }) }],
    ];
    for (const [what, respond] of answers) for (const k of ["de-05315-11212", "de-05315-99999", "de-08317-33014-1-1"]) expect(await resolve(k, respond), `${what} ${k}`).toEqual({ kind: "unavailable" });
    // a field the API left out is its mistake, one that would turn every stop page into a 404
    const faults = [{ name: null }, { distanceM: null }, { pageKeys: undefined }, { pageKeys: null }, { pageKeys: [] }, { pageKeys: [null, "de-05315-11212"] }];
    for (const change of faults) expect(await resolveChanged(change), JSON.stringify(change)).toEqual({ kind: "unavailable" });
    // its own key is stated and can stand in no address: a 404, for a reload would never mend a 503 here
    const lines: Record<string, unknown>[] = [];
    const restore = setLogSink((l) => lines.push(JSON.parse(l) as Record<string, unknown>));
    const odd = await resolveChanged({ pageKeys: ["de:05315:11212", "de-05315-11212"] });
    restore();
    expect(odd).toEqual({ kind: "missing" });
    expect(lines.filter((l) => l["kind"] === "stop_without_page")).toEqual([expect.objectContaining({ level: 40, key: "de-<n>-<n>" })]);
  });

  it("a stop listed at the very end of the walk has its page, though the point sent is rounded away from it", async () => {
    const M = 111_195; // metres of a degree of latitude, on the API's sphere
    const exact = { lat: 50.9418044, lon: 6.9576 };
    const stop = exact.lat + 399.9 / M;
    const page = snapshotOf<{ readonly data: { readonly sections: readonly Record<string, unknown>[] } }>("getStationPage")!;
    // the page's answer carries the point to six decimals
    const sections = page.data.sections.map((s) => (s["id"] === "parking_charging" ? { ...s, facilities: { flags: [], location: { lat: 50.941804, lon: 6.9576 } } } : s));
    const sent: number[] = [];
    const a = await resolve("de-05315-11212", {
      getStationPage: () => ({ status: 200, body: { ...page, data: { ...page.data, sections } } }),
      listStopBoards: (url) => {
        const metres = (stop - Number(url.searchParams.get("at")!.split(",")[0])) * M;
        sent.push(metres);
        const found = walkWith("de-05315-11212", { distanceM: Math.round(metres) })["listStopBoards"]!(url);
        return metres <= Number(url.searchParams.get("radius_m")) ? found : { status: 200, body: { ...(found.body as object), data: { stops: [] } } };
      },
    });
    expect(sent[0]).toBeGreaterThan(400);
    expect(a.kind).toBe("page");
  });

  it("an API that does not take the key yet refuses the read: the 503, never a 404 or a 410", async () => {
    for (const k of ["de-05315-11212", "de-05315-99999", "de-08317-33014-1-1"]) expect(await resolveStationStop("de", "koeln-hbf", k, setup({}, []).api), k).toEqual({ kind: "unavailable" });
  });

  it("only the API's own word on the station names the stop's address gone (`gonePath`), never a key no stop holds", async () => {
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

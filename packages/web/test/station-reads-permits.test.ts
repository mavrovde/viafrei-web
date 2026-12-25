/**
 * What one station page asks of the API, and how many of the site key's permits it wants at once (prod 2026-12-08:
 * the page's 20 reads asked together on the site's 8 permits, its own page read queued behind other pages' cards):
 *  - the page read, the station's own ten reads and ONE bundled card read (`listPlaceCards`, its permits), 12 calls
 *    beside the held station list (`listCatalogue`, read when a stop links a station page); no single card read, and no `listNearby` of the station's own (the bundle's
 *    nearby card is that same query);
 *  - the page read is essential (a 429 with nothing held is asked again) and, with the point's description, the
 *    limiter's first lane: neither waits behind another page's card reads.
 * The recorded Köln answers (`api-snapshots/`) with the proposal's SYNTHETIC register record, as `station-page-13`.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { expectFrames } from "./object-cards-check.js";
import { createApiCache, createApiLimiter, type ApiLane, type ApiLimiter } from "../src/api/cache.js";
import { PLACE_CARDS_BUNDLE_PERMITS } from "../src/blocks/place-cards.js";
import { resolveStationPageFromApi } from "../src/lib/station-page.js";
import { readStationParts } from "../src/blocks/station-page.js";
import { API_BASE, UNRECORDED, createApiMock, problem, snapshotOf, type ApiMock, type MockReply } from "./api-mock.js";

type Env = { data: unknown; meta: Record<string, unknown> & { generatedAt: string } };
type Section = Record<string, unknown> & { id: string };
type Example = { stationId: string; header: Record<string, unknown> };
const EXAMPLE = UNRECORDED.keys["getStationPage.stationId"]?.["x-example"] as Example;
const snap = (id: string): Env => {
  const s = snapshotOf<Env>(id);
  if (s === undefined) throw new Error(`no recorded ${id}`);
  return s;
};
const ok = (body: unknown): MockReply => ({ status: 200, body });
const NOW = new Date(snap("getStationPage").meta.generatedAt);
const pageOf = (point = true): Env => {
  const s = snap("getStationPage");
  for (const x of (s.data as { sections: Section[] }).sections) {
    if (x.id === "header") x["header"] = { ...EXAMPLE.header };
    // a station the register gives no point: nothing is read at one
    if (!point && x.id === "parking_charging") x["facilities"] = { ...(x["facilities"] as object), location: null };
  }
  return s;
};
/** The recorded description with the slug the released contract requires of its Gemeinde (the recording predates it). */
const location = (): MockReply => {
  const s = snap("describeLocation");
  const d = s.data as Record<string, unknown>;
  return ok({ ...s, data: { ...d, gemeinde: { ...(d["gemeinde"] as object), slug: "koeln" } } });
};

/** A limiter of `max` permits that notes each read's lane and permits, and the most permits the page wanted at once (queued or in flight). */
const spyLimiter = (max: number) => {
  const inner = createApiLimiter(max);
  const asks: { lane: ApiLane; permits: number }[] = [];
  let wanted = 0;
  let peak = 0;
  const limiter: ApiLimiter = {
    acquire: async (lane, waitMs, permits = 1) => {
      asks.push({ lane, permits });
      wanted += permits;
      peak = Math.max(peak, wanted);
      const release = await inner.acquire(lane, waitMs, permits);
      if (release === null) {
        wanted -= permits;
        return null;
      }
      return () => {
        wanted -= permits;
        release();
      };
    },
    stats: inner.stats,
  };
  return { limiter, asks, peak: () => peak };
};

let mocks: ApiMock[] = [];
afterEach(() => {
  for (const m of mocks) m.assertClean();
  mocks = [];
});
const run = async (respond: Readonly<Record<string, (url: URL) => MockReply>> = {}, o: { readonly timeoutMs?: number; readonly clock?: boolean } = {}) => {
  const m = createApiMock({ fields: ["StopBoard.slug"], respond: { getStationPage: () => ok(pageOf()), describeLocation: location, ...respond } });
  mocks.push(m);
  const spy = spyLimiter(8);
  const cache = createApiCache({ baseUrl: API_BASE, fetchImpl: m.fetch, env: {}, limiter: spy.limiter, sleep: () => Promise.resolve() });
  const a = await resolveStationPageFromApi("de", "koeln-hbf", { cache, ...(o.clock === false ? {} : { now: () => NOW }), ...(o.timeoutMs === undefined ? {} : { timeoutMs: o.timeoutMs }) });
  if (a.kind !== "page") throw new Error(`no page: ${a.kind}`);
  // the held station list is read when a stop links a station page, and kept for hours on prod
  const ops = m.calls.map((c) => c.operationId).filter((x) => x !== "listCatalogue");
  const count = (id: string): number => m.calls.filter((c) => c.operationId === id).length;
  return { a, m, spy, ops, count };
};
/** The single reads the bundle stands for (the cards', with the zone and the neighbouring towns). */
const CARD_OPS = ["getWeatherRisk", "listSpeedCameras", "listParkingBays", "listNeighbouringPlaces", "getDrivingRules", "listNearby"];

describe("one station page's reads and permits", () => {
  it("12 calls, one of them the cards' bundle, no single card read and no listNearby of its own", async () => {
    const { m, ops, count, spy } = await run();
    expect(count("listPlaceCards")).toBe(1);
    for (const id of CARD_OPS) expect(count(id), id).toBe(0);
    // the page, its two boards, the lifts, the point's description, the stations near it, its stops, roads, parking,
    // charging, DB's train board and the cards' bundle
    expect([...ops].sort()).toEqual(
      ["getStationPage", "listStationDepartures", "listStationDepartures", "listStationFacilities", "describeLocation", "listStations", "listStopBoards", "listRoadConditions", "listParkingOptions", "listChargingOptions", "getTrainBoard", "listPlaceCards"].sort(),
    );
    // the bundle asked for the point's Gemeinde, the one description of it
    const bundle = m.calls.find((c) => c.operationId === "listPlaceCards")!.url.searchParams;
    expect([bundle.get("place"), bundle.get("city")]).toEqual(["koeln", "Köln"]);
    // the bundle holds its permits, every other read one; the page's own read and the point's description are the first lane
    expect(spy.asks.filter((x) => x.permits === PLACE_CARDS_BUNDLE_PERMITS && x.lane === "card")).toHaveLength(1);
    expect(spy.asks.filter((x) => x.lane === "first")).toHaveLength(2);
    expect(spy.asks.filter((x) => x.lane !== "background").reduce((n, x) => n + x.permits, 0)).toBe(11 + PLACE_CARDS_BUNDLE_PERMITS + count("listCatalogue"));
  });

  it("asks the page read again after a 429 with nothing held (essential), within the one deadline", async () => {
    let n = 0;
    const { a, count } = await run({ getStationPage: () => (n++ === 0 ? problem(429, "rate-limited") : ok(pageOf())) });
    expect(count("getStationPage")).toBe(2);
    expect(a.slug).toBe("koeln-hbf");
  });

  it("a bundle that fails leaves the around and connections cards to say so, the area its loading state (asked again, 0.11.7); the page stands", async () => {
    const { a, count } = await run({ listPlaceCards: () => problem(503, "unavailable") });
    expect(count("listNearby")).toBe(0);
    expect(a.area.kind).toBe("loading");
    expect(a.html).toContain('id="pcard-station-around"');
  });

  it("a station with no point: nothing is read at a point, no cards, the page stands", async () => {
    const { a, count, ops } = await run({ getStationPage: () => ok(pageOf(false)) });
    expect(a.area).toEqual({ kind: "none" });
    for (const id of ["describeLocation", "listPlaceCards", "listNearby", "listStations", "listStopBoards"]) expect(count(id), id).toBe(0);
    expect(ops).toContain("listStationFacilities");
  });

  it("the caller's deadline reaches every read, and the page's clock is the cards' when it gives none", async () => {
    const { a, count } = await run({}, { timeoutMs: 1_500, clock: false });
    expect(count("listPlaceCards")).toBe(1);
    expect(a.area.kind).toBe("ok");
  });

  it("readStationParts asks the point's description and nearby itself when the caller hands neither", async () => {
    const m = createApiMock({ fields: ["StopBoard.slug"], respond: { describeLocation: location } });
    mocks.push(m);
    const r = await readStationParts(createApiCache({ baseUrl: API_BASE, fetchImpl: m.fetch, env: {} }), "de", "koeln-hbf", { at: "50.94181,6.95761", now: NOW });
    expect(r.location).not.toBeNull();
    expect(r.nearby).not.toBeNull();
    expect(m.calls.filter((c) => c.operationId === "describeLocation" || c.operationId === "listNearby")).toHaveLength(2);
  });
});

describe("owner 2026-12-21: the station page's cards", () => {
  it("WEB_PLACE_CARDS_LATER 1: anyone but a verified crawler gets the frames, and the page asks no card read", async () => {
    vi.stubEnv("WEB_PLACE_CARDS_LATER", "1");
    // the key the frames' query is signed with (viafrei-web#287): without one the document reads its cards
    vi.stubEnv("WEB_FRAGMENT_KEY", "7e57".repeat(16));
    try {
      const { m, a } = await run();
      if (a.area.kind !== "ok") throw new Error(a.area.kind);
      expectFrames(m.calls, a.area.html, ["listRoadConditions"]);
    } finally {
      vi.unstubAllEnvs();
    }
  });
});

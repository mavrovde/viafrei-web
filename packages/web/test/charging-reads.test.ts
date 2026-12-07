/**
 * The API reads of one charging page (`WEB_API_SOURCES=charging`), counted on the API mock: the count per operation is
 * pinned, so a read added to the page is a decision a test sees. And a refused read: a card's is that card's error
 * line on a page that stands (200); the site's own, the one read the page cannot stand without, is asked again when the
 * API's admission refuses it (429) and nothing is held.
 *
 * Today's reads of a cold page, 14: the site, its whereabouts, the charging card (whose nearest rows are also the
 * page's "sites nearby", once two reads), road conditions, weather, three parking reads (city, lorry parks, rest
 * areas), the needs, the stop boards, the speed cell, the disabled bays, the neighbouring towns and the zone.
 */
import { afterEach, describe, expect, it } from "vitest";
import { all, first, text } from "@viafrei/design/testing";
import { createApiCache, ESSENTIAL_RETRIES, SITE_CACHE_RULES } from "../src/api/cache.js";
import { CHARGING_CARD_LIMIT, CHARGING_CARD_RADIUS_M, ENERGY_ALTERNATIVES_SHOWN, ENERGY_NEAR_M, nearOf } from "../src/blocks/charging-page.js";
import { BLOCKS_COPY } from "../src/blocks/copy.js";
import type { BlockRead } from "../src/blocks/common.js";
import { PLACE_RINGS_M, readSpeedCell, SPEED_CELL_MARGIN_M, speedCellOf } from "../src/blocks/place-cards.js";
import { resolveChargingPageFromApi } from "../src/lib/energy-page.js";
import { API_BASE, createApiMock, problem, snapshotOf, type ApiMock, type MockReply } from "./api-mock.js";

type Env = { data: Record<string, unknown>; meta: Record<string, unknown> & { generatedAt: string } };
const snap = (id: string): Env => {
  const s = snapshotOf<Env>(id);
  if (s === undefined) throw new Error(`no recorded ${id}`);
  return s;
};
const SLUG = "tanke-koeln-ludwigstr-6-qwertzuiop";
const NEIGHBOUR = "tanke-koeln-gereonstr-yxcvbnmlkj";
const NOW = new Date(snap("getChargingSite").meta.generatedAt);
const ok = (body: unknown): MockReply => ({ status: 200, body });

/** The recorded site under `slug`, at its point or moved by `dLat`/`dLon` degrees (SYNTHETIC: the slug and the move). */
const siteAt = (slug: string, dLat = 0, dLon = 0): Env => {
  const s = snap("getChargingSite");
  const loc = s.data["location"] as { lat: number; lon: number };
  s.data["slug"] = slug;
  s.data["location"] = { lat: loc.lat + dLat, lon: loc.lon + dLon };
  return s;
};
/** The recorded location with the Gemeinde's slug (SYNTHETIC), as production answers it: the page then reads the neighbouring towns too. */
const locationAnswer = (): Env => {
  const s = snap("describeLocation");
  s.data["gemeinde"] = { ...(s.data["gemeinde"] as object), slug: "koeln" };
  return s;
};

let mocks: ApiMock[] = [];
afterEach(() => {
  for (const m of mocks) m.assertClean();
  mocks = [];
});
const mockOf = (r: Readonly<Record<string, (url: URL) => MockReply>> = {}): ApiMock => {
  const m = createApiMock({ respond: { getChargingSite: (u) => ok(siteAt(decodeURIComponent(u.pathname.split("/").pop() ?? ""), u.pathname.endsWith(NEIGHBOUR) ? -0.002 : 0)), describeLocation: () => ok(locationAnswer()), ...r } });
  mocks.push(m);
  return m;
};
const counts = (m: ApiMock): Record<string, number> => {
  const out: Record<string, number> = {};
  for (const c of m.calls) out[c.operationId] = (out[c.operationId] ?? 0) + 1;
  return out;
};

describe("the API reads of one charging page", () => {
  it("a cold page asks 14 reads, each operation pinned (one fewer than before: the sites nearby are the charging card's rows)", async () => {
    const m = mockOf();
    const cache = createApiCache({ baseUrl: API_BASE, fetchImpl: m.fetch, env: {}, rules: SITE_CACHE_RULES });
    const a = await resolveChargingPageFromApi("de", SLUG, { cache, now: () => NOW });
    expect(a.kind).toBe("page");
    expect(counts(m)).toEqual({
      getChargingSite: 1,
      describeLocation: 1,
      listChargingOptions: 1,
      listRoadConditions: 1,
      getWeatherRisk: 1,
      listParkingOptions: 3,
      listNearby: 1,
      listStopBoards: 1,
      listSpeedCameras: 1,
      listParkingBays: 1,
      listNeighbouringPlaces: 1,
      getDrivingRules: 1,
    });
    expect(m.calls).toHaveLength(14);
  });

  it("the same page a minute later asks only what changes by the minute: the zone and the speed cell are kept", async () => {
    let clock = NOW.getTime();
    const m = mockOf();
    const cache = createApiCache({ baseUrl: API_BASE, fetchImpl: m.fetch, env: {}, rules: SITE_CACHE_RULES, now: () => clock });
    await resolveChargingPageFromApi("de", SLUG, { cache, now: () => NOW });
    const before = m.calls.length;
    clock += 60_000;
    await resolveChargingPageFromApi("de", SLUG, { cache, now: () => NOW });
    const again = m.calls.slice(before).map((c) => c.operationId);
    expect(again).not.toContain("getDrivingRules");
    expect(again).not.toContain("listSpeedCameras");
    // the default rule's life (30 s) is past: the live reads are asked again
    expect(again).toContain("getChargingSite");
    expect(again).toHaveLength(14 - 2);
  });

  it("a neighbouring site of the same speed cell, its page read next, does not ask the speed cameras again", async () => {
    const m = mockOf();
    const cache = createApiCache({ baseUrl: API_BASE, fetchImpl: m.fetch, env: {}, rules: SITE_CACHE_RULES });
    await resolveChargingPageFromApi("de", SLUG, { cache, now: () => NOW });
    const before = m.calls.length;
    const b = await resolveChargingPageFromApi("de", NEIGHBOUR, { cache, now: () => NOW });
    expect(b.kind).toBe("page");
    const second = m.calls.slice(before);
    expect(second.filter((c) => c.operationId === "listSpeedCameras")).toHaveLength(0);
    // its other cards are its own point's
    expect(second.filter((c) => c.operationId === "listStopBoards")).toHaveLength(1);
  });
});

describe("a refused read", () => {
  it("a refused card is that card's error line; the page stands with every other card", async () => {
    const m = mockOf({ listSpeedCameras: () => problem(429, "rate-limited"), listStopBoards: () => problem(429, "rate-limited") });
    const cache = createApiCache({ baseUrl: API_BASE, fetchImpl: m.fetch, env: {}, rules: SITE_CACHE_RULES });
    const a = await resolveChargingPageFromApi("de", SLUG, { cache, now: () => NOW });
    if (a.kind !== "page" || a.area.kind !== "ok") throw new Error(`no page with cards: ${a.kind}`);
    const speed = first(a.area.html, "#pcard-speed");
    expect(speed).not.toBeNull();
    expect(text(speed!)).toContain(BLOCKS_COPY.de.place.error);
    expect(first(a.area.html, "#pcard-stations")).not.toBeNull();
    // a card read is never asked again: only the site's own is essential
    expect(counts(m)["listSpeedCameras"]).toBe(1);
    expect(all(a.area.html, "article.pcard").length).toBeGreaterThan(5);
  });

  it("every card refused: the page still stands, its area the cards' error", async () => {
    const fail = () => problem(429, "rate-limited");
    const ids = ["listRoadConditions", "getWeatherRisk", "listParkingOptions", "listChargingOptions", "listNearby", "listStopBoards", "listSpeedCameras", "listParkingBays", "listNeighbouringPlaces", "getDrivingRules"];
    const m = mockOf(Object.fromEntries(ids.map((k) => [k, fail])));
    const cache = createApiCache({ baseUrl: API_BASE, fetchImpl: m.fetch, env: {}, rules: SITE_CACHE_RULES });
    const a = await resolveChargingPageFromApi("de", SLUG, { cache, now: () => NOW });
    expect(a.kind).toBe("page");
  });

  it("the site's own read refused (429) with nothing held is asked again, and the page stands", async () => {
    let n = 0;
    const m = mockOf({ getChargingSite: () => (++n === 1 ? problem(429, "rate-limited") : ok(siteAt(SLUG))) });
    const pauses: number[] = [];
    const cache = createApiCache({ baseUrl: API_BASE, fetchImpl: m.fetch, env: {}, rules: SITE_CACHE_RULES, sleep: (ms) => (pauses.push(ms), Promise.resolve()) });
    const a = await resolveChargingPageFromApi("de", SLUG, { cache, now: () => NOW });
    expect(a.kind).toBe("page");
    expect(counts(m)["getChargingSite"]).toBe(2);
    expect(pauses).toEqual([250]);
  });

  it("refused at every attempt: asked 1 + ESSENTIAL_RETRIES times, then unavailable; any other failure is not asked again", async () => {
    const m = mockOf({ getChargingSite: () => problem(429, "rate-limited") });
    const cache = createApiCache({ baseUrl: API_BASE, fetchImpl: m.fetch, env: {}, sleep: () => Promise.resolve() });
    expect((await resolveChargingPageFromApi("de", SLUG, { cache, now: () => NOW })).kind).toBe("unavailable");
    expect(m.calls).toHaveLength(1 + ESSENTIAL_RETRIES);
    const m5 = mockOf({ getChargingSite: () => problem(503, "unavailable") });
    const c5 = createApiCache({ baseUrl: API_BASE, fetchImpl: m5.fetch, env: {}, sleep: () => Promise.resolve() });
    expect((await resolveChargingPageFromApi("de", SLUG, { cache: c5, now: () => NOW })).kind).toBe("unavailable");
    expect(m5.calls).toHaveLength(1);
  });

  it("a copy held: a refused site read answers from it (stale), never asked again", async () => {
    let clock = NOW.getTime();
    let refuse = false;
    const m = mockOf({ getChargingSite: () => (refuse ? problem(429, "rate-limited") : ok(siteAt(SLUG))) });
    const cache = createApiCache({ baseUrl: API_BASE, fetchImpl: m.fetch, env: {}, now: () => clock, sleep: () => Promise.resolve() });
    await resolveChargingPageFromApi("de", SLUG, { cache, now: () => NOW });
    refuse = true;
    clock += 60_000;
    const before = counts(m)["getChargingSite"] ?? 0;
    expect((await resolveChargingPageFromApi("de", SLUG, { cache, now: () => NOW })).kind).toBe("page");
    expect((counts(m)["getChargingSite"] ?? 0) - before).toBe(1);
  });
});

describe("the shared reads' rules", () => {
  it("the sites nearby off the charging card's answer are the rows a read within ENERGY_NEAR_M would give", () => {
    expect(CHARGING_CARD_RADIUS_M).toBeGreaterThanOrEqual(ENERGY_NEAR_M);
    expect(CHARGING_CARD_LIMIT).toBeGreaterThanOrEqual(ENERGY_ALTERNATIVES_SHOWN + 1);
    const rows = [900, 200, 1_600, 1_400, 1_500, 300, 2_000].map((d, i) => ({ id: `r${String(i)}`, distanceM: d }));
    const card = { data: rows, meta: snap("listChargingOptions").meta, heldMs: 0, stale: false } as unknown as BlockRead;
    expect((nearOf(card)?.data as { distanceM: number }[]).map((r) => r.distanceM)).toEqual([200, 300, 900, 1_400]);
    expect(nearOf(null)).toBeNull();
  });

  it("the speed cell: one centre for the points of a cell; a row outside the point's ring is not listed", async () => {
    expect(speedCellOf({ lat: 50.93836, lon: 6.95513 })).toBe("50.93,6.95");
    expect(speedCellOf({ lat: 50.93999, lon: 6.95999 })).toBe("50.93,6.95");
    expect(speedCellOf({ lat: 50.94001, lon: 6.95513 })).toBe("50.95,6.95");
    // the half diagonal of a cell at 47 degrees north, the cell's widest, stays inside the margin
    const half = Math.hypot(0.01 * 111_195, 0.01 * 111_195 * Math.cos((47 * Math.PI) / 180));
    expect(half).toBeLessThan(SPEED_CELL_MARGIN_M);
    const s = snap("listSpeedCameras");
    const osm = s.data["osm"] as { location: { lat: number; lon: number } }[];
    // SYNTHETIC: one row moved 5.5 km north of the point, still inside the cell's wider ring
    osm[0] = { ...osm[0]!, location: { lat: 50.93836 + 5_500 / 111_195, lon: 6.95513 } };
    const asked: string[] = [];
    const m = mockOf({ listSpeedCameras: (u) => (asked.push(u.search), ok(s)) });
    const cache = createApiCache({ baseUrl: API_BASE, fetchImpl: m.fetch, env: {} });
    const r = await readSpeedCell(cache, "de", "50.93836,6.95513");
    expect(asked).toEqual([`?at=50.93%2C6.95&radius_m=${String(PLACE_RINGS_M.speed + SPEED_CELL_MARGIN_M)}&limit=50&lang=de`]);
    expect((r?.data as { osm: unknown[] }).osm).toHaveLength(osm.length - 1);
  });
});

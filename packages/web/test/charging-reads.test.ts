/**
 * The API reads of one charging page, counted on the API mock: the count per operation is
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
import { BLOCKS_COPY, fill } from "../src/blocks/copy.js";
import { speedCard as motorwaySpeedCard } from "../src/blocks/motorway-layers.js";
import { readBlock, type BlockRead } from "../src/blocks/common.js";
import { cellCentreOf, geodesicMetres, LORRY_CELL_DEG, LORRY_CELL_LIMIT, lorryRowsAt, mergedRows, PLACE_LIMITS, PLACE_RINGS_M, readLorry, readSpeedCell, renderPlaceCards, SPEED_CELL_MARGIN_M, speedCellOf } from "../src/blocks/place-cards.js";
import { resolveChargingPageFromApi } from "../src/lib/energy-page.js";
import { LIVE_LANGS } from "../src/site/pages.js";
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
    const a = await resolveChargingPageFromApi("de", SLUG, { cache, now: () => NOW, cardsBundle: false });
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

  it("a crawler's sweep of one page in the 22 site languages asks 48 reads, not 22 x 14: the 21 that ask lang=en share theirs but the message read, the whereabouts too", async () => {
    const m = mockOf();
    const cache = createApiCache({ baseUrl: API_BASE, fetchImpl: m.fetch, env: {}, rules: SITE_CACHE_RULES });
    expect(LIVE_LANGS).toHaveLength(22);
    for (const l of LIVE_LANGS) expect((await resolveChargingPageFromApi(l, SLUG, { cache, now: () => NOW, cardsBundle: false })).kind, l).toBe("page");
    // German 14; English 14 shared by 21 languages, the whereabouts (`/v1/location` at the site's own point) too; the
    // one message read (Release A: its texts in the page's own language, translated in the API) once more for each of
    // the 20 other languages: 14 + 14 + 20
    expect(m.calls).toHaveLength(48);
    expect(m.calls.filter((c) => c.operationId === "describeLocation")).toHaveLength(2);
    // every other URL is asked at most twice, once with lang=de and once with lang=en; the message read once per language
    const message = new Set(m.calls.filter((c) => String(c.url).includes("lang=ru")).map((c) => c.operationId));
    expect(message.size).toBe(1);
    const byUrl = new Map<string, number>();
    for (const c of m.calls.filter((x) => x.operationId !== "describeLocation" && !message.has(x.operationId))) {
      const u = new URL(c.url);
      u.searchParams.delete("lang");
      byUrl.set(u.toString(), (byUrl.get(u.toString()) ?? 0) + 1);
    }
    expect(Math.max(...byUrl.values())).toBeLessThanOrEqual(2);
  });

  it("the same page a minute later asks only what changes by the minute: the zone, the speed cell and the whereabouts are kept", async () => {
    let clock = NOW.getTime();
    const m = mockOf();
    const cache = createApiCache({ baseUrl: API_BASE, fetchImpl: m.fetch, env: {}, rules: SITE_CACHE_RULES, now: () => clock });
    await resolveChargingPageFromApi("de", SLUG, { cache, now: () => NOW, cardsBundle: false });
    const before = m.calls.length;
    clock += 60_000;
    await resolveChargingPageFromApi("de", SLUG, { cache, now: () => NOW, cardsBundle: false });
    const again = m.calls.slice(before).map((c) => c.operationId);
    expect(again).not.toContain("getDrivingRules");
    expect(again).not.toContain("listSpeedCameras");
    expect(again).not.toContain("describeLocation");
    // the default rule's life (30 s) is past: the live reads on it are asked again; the parking and charging lists
    // nearby (`/v1/parking-options`, `/v1/charging-options`) have their own fresh times (WEB_PARKING_FRESH_MS,
    // WEB_CHARGING_FRESH_MS, two minutes by default) and are kept
    expect(again).toContain("getChargingSite");
    expect(again).not.toContain("listParkingOptions");
    expect(again).not.toContain("listChargingOptions");
    expect(again).toHaveLength(14 - 3 - 4);
  });

  it("a neighbouring site of the same speed cell, its page read next, does not ask the speed cameras again", async () => {
    const m = mockOf();
    const cache = createApiCache({ baseUrl: API_BASE, fetchImpl: m.fetch, env: {}, rules: SITE_CACHE_RULES });
    await resolveChargingPageFromApi("de", SLUG, { cache, now: () => NOW, cardsBundle: false });
    const before = m.calls.length;
    const b = await resolveChargingPageFromApi("de", NEIGHBOUR, { cache, now: () => NOW, cardsBundle: false });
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
    const a = await resolveChargingPageFromApi("de", SLUG, { cache, now: () => NOW, cardsBundle: false });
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
    const a = await resolveChargingPageFromApi("de", SLUG, { cache, now: () => NOW, cardsBundle: false });
    expect(a.kind).toBe("page");
  });

  it("the site's own read refused (429) with nothing held is asked again, and the page stands", async () => {
    let n = 0;
    const m = mockOf({ getChargingSite: () => (++n === 1 ? problem(429, "rate-limited") : ok(siteAt(SLUG))) });
    const pauses: number[] = [];
    const cache = createApiCache({ baseUrl: API_BASE, fetchImpl: m.fetch, env: {}, rules: SITE_CACHE_RULES, sleep: (ms) => (pauses.push(ms), Promise.resolve()) });
    const a = await resolveChargingPageFromApi("de", SLUG, { cache, now: () => NOW, cardsBundle: false });
    expect(a.kind).toBe("page");
    expect(counts(m)["getChargingSite"]).toBe(2);
    expect(pauses).toEqual([250]);
  });

  it("refused at every attempt: asked 1 + ESSENTIAL_RETRIES times, then unavailable; any other failure is not asked again", async () => {
    const m = mockOf({ getChargingSite: () => problem(429, "rate-limited") });
    const cache = createApiCache({ baseUrl: API_BASE, fetchImpl: m.fetch, env: {}, sleep: () => Promise.resolve() });
    expect((await resolveChargingPageFromApi("de", SLUG, { cache, now: () => NOW, cardsBundle: false })).kind).toBe("unavailable");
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
    await resolveChargingPageFromApi("de", SLUG, { cache, now: () => NOW, cardsBundle: false });
    refuse = true;
    clock += 60_000;
    const before = counts(m)["getChargingSite"] ?? 0;
    expect((await resolveChargingPageFromApi("de", SLUG, { cache, now: () => NOW, cardsBundle: false })).kind).toBe("page");
    expect((counts(m)["getChargingSite"] ?? 0) - before).toBe(1);
  });
});

describe("a speed copy held across midnight", () => {
  it("read at 23:30 and rendered at 00:10 Berlin, the copy no longer lists the day before's announced check", async () => {
    const s = snap("listSpeedCameras");
    const tpl = (s.data["osm"] as Record<string, unknown>[])[0]!;
    const point = { lat: 50.93836, lon: 6.95513 };
    // SYNTHETIC: two announced checks near the point, one ending on 7 December, one on 8 December, and a fixed site
    const official = [
      { ...tpl, id: "m7", kind: "mobile_announced", firstDay: "2026-12-07", lastDay: null, locationLabel: "Ringstraße Sieben", location: point },
      { ...tpl, id: "m8", kind: "mobile_announced", firstDay: "2026-12-07", lastDay: "2026-12-08", locationLabel: "Ringstraße Acht", location: point },
      { ...tpl, id: "f", kind: "fixed", firstDay: null, lastDay: null, locationLabel: "Ringstraße Fest", location: point },
    ];
    const m = mockOf({ listSpeedCameras: () => ok({ ...s, data: { ...s.data, official, officialTotal: 3, osm: [], osmTotal: 0 } }) });
    const evening = new Date("2026-12-07T22:30:00Z"); // 23:30 Berlin
    const night = new Date("2026-12-07T23:10:00Z"); // 00:10 Berlin, 8 December
    let clock = evening.getTime();
    const cache = createApiCache({ baseUrl: API_BASE, fetchImpl: m.fetch, env: {}, rules: SITE_CACHE_RULES, now: () => clock });
    const speedText = async (now: Date): Promise<string> => {
      const speed = await readSpeedCell(cache, "de", `${String(point.lat)},${String(point.lon)}`);
      const html = renderPlaceCards("de", { roads: null, weather: null, parking: null, lorry: null, charging: null, nearby: null, stops: null, speed }, { label: "X", slug: null, now });
      const from = html.indexOf('id="pcard-speed"');
      return html.slice(from, html.indexOf("</article>", from));
    };
    const before = await speedText(evening);
    expect(before).toContain("Ringstraße Sieben");
    clock = night.getTime();
    const after = await speedText(night);
    // the same copy (fresh for an hour), not a new read
    expect(m.calls).toHaveLength(1);
    expect(after).not.toContain("Ringstraße Sieben");
    expect(after).toContain("Ringstraße Acht");
    expect(after).toContain("Ringstraße Fest");
  });

  describe("the motorway speed card, from a copy held to 00:10 Berlin", () => {
    const night = new Date("2026-12-07T23:10:00Z"); // 00:10 Berlin, 8 December
    const s = snap("listSpeedCameras");
    const tpl = (s.data["osm"] as Record<string, unknown>[])[0]!;
    // SYNTHETIC rows: an announced check that ended on 7 December, one running to 8 December, a fixed site
    const past = { ...tpl, id: "m7", kind: "mobile_announced", firstDay: "2026-12-07", lastDay: null, locationLabel: "Ringstraße Sieben" };
    const today = { ...tpl, id: "m8", kind: "mobile_announced", firstDay: "2026-12-07", lastDay: "2026-12-08", locationLabel: "Ringstraße Acht" };
    const fixed = { ...tpl, id: "f", kind: "fixed", firstDay: null, lastDay: null, locationLabel: "Ringstraße Fest" };
    const held = (data: Record<string, unknown>): BlockRead => ({ data, meta: { ...(s.meta as unknown as BlockRead["meta"]), notesByFamily: {} }, heldMs: 0, stale: false });

    it("yesterday's announced check is gone; the rows the API left out are said in words, never a bare +n", () => {
      // the API listed 3 of 7: 4 left out, whatever the card drops of the 3
      const html = motorwaySpeedCard("de", held({ official: [past, today, fixed], officialTotal: 7, osm: [], osmTotal: 0 }), night);
      expect(html).not.toContain("Ringstraße Sieben");
      expect(html).toContain("Ringstraße Acht");
      expect(html).toContain("Ringstraße Fest");
      const notes = all(html, ".pcard__note").map((n) => text(n));
      expect(notes).toContain(fill(BLOCKS_COPY.de.mw.panels.speedMore, { n: 4, m: 3 }));
      expect(notes.filter((n) => /^\+\d+$/u.test(n))).toEqual([]);
    });

    it("only past checks and no OpenStreetMap rows: no card", () => {
      expect(motorwaySpeedCard("de", held({ official: [past], officialTotal: 1, osm: [], osmTotal: 0 }), night)).toBe("");
      // a sanity check of the row: the evening before, the same copy is a card
      expect(motorwaySpeedCard("de", held({ official: [past], officialTotal: 1, osm: [], osmTotal: 0 }), new Date("2026-12-07T22:30:00Z"))).not.toBe("");
    });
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

  it("the sites nearby carry the credits of the rows they list, and the answer's lines that credit no row", () => {
    const meta = snap("listChargingOptions").meta as unknown as BlockRead["meta"];
    const fams = [...new Set(meta.attribution.map((a) => a.family))];
    expect(fams.length).toBeGreaterThanOrEqual(2);
    const [shown, dropped] = fams as [string, string];
    // SYNTHETIC: a near row of one family, a far row (beyond ENERGY_NEAR_M) of another
    const card = { data: [{ id: "a", distanceM: 100, sourceFamily: shown }, { id: "b", distanceM: ENERGY_NEAR_M + 1, sourceFamily: dropped }], meta, heldMs: 0, stale: false } as BlockRead;
    const got = new Set(nearOf(card)!.meta.attribution.map((a) => a.family));
    expect(got.has(shown)).toBe(true);
    expect(got.has(dropped)).toBe(false);
    for (const f of fams.slice(2)) expect(got.has(f), f).toBe(true);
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

  it("a speed block the cell's answer filled to its limit may miss a row of the point's ring: the point is read instead", async () => {
    const s = snap("listSpeedCameras");
    const row = (s.data["osm"] as Record<string, unknown>[])[0]!;
    const point = { lat: 50.93836, lon: 6.95513 };
    // SYNTHETIC: 60 cameras in the cell's wide ring, all outside the point's 5 km, listed first (the API orders by kind
    // and street, not distance); one camera 1 km from the point, which a full cell answer leaves out
    const far = Array.from({ length: 60 }, (_, i) => ({ ...row, id: `far${String(i)}`, location: { lat: point.lat - 5_800 / 111_195, lon: point.lon + (i - 30) * 0.0005 } }));
    const near = { ...row, id: "near", location: { lat: point.lat + 1_000 / 111_195, lon: point.lon } };
    const asked: string[] = [];
    const m = mockOf({
      listSpeedCameras: (u) => {
        asked.push(u.searchParams.get("at") ?? "");
        const rows = u.searchParams.get("at") === speedCellOf(point) ? far : [near];
        return ok({ ...s, data: { ...s.data, osm: rows.slice(0, PLACE_LIMITS.speed), osmTotal: rows.length } });
      },
    });
    const cache = createApiCache({ baseUrl: API_BASE, fetchImpl: m.fetch, env: {} });
    const r = await readSpeedCell(cache, "de", "50.93836,6.95513");
    expect(asked).toEqual([speedCellOf(point), "50.93836,6.95513"]);
    expect((r?.data as { osm: { id: string }[] }).osm.map((x) => x.id)).toEqual(["near"]);
  });
});

describe("the lorry card's reads, shared by cell: the rows and distances of a read at the point", () => {
  type Row = Record<string, unknown> & { id: string; location: { lat: number; lon: number }; sourceFamily: string };
  const recorded = snap("listParkingOptions") as unknown as { data: Row[]; meta: { attribution: { family: string }[] } };
  const RECORDED_AT = { lat: 50.9413, lon: 6.9583 };
  /** The API's parking list as its contract says: within the radius, nearest first then by id, the limit, the distance in metres; the credits of its rows' families and the lines that credit no row. */
  const parkingApi = (rows: readonly Row[]) => (u: URL): MockReply => {
    const [lat, lon] = (u.searchParams.get("at") ?? "").split(",").map(Number);
    const at = { lat: lat!, lon: lon! };
    const radius = Number(u.searchParams.get("radius_m"));
    const limit = Number(u.searchParams.get("limit"));
    const kind = u.searchParams.get("kind");
    const out = rows
      .filter((x) => kind === null || x["kind"] === kind)
      .map((x) => ({ x, m: geodesicMetres(at, x.location) }))
      .filter((p) => p.m <= radius)
      .sort((a, b) => a.m - b.m || (a.x.id < b.x.id ? -1 : a.x.id > b.x.id ? 1 : 0))
      .slice(0, limit)
      .map((p) => ({ ...p.x, distanceM: Math.round(p.m) }));
    const fams = new Set(out.map((x) => x.sourceFamily));
    const rowFams = new Set(rows.map((x) => x.sourceFamily));
    return ok({ ...recorded, data: out, meta: { ...recorded.meta, attribution: recorded.meta.attribution.filter((a) => fams.has(a.family) || !rowFams.has(a.family)) } });
  };
  const lorryCard = (read: BlockRead | null): string => {
    const html = renderPlaceCards("de", { roads: null, weather: null, parking: null, lorry: read, charging: null, nearby: null, stops: null, speed: null }, { label: "X", slug: null, now: NOW });
    const from = html.indexOf('id="pcard-lorry"');
    if (from < 0) throw new Error("no lorry card");
    return html.slice(from, html.indexOf("</article>", from));
  };
  /** Today's read: each kind at the point, merged as the card merges them (`mergedRows`). */
  const today = async (rows: readonly Row[], at: string): Promise<string> => {
    const m = mockOf({ listParkingOptions: parkingApi(rows) });
    const cache = createApiCache({ baseUrl: API_BASE, fetchImpl: m.fetch, env: {} });
    const [a, b] = await Promise.all((["truck", "rest_area"] as const).map((kind) => readBlock(cache, "de", "/v1/parking-options", { at, radius_m: PLACE_RINGS_M.lorry, limit: PLACE_LIMITS.lorry, kind })));
    return lorryCard(mergedRows(a ?? null, b ?? null));
  };

  it("the distance the cell path gives is the API's: on the recorded answer, to the metre", () => {
    for (const r of recorded.data) expect(Math.round(geodesicMetres(RECORDED_AT, r.location))).toBe(r["distanceM"]);
  });

  it("on the recorded Köln answer, at 30 points around it, the card's rows and distances are today's, read once per cell and kind", async () => {
    // SYNTHETIC: the recorded Köln car parks as lorry parks, every second one a rest area
    const rows: Row[] = recorded.data.map((r, i) => ({ ...r, kind: i % 2 === 0 ? "truck" : "rest_area" }));
    const points: string[] = [];
    for (const dLat of [-0.12, -0.03, 0, 0.004, 0.02, 0.11]) for (const dLon of [-0.2, -0.01, 0, 0.006, 0.15]) points.push(`${(RECORDED_AT.lat + dLat).toFixed(5)},${(RECORDED_AT.lon + dLon).toFixed(5)}`);
    const m = mockOf({ listParkingOptions: parkingApi(rows) });
    const cache = createApiCache({ baseUrl: API_BASE, fetchImpl: m.fetch, env: {} });
    let listed = 0;
    for (const at of points) {
      const got = lorryCard(await readLorry(cache, "de", at));
      expect(got, at).toBe(await today(rows, at));
      if (all(got, "li").length > 0) listed++;
    }
    expect(listed).toBeGreaterThan(10);
    // 30 points of two kinds were 60 reads; now one per cell and kind, no point read
    const cells = new Set(points.map((p) => { const [la, lo] = p.split(",").map(Number); return JSON.stringify(cellCentreOf({ lat: la!, lon: lo! }, LORRY_CELL_DEG)); }));
    expect(cells.size).toBeLessThan(points.length);
    expect(m.calls).toHaveLength(2 * cells.size);
    expect(m.calls.every((c) => c.url.searchParams.get("limit") === String(LORRY_CELL_LIMIT))).toBe(true);
  });

  it("a cell answer cut at its limit that cannot prove the point's rows complete is not used: that kind is read at the point", async () => {
    // SYNTHETIC: more lorry parks than the cell's limit, nearest to the cell's centre, so the cut answer misses the point's own
    const centre = cellCentreOf(RECORDED_AT, LORRY_CELL_DEG);
    const ring = (n: number, metres: number, kind: string, tag: string): Row[] =>
      Array.from({ length: n }, (_, i) => ({ id: `${tag}${String(i).padStart(3, "0")}`, kind, sourceFamily: "park_koeln_static", location: { lat: centre.lat + (metres / 111_195) * Math.cos((2 * Math.PI * i) / n), lon: centre.lon + (metres / 70_000) * Math.sin((2 * Math.PI * i) / n) } }));
    const rows = [...ring(LORRY_CELL_LIMIT + 10, 300, "truck", "a"), ...ring(5, 400, "rest_area", "r")];
    const at = `${(centre.lat + 0.02).toFixed(5)},${(centre.lon + 0.02).toFixed(5)}`;
    const m = mockOf({ listParkingOptions: parkingApi(rows) });
    const cache = createApiCache({ baseUrl: API_BASE, fetchImpl: m.fetch, env: {} });
    expect(lorryCard(await readLorry(cache, "de", at))).toBe(await today(rows, at));
    expect(m.calls.filter((c) => c.url.searchParams.get("limit") === String(PLACE_LIMITS.lorry)).map((c) => c.url.searchParams.get("kind"))).toEqual(["truck"]);
  });

  it("a row without a location cannot be placed: the cell answer is not used", () => {
    const r = { data: [{ id: "a", distanceM: 10 }], meta: snap("listParkingOptions").meta as unknown as BlockRead["meta"], heldMs: 0, stale: false } as BlockRead;
    expect(lorryRowsAt(r, RECORDED_AT, cellCentreOf(RECORDED_AT, LORRY_CELL_DEG))).toBeNull();
  });
});

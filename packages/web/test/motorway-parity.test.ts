/**
 * The motorway page from viafrei-api renders what today's page renders: its sections in its order, in every live
 * language (`fixtures/todays-motorway-outline.json`, the h2 outline recorded from today's page's own renderer over its
 * A7 test page, never typed by hand: `bash packages/web/scripts/record-todays-motorway-outline.sh <checkout of the main
 * app>`, recorded from the main app at commit 25ac109217de3141308347fd68a1950711dc7c77, which its `_about` names); a road whose conditions carry no Autobahn GmbH reading (`roadWide` and `motorway`
 * null) is the quiet page today's page writes, never unavailable; and the towns below the road, still a proposed
 * operation, are not asked until the released contract offers them.
 * FIXTURES: the RECORDED production answer of GET /v1/motorways/A3/conditions (rendered as the A7: the page reads the
 * road from its address), SYNTHETIC junctions and a SYNTHETIC line of the road for the map.
 */
import { readFileSync } from "node:fs";
import { PAGE_HEAD_COPY } from "@viafrei/design";
import { all, first, text } from "@viafrei/design/testing";
import { afterEach, describe, expect, it } from "vitest";
import { createApiCache } from "../src/api/cache.js";
import { RELEASED_GET_OPERATIONS } from "../src/api/client.js";
import { BLOCKS_COPY, fill } from "../src/blocks/copy.js";
import type { BlockRead } from "../src/blocks/common.js";
import { fetchMotorwayPageFromApi } from "../src/features/motorway/read.js";
import type { PlacedReport } from "../src/features/motorway/junctions.js";
import { OVERVIEW_LABELS_MAX } from "../src/features/map/labels.js";
import { scaleKm } from "../src/features/map/scale.js";
import { placeDelayLabels } from "../src/features/motorway/map-geometry.js";
import { roadMapHtml } from "../src/features/motorway/map.js";
import { foldSearch, queryOf, scoreOf, suggestions } from "../src/blocks/motorway-search.js";
import { filterCardsOf } from "../src/lib/motorway-filter.js";
import { motorwayHeadOf } from "../src/lib/motorway-head.js";
import { resolveMotorwayPage } from "../src/lib/motorway-page.js";
import { LIVE_LANGS, type Lang } from "../src/site/pages.js";
import { API_BASE, createApiMock, exampleOf, snapshotOf, type ApiMock, type MockReply } from "./api-mock.js";

type Outline = readonly { readonly id: string; readonly text: string }[];
const RECORDED = JSON.parse(readFileSync(new URL("./fixtures/todays-motorway-outline.json", import.meta.url), "utf8")) as { readonly road: string; readonly outline: Readonly<Record<string, Outline>> };
const ROAD = RECORDED.road;

type Envelope = { data: Record<string, unknown>; meta: { generatedAt: string } & Record<string, unknown> };
const conditions = (): Envelope => {
  const s = snapshotOf<Envelope>("getMotorwayConditions");
  if (s === undefined) throw new Error("no recorded getMotorwayConditions");
  return structuredClone(s);
};
const NOW = new Date(conditions().meta.generatedAt);
/**
 * SYNTHETIC junctions of the road, north to south: the thirty of today's A7 test page (its route strip), each number,
 * name and point as it renders them (an interchange every fifth from the third; the first ten in Schleswig-Holstein,
 * the last in Niedersachsen, the rest in Hamburg).
 */
const EXITS = Array.from({ length: 30 }, (_, i) => ({
  id: `lcl:${String(40000 + i)}`,
  number: String(i + 1),
  name: `${i % 5 === 2 ? "AK" : "AS"} Probeort-${String(i)}`,
  kind: i % 5 === 2 ? "interchange" : "junction",
  state: i < 10 ? "01" : i < 29 ? "02" : "03",
  lat: Math.round((54 - i * 0.1) * 10) / 10,
  lon: 9.5,
}));
const motorways = (): unknown => {
  const s = snapshotOf<{ data: Record<string, unknown>[]; meta: unknown }>("listMotorways");
  if (s === undefined) throw new Error("no recorded listMotorways");
  return { ...s, data: [{ ...s.data[0], road: ROAD, name: ROAD, exits: EXITS }] };
};
/** The map's lines: the road's one chain through its junctions, in the answer's shape (`[lon, lat]`). */
const lines = (): unknown => {
  const s = conditions();
  return { data: { type: "FeatureCollection", features: [{ type: "Feature", geometry: { type: "MultiLineString", coordinates: [EXITS.map((e) => [e.lon, e.lat])] }, properties: { road: ROAD } }] }, meta: { ...s.meta, attribution: (s.meta["attribution"] as { family: string }[]).filter((a) => a.family === "bast_lcl") } };
};

let mocks: ApiMock[] = [];
afterEach(() => {
  for (const m of mocks) m.assertClean();
  mocks = [];
});
const ok = (body: unknown): MockReply => ({ status: 200, body });
const cacheOf = (o: Parameters<typeof createApiMock>[0] = {}) => {
  const m = createApiMock({ ...o, respond: { listMotorways: () => ok(motorways()), getMotorwayConditions: () => ok(conditions()), getMapMotorways: () => ok(lines()), ...o.respond } });
  mocks.push(m);
  return { m, cache: createApiCache({ baseUrl: API_BASE, fetchImpl: m.fetch, env: {} }) };
};

const DAY = 86_400_000;
/**
 * The conditions of today's A7 test page, SYNTHETIC, in the answer's shape: one closure at the fourth junction, no jam,
 * no roadworks and no further warning, and one planned full closure two days ahead at the eleventh junction.
 */
const todays = (): Envelope => {
  const c = conditions();
  const d = c.data as Record<string, unknown> & { situations: Record<string, unknown>[]; roadStatus: { items: Record<string, unknown>[]; windowEnd: string } };
  const closure = d.situations.find((x) => x["kind"] === "closure") ?? {};
  const item = d.roadStatus.items[0] ?? {};
  const roadWide = d["roadWide"] as Record<string, unknown>;
  Object.assign(d, {
    situations: [{ ...closure, road: ROAD, blocked: true, closureScope: "carriageway", headline: "A7 Beispielsperrung", location: { lat: 53.7, lon: 9.5 }, position: { fromKm: null, toKm: null, junctionFrom: "Probeort-3", junctionFromNumber: "4", junctionTo: "Probeort-4", junctionToNumber: "5" } }],
    roadWide: { ...roadWide, closures: 1, jams: 0, warnings: 0, roadworks: 0, police: { jams: 0, closures: 0 } },
    roadStatus: { ...d.roadStatus, windowEnd: new Date(NOW.getTime() + 7 * DAY).toISOString(), items: [{ ...item, status: "planned", road: ROAD, title: "A7 Beispielsperrung geplant", subtitle: null, lat: 53, lon: 9.5, from: new Date(NOW.getTime() + 2 * DAY).toISOString() }] },
  });
  return c;
};

const junctionOf = (i: number): Record<string, unknown> => {
  const e = EXITS[i]!;
  return { id: e.id, number: e.number, name: e.name, kind: e.kind, state: e.state, lat: e.lat, lon: e.lon };
};
const nearJunction = (i: number, dLon = 0.004): { lat: number; lon: number } => ({ lat: EXITS[i]!.lat, lon: 9.5 + dLon });
const observed = new Date(NOW.getTime() - 10 * 60_000).toISOString();
/** SYNTHETIC parking sites along the road (`listMotorwayParking`): an Autohof with free spaces, a rest area full, a car park. */
const parkingA7 = (): unknown => {
  const s = snapshotOf<{ data: Record<string, unknown>[]; meta: Record<string, unknown> }>("listMotorwayParking");
  if (s === undefined) throw new Error("no recorded listMotorwayParking");
  const row = (o: Record<string, unknown>): Record<string, unknown> => ({ operator: null, distanceM: null, occupancy: null, termsRequired: false, amenities: { present: [], absent: [] }, nearbyAmenities: [], ...o });
  return {
    ...s,
    data: [
      row({ id: "p:a1", name: "Autohof Probeort", kind: "truck_parking", location: nearJunction(5), occupancy: { free: 12, total: 40, state: "free", observedAt: observed }, sourceFamily: "park_bosch_dyn", amenities: { present: ["shower", "restaurant"], absent: ["wifi"] } }),
      row({ id: "p:a2", name: "Rastanlage Probeort-Ost", kind: "rest_area", location: nearJunction(14), occupancy: { free: 0, total: 30, state: "full", observedAt: observed }, sourceFamily: "park_bosch_dyn" }),
      row({ id: "p:a3", name: "Parkplatz Probeort-Süd", kind: "lot", location: nearJunction(22), sourceFamily: "truckpark_static" }),
    ],
  };
};
const carParksA7 = (): unknown => {
  const e = exampleOf<{ data: Record<string, unknown>; meta: Record<string, unknown> }>("listMotorwayCarParks");
  return { ...e, data: { road: ROAD, carParks: [{ id: "way/1", name: "P+R Probeort", street: "Bahnhofstraße", houseNumber: "2", location: nearJunction(8, 0.01), distanceM: 640, extractDate: "2026-03-01", junction: junctionOf(8) }] } };
};
const chargingA7 = (): unknown => {
  const e = exampleOf<{ data: Record<string, unknown>; meta: Record<string, unknown> }>("listMotorwayCharging");
  const site = (o: Record<string, unknown>): Record<string, unknown> => ({ operator: null, address: { street: null, number: null, postcode: null, city: null }, distanceM: 200, points: 4, status: null, sourceEnded: false, lastPublishedAt: null, sourceFamily: "charge_alpha", alsoFamilies: [], ...o });
  return {
    ...e,
    data: {
      road: ROAD,
      sites: [
        site({ siteId: "cs-1", name: "Schnelllader Probeort", operator: "Strom AG", location: nearJunction(3), maxPowerKw: 300, status: { free: 3, occupied: 1, outOfOrder: 0, stale: false, total: 4, observedAt: observed }, junction: junctionOf(3) }),
        site({ siteId: "cs-2", name: null, operator: "Laden GmbH", location: nearJunction(19), points: 2, maxPowerKw: 50, junction: junctionOf(19) }),
      ],
    },
  };
};
const speedA7 = (): unknown => {
  const e = exampleOf<{ data: { official: Record<string, unknown>[]; osm: Record<string, unknown>[] }; meta: Record<string, unknown> }>("listMotorwaySpeedCameras");
  const [o0, s0] = [e.data.official[0] ?? {}, e.data.osm[0] ?? {}];
  return { ...e, data: { road: ROAD, official: [{ ...o0, id: "se:1", locationLabel: "Probeort-Brücke", location: nearJunction(12), junction: junctionOf(12) }], officialTotal: 3, osm: [{ ...s0, id: "osm:1", location: nearJunction(25), junction: junctionOf(25) }], osmTotal: 1 } };
};
/** The services of the road, each answered by its SYNTHETIC rows. */
const SERVICES = { listMotorwayParking: () => ok(parkingA7()), listMotorwayCarParks: () => ok(carParksA7()), listMotorwayCharging: () => ok(chargingA7()), listMotorwaySpeedCameras: () => ok(speedA7()) } as const;

const decode = (s: string): string => s.replace(/&quot;/gu, '"').replace(/&#39;/gu, "'").replace(/&lt;/gu, "<").replace(/&gt;/gu, ">").replace(/&amp;/gu, "&");
const strip = (html: string): string => html.replace(/<[^>]+>/gu, "").replace(/[^\S  ]+/gu, " ").trim();
/** Every h2 of a fragment in page order: its id and its text, read as the recording read today's page. */
const outlineOf = (html: string): Outline => [...html.matchAll(/<h2\b[^>]*\bid="([^"]*)"[^>]*>([\s\S]*?)<\/h2>/gu)].map((m) => ({ id: m[1] ?? "", text: strip(decode(m[2] ?? "")) }));
const htmlOf = (r: Awaited<ReturnType<typeof fetchMotorwayPageFromApi>>): string => {
  if (r.kind !== "page") throw new Error(`no page: ${r.kind}`);
  return r.html;
};

describe("the API path's road page has today's sections, in today's order", () => {
  it("the recording holds every live language, each the eight sections of today's road page", () => {
    expect(Object.keys(RECORDED.outline).sort()).toEqual([...LIVE_LANGS].sort());
    for (const lang of LIVE_LANGS) expect(RECORDED.outline[lang]?.map((h) => h.id), lang).toEqual(["ampel-h", "motorway-now-t", "mw-map-h", "mw-lists", "mw-route", "mw-rules-t", "mw-faq-h", "motorway-ask-t"]);
  });

  it("the h2 outline equals today's page's, ids and words, in every live language", async () => {
    for (const lang of LIVE_LANGS) {
      const { cache } = cacheOf();
      const html = htmlOf(await fetchMotorwayPageFromApi(lang, ROAD, cache, {}, () => NOW));
      expect(outlineOf(html), lang).toEqual(RECORDED.outline[lang]);
      expect(html, lang).toContain('id="mwk-cities"');
    }
  });

  it("the sections' contents: the map marks and links its rows, the lists stand in the grid, the rules, the questions and the examples", async () => {
    const { cache } = cacheOf();
    const html = htmlOf(await fetchMotorwayPageFromApi("de", ROAD, cache, {}, () => NOW));
    expect(html).toMatch(/^<section class="motorway" id="motorway" [^>]* aria-labelledby="motorway-now-t">/u);
    expect(first(html, "path.mw-line")).not.toBeNull();
    expect(html).toMatch(/<a class="map-link" href="#mw-c0">/u);
    expect(html).toContain('id="mw-c0"');
    expect(html).toMatch(/<div class="place__cards mwk-grid" id="mw-cards"><section class="pcard mwk(?: mwk--cut)?" id="mwk-closures"/u);
    expect(html).toContain("Rettungsgasse");
    expect(all(html, '#mw-rules span[translate="no"]').map((e) => text(e))).toContain("§ 11 Abs. 2 StVO");
    expect(html).toContain("Geprüft am 19. September 2026");
    const faqRows = all(html, ".motorway-faq dt").map((e) => text(e));
    expect(faqRows[0]).toBe(fill(BLOCKS_COPY.de.mw.faq.closedQ, { road: ROAD }));
    expect(text(first(html, ".motorway-faq dd") ?? { text: "" })).toMatch(/^Ja/u);
    expect((html.match(/<q class="pcard__q">/gu) ?? []).length).toBe(3);
    expect(first(html, ".endpoint-chip")).not.toBeNull();
    // the map, the lists and the route in today's order, the questions and the assistant block after the sources
    const at = (s: string): number => html.indexOf(s);
    expect([at('id="motorway-ampel"'), at('id="motorway-now-t"'), at('id="mw-map-h"'), at('id="mw-lists"'), at('id="mw-route"'), at('id="mw-rules"'), at('id="mw-faq-h"'), at('id="motorway-ask-t"')].every((x, i, xs) => x > (xs[i - 1] ?? -1))).toBe(true);
  });

  it("Release B: the closures card holds the Autobahn closure list's closures; a closure of another list is on no card, as in 0.11.7", async () => {
    const recorded = conditions().data["situations"] as Record<string, unknown>[];
    const closed = recorded.filter((s) => s["kind"] === "closure").length;
    const blocked = recorded.filter((s) => s["kind"] === "roadworks" && s["blocked"] === true).length;
    expect(closed).toBeGreaterThan(0);
    const page = async (origin: string | null | undefined): Promise<string> => {
      const c = conditions();
      c.data["situations"] = recorded.map((s) => (s["kind"] === "closure" && origin !== undefined ? { ...s, autobahnList: origin } : s));
      const { cache } = cacheOf({ respond: { getMotorwayConditions: () => ok(c) } });
      return htmlOf(await fetchMotorwayPageFromApi("de", ROAD, cache, {}, () => NOW));
    };
    const rows = (html: string): number => new Set(html.match(/id="mw-c\d+"/gu) ?? []).size;
    // without the field (the API before Release B) every closure keeps its card, as before
    expect(rows(await page(undefined))).toBe(closed + blocked);
    // another publisher's (no list): the old path
    expect(rows(await page(null))).toBe(closed + blocked);
    expect(rows(await page("closure"))).toBe(closed + blocked);
    // the warning list's closures, and the ramp closures 0.11.7 never read, leave the card, its rows and the map's
    // links to them; the blocked works stay
    for (const list of ["warning", "closure_entry_exit"]) {
      const html = await page(list);
      expect(rows(html), list).toBe(blocked);
      expect(html, list).not.toContain(`href="#mw-c${String(blocked)}"`);
    }
  });

  it("an exit page has today's sections but the road's questions, as today's exit page", async () => {
    const { cache } = cacheOf();
    const html = htmlOf(await fetchMotorwayPageFromApi("de", ROAD, cache, { segment: "exit-21-probeort-20", verdict: "listed" }, () => NOW));
    // today's exit page: the exit's two directions (#exit-ways) stand in the first block, before the Ampel
    expect(outlineOf(html).map((h) => h.id)).toEqual(["exit-ways-h", "ampel-h", "motorway-now-t", "mw-map-h", "mw-lists", "mw-route", "mw-rules-t", "motorway-ask-t"]);
  });

  it("F4b: a line broken in two caps each chain's ends, lists the break under the map and names it in the intro; a spur is no break", async () => {
    const pts = EXITS.map((e) => [e.lon, e.lat]);
    // two chains (junctions 0–11 and 12–29) and a two-point spur touching the first within a kilometre
    const spur = [[9.5, 53.0], [9.55, 53.0]];
    const broken = (): unknown => ({ ...(lines() as object), data: { type: "FeatureCollection", features: [{ type: "Feature", geometry: { type: "MultiLineString", coordinates: [pts.slice(0, 12), spur, pts.slice(12)] }, properties: { road: ROAD } }] } });
    const { cache } = cacheOf({ respond: { getMapMotorways: () => ok(broken()) } });
    const html = htmlOf(await fetchMotorwayPageFromApi("de", ROAD, cache, {}, () => NOW));
    const ends = /<path class="mw-ends" d="([^"]*)"/u.exec(html)?.[1] ?? "";
    expect((ends.match(/M/gu) ?? []).length).toBe(6);
    expect(lisOf(html, ".motorway__gaps")).toEqual([fill(BLOCKS_COPY.de.mw.map.gap, { a: "AS Probeort-11", b: "AK Probeort-12" })]);
    expect(strip(decode(html))).toContain(fill(BLOCKS_COPY.de.mw.intro.gap, { a: "AS Probeort-11", b: "AK Probeort-12" }));
    // one chain: no break, no list, no clause
    const { cache: c1 } = cacheOf();
    const one = htmlOf(await fetchMotorwayPageFromApi("de", ROAD, c1, {}, () => NOW));
    expect(one).not.toContain("motorway__gaps");
    expect(strip(decode(one))).not.toContain("ihr Verlauf ist");
  });

  it("no line of the road in the lines answer: no map and no map heading, as today's page for a road whose course it does not hold", async () => {
    const { cache } = cacheOf({ respond: { getMapMotorways: () => ok({ ...(lines() as object), data: { type: "FeatureCollection", features: [] } }) } });
    const html = htmlOf(await fetchMotorwayPageFromApi("de", ROAD, cache, {}, () => NOW));
    expect(html).not.toContain('id="mw-map-h"');
    expect(outlineOf(html).map((h) => h.id)).toEqual(["ampel-h", "motorway-now-t", "mw-lists", "mw-route", "mw-rules-t", "mw-faq-h", "motorway-ask-t"]);
  });
});

describe("conditions without the road's Autobahn GmbH reading (roadWide and motorway null)", () => {
  const unread = (): Envelope => {
    const c = conditions();
    Object.assign(c.data, { roadWide: null, motorway: null });
    return c;
  };

  it("are the quiet page today's page writes, never unavailable: no live row, no count, every question answered no, in every live language", async () => {
    for (const lang of LIVE_LANGS) {
      const { cache } = cacheOf({ respond: { getMotorwayConditions: () => ok(unread()) } });
      const r = await fetchMotorwayPageFromApi(lang, ROAD, cache, {}, () => NOW);
      expect(r.kind, lang).toBe("page");
      const html = htmlOf(r);
      expect(r.kind === "page" && r.state, lang).toBe("empty");
      // today's live cards stand empty, each a chip of the quiet line saying "none"; no further warnings card
      for (const k of ["closures", "jams", "roadworks"]) {
        expect(first(html, `#mw-quiet #mwk-${k}`)?.tag, `${lang} ${k}`).toBe("details");
        expect(text(first(html, `#mwk-${k} .motorway__none`) ?? { text: "" }), `${lang} ${k}`).toBe(BLOCKS_COPY[lang].mw.page.noneHere);
      }
      expect(html.match(/id="mwk-warnings"|<li id="mw-[cjrx]\d[^>]*>.{0,200}/u)?.[0], lang).toBeUndefined();
      // no reason drawn from a row; the limited-sight reason the answer states stays (it keeps today's lamp from green)
      expect(all(html, "#ampel-why li").length, lang).toBe(1);
      expect(html, lang).not.toMatch(/<a href="#mwk-/u);
      expect(html, lang).toContain(BLOCKS_COPY[lang].mw.page.quiet.split("{t}")[0] ?? "?");
      expect(html, lang).not.toMatch(/<a class="map-link" href="#mw-[cjrx]\d/u);
      expect(outlineOf(html).map((h) => h.id), lang).toEqual(["ampel-h", "motorway-now-t", "mw-map-h", "mw-lists", "mw-route", "mw-rules-t", "mw-faq-h", "motorway-ask-t"]);
      const no = (k: "closedNo" | "worksNo" | "jamNo"): string => BLOCKS_COPY[lang].mw.faq[k].split("{road}")[0] ?? "?";
      for (const k of ["closedNo", "worksNo", "jamNo"] as const) expect(html, `${lang} ${k}`).toContain(no(k));
    }
  });

  it("a verified crawler gets the page, never the 503: the address resolves to a page, and only an unavailable answer or an exit without a verdict is the 503", async () => {
    const { cache } = cacheOf({ respond: { getMotorwayConditions: () => ok(unread()) } });
    const a = await resolveMotorwayPage("de", ROAD.toLowerCase(), undefined, new URLSearchParams(), { cache, catalogue: cache });
    expect(a.kind).toBe("page");
    const route = readFileSync(new URL("../src/pages/[lang]/autobahn/[road]/[...rest].astro", import.meta.url), "utf8");
    expect(route.match(/unavailableAnswer\(/gu)).toHaveLength(2);
    expect(route).toContain('if (a.kind === "unavailable") return unavailableAnswer(lang, Astro.request);');
    // the other one is an exit page whose exit list nobody has read (`exit-robots-route.test.ts`)
    expect(route).toContain("if (exitUndecidedFor(a, Astro.request.headers)) return unavailableAnswer(lang, Astro.request);");
  });
});

describe("the towns below the road, released in 2.7.1", () => {
  it("the released contract offers them, so the page asks them once and lists them in their card", async () => {
    expect(Object.hasOwn(RELEASED_GET_OPERATIONS, "/v1/motorways/{road}/places")).toBe(true);
    const { m, cache } = cacheOf();
    const html = htmlOf(await fetchMotorwayPageFromApi("de", ROAD, cache, {}, () => NOW));
    expect(m.calls.filter((c) => c.url.pathname === `/v1/motorways/${ROAD}/places`)).toHaveLength(1);
    expect(html).toContain('id="mwk-cities"');
  });
});

const blockOf = (body: unknown, stale = false): BlockRead => {
  const e = body as { data: unknown; meta: BlockRead["meta"] };
  return { data: e.data, meta: { ...e.meta, notesByFamily: {} }, heldMs: 0, stale };
};
const servicesPage = async (lang: Lang = "de", respond: Readonly<Record<string, () => MockReply>> = {}): Promise<string> => {
  const { cache } = cacheOf({ respond: { getMotorwayConditions: () => ok(todays()), ...SERVICES, ...respond } });
  return htmlOf(await fetchMotorwayPageFromApi(lang, ROAD, cache, {}, () => NOW));
};
const cardOf = (html: string, kind: string): string => {
  const m = new RegExp(`<section class="pcard mwk[^"]*" id="mwk-${kind}"[\\s\\S]*?</section>`, "u").exec(html);
  return m?.[0] ?? "";
};
const lisOf = (html: string, sel: string): string[] => all(html, `${sel} li`).map((e) => text(e));

describe("the service cards from the released motorway operations, with today's contents and order", () => {
  it("asks the road's parking, OpenStreetMap car parks, charging and speed enforcement, and no fuel operation", async () => {
    const { m, cache } = cacheOf({ respond: { getMotorwayConditions: () => ok(todays()), ...SERVICES } });
    await fetchMotorwayPageFromApi("de", ROAD, cache, {}, () => NOW);
    const asked = m.calls.map((c) => c.url.pathname);
    for (const p of ["parking-options", "car-parks", "charging", "speed-cameras"]) expect(asked, p).toContain(`/v1/motorways/${ROAD}/${p}`);
    expect(asked.some((p) => /fuel/u.test(p))).toBe(false);
    // review of #200: the speed blocks are asked at the API's most (200), so the card lists every location it has
    expect(m.calls.find((c) => c.url.pathname.endsWith("/speed-cameras"))?.url.searchParams.get("limit")).toBe("200");
  });

  it("parking: today's groups (the Autohof first), each row's kind, name, spaces, the operator's reading, its junction, its map link and amenities; then OpenStreetMap's car parks with the ODbL offer", async () => {
    const card = cardOf(await servicesPage(), "parking");
    const c = BLOCKS_COPY.de;
    expect(all(card, "ul.motorway__list li[id]").map((e) => e.attrs["id"])).toEqual(["mw-pk0", "mw-pk1", "mw-pk2"]);
    const [autohof, rest, lot] = lisOf(card, "ul.motorway__list");
    expect(autohof).toContain("Autohof Probeort");
    expect(autohof).toContain(fill(c.place.parking.spaces, { n: 40 }));
    expect(autohof).toContain(fill(c.place.parking.free, { n: 12 }));
    expect(autohof).toContain(fill(c.mw.parking.at, { junction: "AS Probeort-5" }));
    expect(autohof).toContain(c.entries.map);
    expect(autohof).toContain(`${c.mw.amenity.words.shower} · ${c.mw.amenity.words.restaurant} · ${c.mw.amenity.no.wifi}`);
    expect(rest).toContain(c.place.parking.full);
    expect(lot).toContain(fill(c.mw.parking.at, { junction: "AK Probeort-22" }));
    expect(card).toContain(c.mw.parking.autohofNote);
    expect(first(card, "span.pk-free")).not.toBeNull();
    const osm = first(card, ".pcard__osm");
    expect(text(osm ?? { text: "" })).toContain(c.mw.parking.osm);
    expect(lisOf(card, ".pcard__osm")).toEqual([expect.stringContaining("P+R Probeort")]);
    expect(lisOf(card, ".pcard__osm")[0]).toContain(fill(c.mw.parking.at, { junction: "AS Probeort-8" }));
    expect(card).toMatch(/<p class="tile__licence">[^<]*<a href="\/impressum">/u);
    expect(first(card, "data.mwk__n")?.attrs["value"]).toBe("4");
  });

  it("parking: a listed site whose reading the API withholds behind the SID terms stands without a figure, and the card carries today's gate (#707): the road and that site's id, the hidden button, no point", async () => {
    const withheld = (): unknown => {
      const p = parkingA7() as { data: Record<string, unknown>[] };
      return { ...p, data: [...p.data, { ...p.data[2], id: "p:sid9", name: "Rastplatz Sidfeld", kind: "truck", sourceFamily: "toll_collect_sid", occupancy: null, termsRequired: true }] };
    };
    const card = cardOf(await servicesPage("de", { listMotorwayParking: () => ok(withheld()) }), "parking");
    const gate = first(card, ".sid-gate");
    expect(gate?.attrs["data-sid-road"]).toBe(ROAD);
    expect(gate?.attrs["data-sid-ids"]).toBe("p:sid9");
    expect(gate?.attrs["data-sid-at"]).toBeUndefined();
    const btn = first(card, "button.sid-gate__btn");
    expect(btn?.attrs["type"]).toBe("button");
    expect(btn?.attrs["hidden"]).toBeDefined();
    expect(lisOf(card, "ul.motorway__list").find((x) => x.includes("Rastplatz Sidfeld"))).not.toMatch(/\d+ frei|free/u);
    // the gate comes after the source lines, before OpenStreetMap's block (today's order)
    expect(card.indexOf('class="sid-gate"')).toBeLessThan(card.indexOf('class="pcard__osm"'));
    // no withheld site, no gate
    expect(cardOf(await servicesPage(), "parking")).not.toContain("sid-gate");
  });

  it("parking: a reading behind the terms is never named in an example, and an empty answer is a quiet chip", async () => {
    const html = await servicesPage("de", { listMotorwayParking: () => ok({ ...(parkingA7() as object), data: [] }), listMotorwayCarParks: () => ok({ ...(carParksA7() as object), data: { road: ROAD, carParks: [] } }) });
    expect(first(html, "#mw-quiet #mwk-parking")?.tag).toBe("details");
    expect(text(first(html, "#mwk-parking .motorway__none") ?? { text: "" })).toBe(BLOCKS_COPY.de.mw.parking.none);
  });

  it("charging: the read's time, each site the shared charging block with its junction and map link, the live tally", async () => {
    const card = cardOf(await servicesPage(), "charging");
    const c = BLOCKS_COPY.de;
    expect(card).toMatch(/<p class="motorway__note">Ladestationen gelesen /u);
    expect(all(card, "ul.motorway__list li[id]").map((e) => e.attrs["id"])).toEqual(["mw-ch0", "mw-ch1"]);
    const [fast, slow] = lisOf(card, "ul.motorway__list");
    expect(fast).toContain("Schnelllader Probeort");
    expect(fast).toContain(fill(c.mw.parking.at, { junction: "AS Probeort-3" }));
    expect(fast).toContain("300");
    expect(fast).toContain("3 von 4 frei");
    // a site without a name is named by its operator, as the place card does
    expect(slow).toContain("Laden GmbH");
    expect(slow).toContain(fill(c.mw.parking.at, { junction: "AS Probeort-19" }));
    expect(card).toContain(c.place.charging.unknownNote);
    expect(card).toContain("Synthetic data from family alpha");
  });

  it("speed enforcement: the § 23 notice first, the official rows with the junction's name and the count beyond them, then OpenStreetMap's rows with the ODbL offer; no card when nothing is published", async () => {
    const card = cardOf(await servicesPage(), "speed");
    const c = BLOCKS_COPY.de;
    // the notice's opening words (the court it cites is printed as a name, untranslated)
    const notice = c.place.speed.notice.split("OLG Karlsruhe")[0]!;
    expect(all(card, 'span[translate="no"]').map(text)).toContain("OLG Karlsruhe");
    expect(card.indexOf(notice)).toBeGreaterThan(card.indexOf("</header>"));
    expect(card.indexOf(notice)).toBeLessThan(card.indexOf("<ul"));
    const [official] = lisOf(card, "ul.motorway__list");
    expect(official).toContain("Probeort-Brücke");
    expect(official).toMatch(/· AK Probeort-12$/u);
    // review of #200: the rows past the source's batch are said in words (1 given, 2 more not listed), never "+2"
    const notes = all(card, "p.pcard__note").map((e) => text(e));
    expect(notes).toContain(fill(c.mw.panels.speedMore, { n: 2, m: 1 }));
    expect(notes).not.toContain("+2");
    expect(lisOf(card, ".pcard__osm")[0]).toMatch(/· AS Probeort-25$/u);
    expect(card).toMatch(/<div class="pcard__osm">[\s\S]*<p class="tile__licence">/u);
    const none = await servicesPage("de", { listMotorwaySpeedCameras: () => ok({ ...(speedA7() as object), data: { road: ROAD, official: [], officialTotal: 0, osm: [], osmTotal: 0 } }) });
    expect(none).not.toContain('id="mwk-speed"');
  });

  it("fuel: today's frame alone, which the person-gated fragment fills; no price, no station and no fuel source in the HTML", async () => {
    for (const lang of LIVE_LANGS) {
      const card = cardOf(await servicesPage(lang), "fuel");
      expect(card, lang).toMatch(/^<section class="pcard mwk motorway__fuel vf-noclarity" id="mwk-fuel" aria-labelledby="mwk-fuel-t" data-nosnippet>/u);
      expect(text(first(card, "span.fresh__w") ?? { text: "" }), lang).toBe(BLOCKS_COPY[lang].mw.panels.onAsk);
      const out = first(card, 'div.motorway__fuelout[aria-live="polite"]');
      expect(out, lang).not.toBeNull();
      expect(out?.children ?? [], lang).toEqual([]);
      expect(card, lang).not.toMatch(/€|Tankerk|<li/u);
    }
  });

  it("the cards in today's tier order, every empty one a chip of the quiet line with its 'none' and one checked time", async () => {
    const html = await servicesPage();
    expect(filterCardsOf(html).map((c) => c.kind)).toEqual(["closures", "weather", "roadweather", "planned", "crossings", "detours", "parking", "charging", "fuel", "cities", "speed", "borders", "jams", "roadworks"]);
    expect(all(html, "#mw-quiet details").map((e) => e.attrs["id"])).toEqual(["mwk-jams", "mwk-roadworks"]);
    expect(text(first(html, "#mw-quiet .mwk-quiet__lead") ?? { text: "" })).toBe(BLOCKS_COPY.de.mw.panels.quiet);
    expect(all(html, "#mw-quiet .mwk-quiet__checked")).toHaveLength(1);
    expect(html.indexOf('id="mw-cards"')).toBeLessThan(html.indexOf('id="mw-quiet"'));
  });

  it("the assistant examples in today's order: a free lorry space and a fast charger once nothing more urgent is reported", async () => {
    const quiet = conditions();
    Object.assign(quiet.data, { roadWide: null, motorway: null, roadStatus: null });
    const html = await servicesPage("de", { getMotorwayConditions: () => ok(quiet) });
    const c = BLOCKS_COPY.de.mw.ask;
    const qs = all(html, ".motorway__examples q").map((e) => text(e));
    // today's order: the lorry space, the charger, then the lorry ban's outlook before the route
    expect(qs).toEqual([fill(c.qTruck, { road: ROAD }), fill(c.qCharge, { road: ROAD }), fill(c.qBan, { road: ROAD })]);
    const answers = all(html, ".motorway__examples .motorway__answer").map((e) => text(e));
    expect(answers[0]).toMatch(/^Autohof Probeort \(bei AS Probeort-5\): 12 frei \(Stand /u);
    expect(answers[1]).toMatch(/^An 1 Standort mit mindestens 150 kW, zum Beispiel Schnelllader Probeort \(bei AS Probeort-3\), bis 300 kW/u);
  });
});

describe("the map's layers from released routes", () => {
  it("draws the parking sites, the chargers and the road-weather stations, each linked to its row, with their keys", async () => {
    const html = await servicesPage();
    const map = first(html, "figure.motorway__map");
    expect(map).not.toBeNull();
    const fig = /<figure class="motorway__map"[\s\S]*?<\/figure>/u.exec(html)?.[0] ?? "";
    for (const cls of ["mw-parking", "mw-charging", "mw-weather"]) expect(first(fig, `path.${cls}`), cls).not.toBeNull();
    for (const a of ["#mw-pk0", "#mw-pk1", "#mw-pk2", "#mw-ch0", "#mw-ch1", "#mw-rw0"]) expect(first(fig, `a.map-link[href="${a}"]`), a).not.toBeNull();
    for (const a of ["mw-pk0", "mw-ch0", "mw-rw0"]) expect(html, a).toContain(`id="${a}"`);
    const keys = all(fig, ".motorway__legend li").map((e) => text(e));
    const m = BLOCKS_COPY.de.mw.map;
    // prod 0.11.7 keys a site's amenity rings right after the parking places they stand at (#891)
    expect(keys.slice(-4)).toEqual([m.parking, m.amenities, m.charging, m.weather]);
    // a report's link stands above a site's at the same spot: the reports last
    expect(fig.lastIndexOf('href="#mw-c0"')).toBeGreaterThan(fig.lastIndexOf('href="#mw-rw'));
  });

  it("the scale bar, the north arrow, the other motorways and the Land names inside the frame", () => {
    const base = blockOf(conditions());
    const road = (r: string, pts: readonly (readonly [number, number])[]): unknown => ({ type: "Feature", geometry: { type: "MultiLineString", coordinates: [pts] }, properties: { road: r } });
    const lineRead = blockOf({ ...(lines() as object), data: { type: "FeatureCollection", features: [road(ROAD, [[9.3, 54.8], [9.9, 53.6], [9.95, 52.15], [10.69, 47.57]]), road("A1", [[10.7, 53.9], [8.6, 52.3], [6.9, 51.0]])] } });
    const js = [
      { id: "a", number: "1", name: "AS Nord", kind: "junction", state: "01", lat: 54.8, lon: 9.3 },
      { id: "b", number: "2", name: "AS Süd", kind: "junction", state: "09", lat: 47.57, lon: 10.69 },
    ];
    const fig = roadMapHtml("de", ROAD, { lines: lineRead, junctions: js, reports: [], cond: base }, NOW);
    expect(fig).toMatch(/<g class="mwc-roads" aria-hidden="true"><path d="M[^"]+"/u);
    expect(fig).toMatch(/<g class="mwc-scale" aria-hidden="true"><path d="M[^"]+"\/><text [^>]+>\d+ km<\/text><\/g>/u);
    expect(fig).toMatch(/<g class="mwc-north" aria-hidden="true"><path d="M[^"]+Z"\/><\/g>/u);
    const lands = /<g class="mwc-lands" translate="no">([\s\S]*?)<\/g>/u.exec(fig)?.[1] ?? "";
    const names = [...lands.matchAll(/>([^<]+)<\/text>/gu)].map((x) => x[1]);
    expect(names.length).toBeGreaterThanOrEqual(2);
    // 0.11.7's frame of a road from Flensburg to Füssen (`viewBoxOf`: its extent, 3:4 at the least) holds nearly all
    // Germany, and its overview names every Land whose label fits; Hamburg's would sit on the line and is left out
    expect(names).toEqual(["Schleswig-Holstein", "Niedersachsen", "Bremen", "Nordrhein-Westfalen", "Hessen", "Rheinland-Pfalz", "Baden-Württemberg", "Bayern", "Saarland", "Berlin", "Brandenburg", "Mecklenburg-Vorpommern", "Sachsen", "Sachsen-Anhalt", "Thüringen"]);
    expect(names.length).toBeLessThanOrEqual(OVERVIEW_LABELS_MAX);
    expect(scaleKm(1000)).toBe(200);
    expect(scaleKm(70)).toBe(10);
    expect(scaleKm(240)).toBe(20);
  });
});

describe("the road map's Großstädte (0.11.7's overview context, #984)", () => {
  const towns = (): BlockRead => blockOf(exampleOf("getMapTowns"));
  const lineRead = (): BlockRead => {
    const road = (r: string, pts: readonly (readonly [number, number])[]): unknown => ({ type: "Feature", geometry: { type: "MultiLineString", coordinates: [pts] }, properties: { road: r } });
    return blockOf({ ...(lines() as object), data: { type: "FeatureCollection", features: [road(ROAD, [[9.3, 54.8], [9.9, 53.6], [9.95, 52.15], [10.69, 47.57]])] } });
  };
  const js = [
    { id: "a", number: "1", name: "AS Nord", kind: "junction", state: "01", lat: 54.8, lon: 9.3 },
    { id: "b", number: "2", name: "AS Süd", kind: "junction", state: "09", lat: 47.57, lon: 10.69 },
  ];
  it("names the towns of getMapTowns in the frame, untranslated, and credits their GN250 line; none without the read", () => {
    const fig = roadMapHtml("de", ROAD, { lines: lineRead(), towns: towns(), junctions: js, reports: [], cond: blockOf(conditions()) }, NOW);
    const g = /<g class="mwc-towns" translate="no">([\s\S]*?)<\/g>/u.exec(fig)?.[1] ?? "";
    const names = [...g.matchAll(/>([^<]+)<\/text>/gu)].map((x) => x[1]);
    expect(names.length).toBeGreaterThan(0);
    expect(names.every((n) => ["Berlin", "Hamburg", "München"].includes(n ?? ""))).toBe(true);
    const credit = (towns().meta.attribution[0]?.publisher ?? "").trim();
    expect(credit).not.toBe("");
    expect(fig).toContain(credit);
    const bare = roadMapHtml("de", ROAD, { lines: lineRead(), junctions: js, reports: [], cond: blockOf(conditions()) }, NOW);
    expect(all(bare, ".mwc-towns")).toEqual([]);
    expect(bare).not.toContain(credit);
  });
});

describe("the jams' delay labels on the road's map (prod 0.11.7's digest map, #716 F3)", () => {
  const jam = (id: string, lat: number, lon: number, delayMin: number | null): PlacedReport => ({
    card: "jams",
    anchor: `mw-${id}`,
    s: { id, kind: "jam", direction: "south", directionText: null, location: { lat, lon }, validity: { from: "2026-12-01T18:00:00Z", until: null }, lanes: null, delayMin, headline: `Stau ${id}`, description: null, textLanguage: "de", blocked: false, closureScope: null, position: null, sourceFamily: "autobahn" },
  });
  const lineRead = (): BlockRead => blockOf({ ...(lines() as object) });

  it("draws each jam's delay as `+N min` in a <g class=\"mw-delay\"> over the marks, in the page's language; none without a delay", () => {
    const de = roadMapHtml("de", ROAD, { lines: lineRead(), junctions: null, reports: [jam("j1", 54.2, 9.6, 67), jam("j2", 50.5, 9.8, null)], cond: blockOf(conditions()) }, NOW);
    const g = /<g class="mw-delay">([\s\S]*?)<\/g>/u.exec(de)?.[1] ?? "";
    expect([...g.matchAll(/>([^<]+)<\/text>/gu)].map((x) => x[1])).toEqual([fill(BLOCKS_COPY.de.mw.messages.delay, { m: 67 })]);
    // the labels stand over the marks: after the jam's path in the drawing order
    expect(de.indexOf('class="mw-delay"')).toBeGreaterThan(de.indexOf('class="mw-jam"'));
    const ru = roadMapHtml("ru", ROAD, { lines: lineRead(), junctions: null, reports: [jam("j1", 54.2, 9.6, 8)], cond: blockOf(conditions()) }, NOW);
    expect(ru).toContain(`>${fill(BLOCKS_COPY.ru.mw.messages.delay, { m: 8 })}</text>`);
    const none = roadMapHtml("de", ROAD, { lines: lineRead(), junctions: null, reports: [jam("j2", 50.5, 9.8, null), jam("j3", 50.6, 9.8, 0)], cond: blockOf(conditions()) }, NOW);
    expect(all(none, ".mw-jam")).not.toEqual([]);
    expect(none).not.toContain("mw-delay");
  });

  it("takes the largest delay first and leaves out a label whose box would overlap one taken; a tie never depends on the input's order", () => {
    const t = (m: number): string => `+${String(m)} min`;
    const near = [
      { x: 0, y: 0, delayMin: 8 },
      { x: 0.5, y: 0.2, delayMin: 67 },
      { x: 0, y: 40, delayMin: 12 },
    ];
    expect(placeDelayLabels(near, t, 1).map((l) => l.text)).toEqual(["+67 min", "+12 min"]);
    const tie = [
      { x: 0, y: 40, delayMin: 5 },
      { x: 0, y: 0, delayMin: 5 },
    ];
    expect(placeDelayLabels(tie, t, 1).map((l) => l.y)).toEqual(placeDelayLabels([...tie].reverse(), t, 1).map((l) => l.y));
    expect(placeDelayLabels(tie, t, 1)[0]!.y).toBeCloseTo(0.6);
  });
});

describe("li and links against today's A7 test page, section by section", () => {
  /** Today's A7 test page's counts (li, a) in the sections this page now writes from released routes. */
  const TODAY: Readonly<Record<string, readonly [number, number]>> = { "mwk-closures": [1, 2], "mwk-planned": [1, 2], route: [30, 60], ask: [3, 5] };
  const sectionOf = (html: string, from: string, to: string): string => html.slice(html.indexOf(from), html.indexOf(to, html.indexOf(from) + 1));
  it("the route, the planned closure and the examples carry today's rows; the closure's row and the examples' links differ only where noted", async () => {
    const { cache } = cacheOf({ respond: { getMotorwayConditions: () => ok(todays()), listMotorwayParking: () => ok({ ...(parkingA7() as object), data: [] }), listMotorwayCarParks: () => ok({ ...(carParksA7() as object), data: { road: ROAD, carParks: [] } }) } });
    const html = htmlOf(await fetchMotorwayPageFromApi("de", ROAD, cache, {}, () => NOW));
    const count = (s: string): readonly [number, number] => [(s.match(/<li\b/gu) ?? []).length, (s.match(/<a\b/gu) ?? []).length];
    expect(count(sectionOf(html, 'id="mw-route"', 'id="mw-rules"'))).toEqual(TODAY["route"]);
    expect(count(cardOf(html, "planned"))[0]).toBe(TODAY["mwk-planned"]![0]);
    expect(count(cardOf(html, "closures"))[0]).toBe(TODAY["mwk-closures"]![0]);
    expect(count(sectionOf(html, 'id="motorway-ask-t"', "</aside>"))[0]).toBe(TODAY["ask"]![0]);
  });
});

describe("today's head, intro, closure row, sources and search on the API road page", () => {
  const mirrorPage = async (lang: Lang = "de", find?: string): Promise<string> => {
    const { cache } = cacheOf({ respond: { getMotorwayConditions: () => ok(todays()), listMotorwayParking: () => ok({ ...(parkingA7() as object), data: [] }), listMotorwayCarParks: () => ok({ ...(carParksA7() as object), data: { road: ROAD, carParks: [] } }) } });
    return htmlOf(await fetchMotorwayPageFromApi(lang, ROAD, cache, find === undefined ? {} : { find }, () => NOW));
  };
  const firstOf = (html: string): string => /<div class="pagefirst" id="page-first">([\s\S]*?)<\/div><!--\/page-first-->/u.exec(html)?.[1] ?? "";
  const plain = (html: string): string => html.replace(/<[^>]+>/gu, "");
  const boxOf = (html: string): string => /<section class="mws" id="mw-search"[\s\S]*?<\/section>/u.exec(html)?.[0] ?? "";

  it("page-first: the lamp and the counted line with its Stand, the first items linked to their card, the sources linked to #mw-sources, the jump chips; no second h1", async () => {
    const pf = firstOf(await mirrorPage());
    expect(pf).toMatch(/^<p class="statusline statusline--red" id="road-status"><span class="statusline__lamp" role="img" aria-label="Rot"><\/span><span class="statusline__text">1 Sperrung <span class="statusline__stand">· Stand \d\d:\d\d<\/span><\/span><\/p>/u);
    expect(all(pf, ".topitems li").map((e) => text(e))).toEqual([`${PAGE_HEAD_COPY.de.what.closure} Probeort-3 – Probeort-4`]);
    expect(first(pf, ".topitems a")?.attrs["href"]).toBe("#mwk-closures");
    expect(all(pf, ".pagefirst__sources a").map((e) => [text(e), e.attrs["href"]])).toEqual([["Autobahn GmbH des Bundes", "#mw-sources"], ["Bundesanstalt für Straßenwesen", "#mw-sources"]]);
    expect(all(pf, ".jumps a").map((e) => [e.attrs["href"], text(e)])).toEqual([["#mwk-closures", "Sperrungen 1"], ["#mw-map-h", "Karte"], ["#mw-route", "Strecke 30"]]);
    expect(pf.indexOf("statusline")).toBeLessThan(pf.indexOf("topitems"));
    expect(pf.indexOf("topitems")).toBeLessThan(pf.indexOf("pagefirst__sources"));
    expect(pf.indexOf("pagefirst__sources")).toBeLessThan(pf.indexOf("jumps"));
    expect(first(pf, "h1")).toBeNull();
  });

  it("intro: today's links: the map's thumbnail, the two ends, the length, the three Länder, the junctions and the interchanges, then the affected exit", async () => {
    const html = await mirrorPage();
    const head = motorwayHeadOf(ROAD, html, "de");
    const intro = head.intro ?? "";
    expect(all(intro, "a").map((e) => e.attrs["href"])).toEqual(["#mw-map-h", "#mw-j-lcl-40000", "#mw-j-lcl-40029", "#mw-route", "#mw-land-01", "#mw-land-02", "#mw-land-03", "#mw-junctions", "#mwk-crossings"]);
    expect(plain(intro)).toBe("Die A7 führt von AS Probeort-0 bis AS Probeort-29, schematisch etwa 322 km lang, durch Schleswig-Holstein, Hamburg und Niedersachsen, mit 30 Anschlussstellen, Kreuzen und Dreiecken (davon 6 Kreuze und Dreiecke).");
    expect(first(intro, 'a.motorway__thumb[href="#mw-map-h"] svg use[href="#mw-map-g"]')).not.toBeNull();
    expect(head.note).toBe('Betroffen: <a href="/de/autobahn/a7/exit-4-probeort-3" translate="no">AS Probeort-3</a>.');
    // every target stands on the page
    for (const id of ["mw-map-h", "mw-map-g", "mw-j-lcl-40000", "mw-j-lcl-40029", "mw-route", "mw-land-01", "mw-land-02", "mw-land-03", "mw-junctions", "mwk-crossings"]) expect(html, id).toContain(`id="${id}"`);
    expect(text(first(html, "#mw-land-02") ?? { text: "" })).toBe("ab hier Hamburg");
  });

  it("closure row: the junctions it names linked to their exit pages, beside the map link", async () => {
    const row = first(await mirrorPage(), "#mw-c0");
    expect(row).not.toBeNull();
    expect(all(row!, "a").map((e) => e.attrs["href"])).toEqual(["/de/autobahn/a7/exit-4-probeort-3", "/de/autobahn/a7/exit-5-probeort-4", expect.stringMatching(/^https:\/\/www\.openstreetmap\.org\//u)]);
  });

  it("the sources: only the publishers whose rows the page shows, the live state's, the route's register and the Länder's first", async () => {
    const html = await mirrorPage();
    const foot = /<footer class="motorway__foot" id="mw-sources">([\s\S]*?)<\/footer>/u.exec(html)?.[1] ?? "";
    expect(plain(foot)).toMatch(/^Daten: Autobahn GmbH des Bundes, Bundesanstalt für Straßenwesen, © BKG, /u);
    expect(foot).toContain("Verwaltungseinheiten: © BKG");
    // the answers list these, but the page shows no row of theirs
    for (const absent of ["Bosch Service Solutions", "Lkw-Parken BAB"]) expect(foot, absent).not.toContain(absent);
    expect(foot.match(/class="credit"|<p class="credit/gu)?.length ?? 0).toBeLessThan(12);
  });

  it("search: today's box on every road page, after the Ampel and before 'reported now', its hint naming the road's first exit", async () => {
    const html = await mirrorPage();
    const box = boxOf(html);
    expect(box).toMatch(/^<section class="mws" id="mw-search" aria-label="Auf der A7 suchen"><form class="mws__form" method="get" action="\/de\/autobahn\/a7#mw-search" role="search">/u);
    expect(box).toContain('name="find" type="search" maxlength="60"');
    expect(text(first(box, "#mws-hint") ?? { text: "" })).toBe("Anschlussstelle, Nummer, Ort oder Stichwort, zum Beispiel Probeort-0, AS 33, Rastanlage oder Sperrung.");
    expect(html.indexOf('id="mw-search"')).toBeGreaterThan(html.indexOf('id="motorway-ampel"'));
    expect(html.indexOf('id="mw-search"')).toBeLessThan(html.indexOf('id="motorway-now-t"'));
  });

  it("search: ?find= answers the junction first, each result linked to its row and its exit page; nothing found offers the nearest names; a search renders from the API as a variant", async () => {
    const box = boxOf(await mirrorPage("de", "Probeort-1"));
    expect(text(first(box, ".mws__n") ?? { text: "" })).toMatch(/^\d+ Treffer für „Probeort-1“/u);
    expect(text(first(box, ".mws__g") ?? { text: "" })).toBe("Anschlussstellen, Kreuze und Dreiecke");
    const hit = first(box, ".mws__hit");
    expect(all(hit!, "a").slice(0, 2).map((e) => e.attrs["href"])).toEqual(["#mw-j-lcl-40001", "/de/autobahn/a7/exit-2-probeort-1"]);
    const none = boxOf(await mirrorPage("de", "Probeortx-7"));
    expect(first(none, "section.mws")).not.toBeNull();
    expect(first(none, ".mws__hit")).toBeNull();
    expect(plain(none)).toContain("Probeort-7");
    const { cache } = cacheOf({ respond: { getMotorwayConditions: () => ok(todays()) } });
    const a = await resolveMotorwayPage("de", ROAD.toLowerCase(), undefined, new URLSearchParams("find=Probeort-1"), { cache, catalogue: cache });
    expect(a.kind === "page" && a.variant).toBe(true);
    expect(a.kind === "page" ? a.html : "").toContain("Treffer für „Probeort-1“");
  });

  it("search matcher: German folding, the number, the name, a prefix, a wrong kind and a word", () => {
    expect(foldSearch("Köln Straße")).toBe("koeln strasse");
    const j = { id: "x", number: "33", name: "AS Kassel-Nord", kind: "AS", state: null, lat: 51, lon: 9 };
    const doc = { text: j.name, no: j.number, junction: j };
    expect(scoreOf(queryOf("33"), doc)).toBeGreaterThan(scoreOf(queryOf("Kass"), doc));
    expect(scoreOf(queryOf("Kassel-Nord"), doc)).toBeGreaterThan(0);
    expect(scoreOf(queryOf("Zwickau"), doc)).toBe(0);
    expect(suggestions("Kasel-Nord", ["AS Kassel-Nord", "AS Fulda"])).toEqual(["AS Kassel-Nord"]);
  });
});

describe("a road without its Autobahn GmbH reading: the Stand and the claims of today's page (`liveOf`)", () => {
  type Stamp = { family: string; lastCheckedAt: string | null; unchangedSince: string | null; possiblyStale: boolean };
  const withStamps = (f: (stamps: Stamp[]) => Stamp[]): Envelope => {
    const c = conditions();
    const d = c.data as Record<string, unknown>;
    // a green answer: only the page's own judgement of the Autobahn GmbH sight can keep the lamp from green
    Object.assign(d, { lamp: "green", lampReasons: [], roadWide: null, motorway: null, sourceStamps: f(d["sourceStamps"] as Stamp[]) });
    return c;
  };
  const render = async (env: Envelope): Promise<{ readonly html: string; readonly state: string | false }> => {
    const { cache } = cacheOf({ respond: { getMotorwayConditions: () => ok(env) } });
    const r = await fetchMotorwayPageFromApi("de", ROAD, cache, {}, () => NOW);
    return { html: htmlOf(r), state: r.kind === "page" && r.state };
  };
  const clock = (t: Date): string => new Intl.DateTimeFormat("de-DE", { timeZone: "Europe/Berlin", hour: "2-digit", minute: "2-digit" }).format(t);
  const faq = BLOCKS_COPY.de.mw.faq;
  // the words of each "no" between the road and the Stand ("ist derzeit keine Sperrung gemeldet (")
  const noAnswers = [faq.closedNo, faq.worksNo, faq.jamNo].map((x) => x.split("{road}")[1]?.split("{stand}")[0] ?? "?");

  it("Autobahn GmbH read: quiet, its Stand the last Autobahn GmbH read (never the answer's own time) in the quiet line, the first block and the FAQ", async () => {
    const read = new Date(NOW.getTime() - 37 * 60_000);
    const { html, state } = await render(withStamps((s) => s.map((x) => (x.family === "autobahn" ? { ...x, lastCheckedAt: read.toISOString(), possiblyStale: false } : x))));
    expect(state).toBe("empty");
    const t = clock(read);
    expect(clock(NOW)).not.toBe(t);
    // prod 0.11.7 writes the quiet line as `p.motorway__quiet` under the cards (the digest's `layoutCards`)
    expect(text(first(html, "#motorway .motorway__quiet") ?? { text: "" })).toBe(fill(BLOCKS_COPY.de.mw.page.quiet, { t }));
    expect(text(first(html, "#road-status .statusline__stand") ?? { text: "" })).toBe(`· ${fill(BLOCKS_COPY.de.mw.page.stand, { t })}`);
    expect(text(first(html, "#road-status .statusline__text") ?? { text: "" })).toContain(PAGE_HEAD_COPY.de.nothing);
    const dds = all(html, ".motorway-faq dd").map((e) => text(e));
    expect(dds).toHaveLength(3);
    for (const dd of dds) expect(dd).toContain(fill(BLOCKS_COPY.de.mw.page.stand, { t }));
    for (const no of noAnswers) expect(html, no).toContain(no);
    expect(html).not.toContain(`Stand ${clock(NOW)}`);
  });

  /** Today's page keeps its Ampel whatever the live state: present, never green, its sight line said, and today's outline but the FAQ (motorway-faq-html.ts: none unless live or quiet). */
  const keepsAmpel = (html: string, sight: string): void => {
    const ampel = first(html, "#motorway-ampel");
    expect(ampel).not.toBeNull();
    expect(ampel?.attrs["class"]).not.toMatch(/ampel--green/u);
    expect(all(html, "#ampel-why li").map((e) => text(e))).toContain(sight);
    expect(text(first(html, "#ampel-line") ?? { text: "" })).toContain(sight);
    expect(outlineOf(html).map((h) => h.id)).toEqual((RECORDED.outline["de"] ?? []).map((h) => h.id).filter((id) => id !== "mw-faq-h"));
  };

  it("never read (no Autobahn GmbH stamp): the situation is unknown, the Ampel says so, no quiet line, no FAQ, no Stand — never a 'no' that was not read", async () => {
    const { html, state } = await render(withStamps((s) => s.filter((x) => x.family !== "autobahn")));
    expect(state).toBe("error");
    expect(html).not.toContain('id="mw-faq-h"');
    expect(html).toContain(BLOCKS_COPY.de.mw.page.liveError);
    keepsAmpel(html, BLOCKS_COPY.de.mw.ampel.sight.autobahnMissing);
    expect(html).not.toContain(BLOCKS_COPY.de.mw.page.quiet.split("{t}")[0] ?? "?");
    expect(text(first(html, "#road-status") ?? { text: "" })).toBe(PAGE_HEAD_COPY.de.error);
    expect(first(html, ".statusline__stand")).toBeNull();
    for (const no of noAnswers) expect(html, no).not.toContain(no);
  });

  it("an Autobahn GmbH read possibly out of date: today's stale page with its Ampel, no current claim, no 'no' answer", async () => {
    const { html, state } = await render(withStamps((s) => s.map((x) => (x.family === "autobahn" ? { ...x, possiblyStale: true } : x))));
    expect(state).toBe("stale");
    expect(html).not.toContain('id="mw-faq-h"');
    expect(html).not.toContain(BLOCKS_COPY.de.mw.page.quiet.split("{t}")[0] ?? "?");
    keepsAmpel(html, fill(BLOCKS_COPY.de.mw.ampel.sight.autobahnStale, { t: clock(new Date(String((conditions().data["sourceStamps"] as Stamp[]).find((x) => x.family === "autobahn")?.lastCheckedAt))) }));
    expect(text(first(html, "#road-status .statusline__text") ?? { text: "" })).toContain(PAGE_HEAD_COPY.de.stale);
    for (const no of noAnswers) expect(html, no).not.toContain(no);
  });
});

describe("the road page's search address is never indexed", () => {
  it("a bare, empty or junk ?find= is a variant (noindex) rendered from the API", async () => {
    for (const q of ["find=", "find=%20%20", "find=%3C%3E%22", "find=Probeort-1&find="]) {
      const { cache } = cacheOf({ respond: { getMotorwayConditions: () => ok(todays()) } });
      const a = await resolveMotorwayPage("de", ROAD.toLowerCase(), undefined, new URLSearchParams(q), { cache, catalogue: cache });
      expect(a.kind, q).toBe("page");
      expect(a.kind === "page" && a.variant, q).toBe(true);
    }
    const { cache } = cacheOf({ respond: { getMotorwayConditions: () => ok(todays()) } });
    const bare = await resolveMotorwayPage("de", ROAD.toLowerCase(), undefined, new URLSearchParams(), { cache, catalogue: cache });
    expect(bare.kind === "page" && bare.variant).toBe(false);
  });
});

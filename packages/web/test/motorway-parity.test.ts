/**
 * The motorway page from viafrei-api renders what today's page renders: its sections in its order, in every live
 * language (`fixtures/todays-motorway-outline.json`, the h2 outline recorded from today's page's own renderer over its
 * A7 test page, never typed by hand); a road whose conditions carry no Autobahn GmbH reading (`roadWide` and `motorway`
 * null) is the quiet page today's page writes, never unavailable; and the towns below the road, still a proposed
 * operation, are not asked until the released contract offers them.
 * FIXTURES: the RECORDED production answer of GET /v1/motorways/A3/conditions (rendered as the A7: the page reads the
 * road from its address), SYNTHETIC junctions and a SYNTHETIC line of the road for the map.
 */
import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it } from "vitest";
import { createApiCache } from "../src/api/cache.js";
import { RELEASED_GET_OPERATIONS } from "../src/api/client.js";
import { BLOCKS_COPY, fill } from "../src/blocks/copy.js";
import { fetchMotorwayPageFromApi, placesReleased } from "../src/blocks/motorway-page.js";
import { resolveMotorwayPage } from "../src/lib/motorway-page.js";
import { LIVE_LANGS, type Lang } from "../src/site/pages.js";
import { API_BASE, createApiMock, snapshotOf, type ApiMock, type MockReply } from "./api-mock.js";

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
/** SYNTHETIC junctions of the road, north to south. */
const EXITS = [
  { id: "lcl:1", number: "1", name: "AS Ellund", kind: "junction", state: "01", lat: 54.8, lon: 9.3 },
  { id: "lcl:30", number: "30", name: "AK Hamburg-Nordwest", kind: "interchange", state: "02", lat: 53.6, lon: 9.9 },
  { id: "lcl:60", number: "60", name: "AS Hildesheim", kind: "junction", state: "03", lat: 52.15, lon: 9.95 },
  { id: "lcl:139", number: "139", name: "AS Füssen", kind: "junction", state: "09", lat: 47.57, lon: 10.69 },
];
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

  for (const places of [false, true] as const) {
    it(`the h2 outline equals today's page's, ids and words, in every live language (towns ${places ? "offered" : "answered 404"})`, async () => {
      for (const lang of LIVE_LANGS) {
        const { cache } = cacheOf(places ? { offered: ["listMotorwayPlaces"] } : {});
        const html = htmlOf(await fetchMotorwayPageFromApi(lang, ROAD, cache, { places }, () => NOW));
        expect(outlineOf(html), lang).toEqual(RECORDED.outline[lang]);
        expect(html.includes('id="mwk-cities"'), lang).toBe(places);
      }
    });
  }

  it("the sections' contents: the map marks and links its rows, the lists stand in the grid, the rules, the questions and the examples", async () => {
    const { cache } = cacheOf();
    const html = htmlOf(await fetchMotorwayPageFromApi("de", ROAD, cache, {}, () => NOW));
    expect(html).toMatch(/^<section class="motorway" id="motorway" [^>]* aria-labelledby="motorway-now-t">/u);
    expect(html).toContain('<path class="mw-line"');
    expect(html).toMatch(/<a class="map-link" href="#mw-c0">/u);
    expect(html).toContain('id="mw-c0"');
    expect(html).toMatch(/<div class="place__cards mwk-grid" id="mw-cards"><section class="pcard mwk" id="mwk-closures"/u);
    expect(html).toContain("Rettungsgasse");
    expect(html).toContain('<span translate="no">§ 11 Abs. 2 StVO</span>');
    expect(html).toContain("Geprüft am 19. September 2026");
    expect(html).toContain(`<dt>${fill(BLOCKS_COPY.de.mw.faq.closedQ, { road: ROAD })}</dt><dd>Ja`);
    expect((html.match(/<q class="pcard__q">/gu) ?? []).length).toBe(3);
    expect(html).toContain('class="endpoint-chip"');
    // the map, the lists and the route in today's order, the questions and the assistant block after the sources
    const at = (s: string): number => html.indexOf(s);
    expect([at('id="motorway-ampel"'), at('id="motorway-now-t"'), at('id="mw-map-h"'), at('id="mw-lists"'), at('id="mw-route"'), at('id="mw-rules"'), at('id="mw-faq-h"'), at('id="motorway-ask-t"')].every((x, i, xs) => x > (xs[i - 1] ?? -1))).toBe(true);
  });

  it("an exit page has today's sections but the road's questions, as today's exit page", async () => {
    const { cache } = cacheOf();
    const html = htmlOf(await fetchMotorwayPageFromApi("de", ROAD, cache, { segment: "exit-60-hildesheim", indexed: true }, () => NOW));
    expect(outlineOf(html).map((h) => h.id)).toEqual(["ampel-h", "motorway-now-t", "mw-map-h", "mw-lists", "mw-route", "mw-rules-t", "motorway-ask-t"]);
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
      expect(html, lang).not.toMatch(/id="mwk-(?:closures|jams|roadworks|warnings)"/u);
      expect(html, lang).not.toContain('id="ampel-why"');
      expect(html, lang).toContain(BLOCKS_COPY[lang].mw.page.quiet.split("{t}")[0] ?? "?");
      expect(html, lang).not.toContain('<a class="map-link"');
      expect(outlineOf(html).map((h) => h.id), lang).toEqual(["ampel-h", "motorway-now-t", "mw-map-h", "mw-lists", "mw-route", "mw-rules-t", "mw-faq-h", "motorway-ask-t"]);
      const no = (k: "closedNo" | "worksNo" | "jamNo"): string => BLOCKS_COPY[lang].mw.faq[k].split("{road}")[0] ?? "?";
      for (const k of ["closedNo", "worksNo", "jamNo"] as const) expect(html, `${lang} ${k}`).toContain(no(k));
    }
  });

  it("a verified crawler gets the page, never the 503: the address resolves to a page, and only an unavailable answer is the 503", async () => {
    const { cache } = cacheOf({ respond: { getMotorwayConditions: () => ok(unread()) } });
    const a = await resolveMotorwayPage("de", ROAD.toLowerCase(), undefined, { baseUrl: "http://digest.invalid", timeoutMs: 50 }, new URLSearchParams(), { cache, catalogue: cache, motorway: true, exit: false });
    expect(a.kind).toBe("page");
    const route = readFileSync(new URL("../src/pages/[lang]/autobahn/[road]/[...rest].astro", import.meta.url), "utf8");
    expect(route.match(/unavailableAnswer\(/gu)).toHaveLength(1);
    expect(route).toContain('if (a.kind === "unavailable") return unavailableAnswer(lang, Astro.request);');
  });
});

describe("the towns below the road, a proposed operation", () => {
  it("the released contract does not offer them today, so the page does not ask them (no 404 round trip on every render)", async () => {
    expect(Object.hasOwn(RELEASED_GET_OPERATIONS, "/v1/motorways/{road}/places")).toBe(false);
    expect(placesReleased()).toBe(false);
    for (const lang of ["de", "en"] as Lang[]) {
      const { m, cache } = cacheOf();
      const html = htmlOf(await fetchMotorwayPageFromApi(lang, ROAD, cache, {}, () => NOW));
      expect(m.calls.some((c) => c.url.pathname.endsWith("/places")), lang).toBe(false);
      expect(html, lang).not.toContain('id="mwk-cities"');
    }
  });

  it("once offered, they are asked and listed in their card", async () => {
    const { m, cache } = cacheOf({ offered: ["listMotorwayPlaces"] });
    const html = htmlOf(await fetchMotorwayPageFromApi("de", ROAD, cache, { places: true }, () => NOW));
    expect(m.calls.some((c) => c.url.pathname === `/v1/motorways/${ROAD}/places`)).toBe(true);
    expect(html).toContain('id="mwk-cities"');
  });
});

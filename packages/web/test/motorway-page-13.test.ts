/**
 * The motorway page and the exit page from viafrei-api (viafrei-web#13): written from the RECORDED production answer of
 * GET /v1/motorways/A3/conditions, the proposed operations' SYNTHETIC examples (`api-proposed.json`) and SYNTHETIC
 * junctions; every outcome, the fragment contract the layout reads (`motorwayHeadOf`, `liftAmpel`, `filterCardsOf`),
 * no fuel datum anywhere, the 22 languages' words, and one generated golden.
 */
import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it, vi } from "vitest";
import { PAGE_HEAD_COPY } from "@viafrei/design";
import { all, first, text } from "@viafrei/design/testing";
import { createApiCache, createApiLimiter, type ApiCache, type CachedReadOptions } from "../src/api/cache.js";
import { BLOCKS_COPY, fill } from "../src/blocks/copy.js";
import { citiesCard } from "../src/features/motorway/cities.js";
import { crossingsCard } from "../src/features/motorway/crossings.js";
import { motorwayPageHead } from "../src/features/motorway/head.js";
import type { MotorwayReads } from "../src/features/motorway/page-parts.js";
import { renderMotorwayPage } from "../src/features/motorway/page.js";
import { fetchMotorwayPageFromApi, fetchMotorwayPageStreamed } from "../src/features/motorway/read.js";
import { exitNavHtml, junctionSlug, routeHtml } from "../src/features/motorway/route.js";
import { timelineHtml } from "../src/features/motorway/timeline.js";
import { roadWeatherCard, weatherCard } from "../src/features/motorway/weather.js";
import { notesByFamilyOf } from "../e2e/api-world.js";
import type { ApiFetch } from "../src/api/client.js";
import type { BlockRead } from "../src/blocks/common.js";
import { liftAmpel } from "../src/lib/motorway-ampel.js";
import { filterCardsOf } from "../src/lib/motorway-filter.js";
import { motorwayHeadOf } from "../src/lib/motorway-head.js";
import { resolveMotorwayPage, resolveMotorwayPageStreamed, wholeListOf } from "../src/lib/motorway-page.js";
import { CUT_CARD_CLASS } from "../src/blocks/motorway-card-pager.js";
import { LCL_CREDIT } from "../src/site/lcl-credit.js";
import { MOTORWAY_PAGER_PAGES_MAX, MOTORWAY_WHOLE_LIST_BUDGET_MS } from "../src/blocks/motorway-pager.js";
import { clearHeldExits } from "../src/lib/exit-list.js";
import { LIVE_LANGS as LANGS, type Lang } from "../src/site/pages.js";
import { RELEASE_A, API_BASE, createApiMock, exampleOf, problem, RELEASED, snapshotOf, type ApiMock, type MockReply, NOTHING_BESIDE } from "./api-mock.js";

type Envelope = { data: Record<string, unknown> & { situations: Record<string, unknown>[] }; meta: { generatedAt: string; asOf?: string } & Record<string, unknown> };
const conditions = (): Envelope => {
  const s = snapshotOf<Envelope>("getMotorwayConditions");
  if (s === undefined) throw new Error("no recorded getMotorwayConditions");
  return structuredClone(s);
};
const NOW = new Date(conditions().meta.generatedAt);
/** No read of the page is proposed since 2.7.1 (the towns below the road are released). */
const PROPOSED: string[] = [];

/** SYNTHETIC junctions of the A3, in route order (the released `MotorwayRow.exits`). */
const EXITS = [
  { id: "lcl:118", number: "118", name: "AS Pocking", kind: "junction", state: "09", lat: 48.40123, lon: 13.30456 },
  { id: "lcl:115", number: "115", name: "AS Passau-Nord", kind: "junction", state: "09", lat: 48.6, lon: 13.4 },
  { id: "lcl:110", number: "110", name: "AK Deggendorf", kind: "interchange", state: "09", lat: 48.79, lon: 12.98 },
  { id: "lcl:47", number: "47", name: "Wiesbadener Kreuz", kind: "interchange", state: "06", lat: 50.03, lon: 8.32 },
  { id: "lcl:1", number: "1", name: "AS Elten", kind: "junction", state: "05", lat: 51.86, lon: 6.16 },
];
const motorways = (): unknown => {
  const s = snapshotOf<{ data: Record<string, unknown>[]; meta: unknown }>("listMotorways");
  if (s === undefined) throw new Error("no recorded listMotorways");
  return { ...s, data: [{ ...s.data[0], road: "A3", name: "A3", exits: EXITS }] };
};

/** A response schema of the released document, as far as the nulling below reads it. */
type Schema = { readonly $ref?: string; readonly type?: string | readonly string[]; readonly properties?: Readonly<Record<string, Schema>>; readonly items?: Schema; readonly anyOf?: readonly Schema[]; readonly oneOf?: readonly Schema[] };
const SCHEMAS = (RELEASED.components?.schemas ?? {}) as Readonly<Record<string, Schema>>;
const deref = (s: Schema | undefined): Schema | undefined => {
  let x = s;
  for (let i = 0; i < 32 && x?.$ref !== undefined; i++) x = SCHEMAS[x.$ref.split("/").pop() ?? ""];
  return x;
};
const isNullType = (s: Schema | undefined): boolean => s?.type === "null";
/** Whether the contract lets the property be null. */
const nullableOf = (s: Schema | undefined): boolean => (Array.isArray(s?.type) ? (s?.type as readonly string[]).includes("null") : [...(s?.anyOf ?? []), ...(s?.oneOf ?? [])].some((x) => isNullType(deref(x))));
/** The schema a non-null value has: the property's own, or its non-null branch. */
const valueSchema = (s: Schema | undefined): Schema | undefined => deref([...(s?.anyOf ?? []), ...(s?.oneOf ?? [])].find((x) => !isNullType(deref(x))) ?? s);
/** The 200 answer's schema of a released operation, or undefined when the released document has no such operation. */
function releasedSchema(operationId: string): Schema | undefined {
  const paths = RELEASED.paths as unknown as Readonly<Record<string, Readonly<Record<string, { readonly operationId?: string; readonly responses?: Readonly<Record<string, { readonly content?: Readonly<Record<string, { readonly schema?: Schema }>> }>> }>>>>;
  for (const item of Object.values(paths)) for (const op of Object.values(item)) if (op.operationId === operationId) return deref(op.responses?.["200"]?.content?.["application/json"]?.schema);
  return undefined;
}
type EnumSchema = Schema & { readonly enum?: readonly unknown[] };
/**
 * `v` with each list, at every depth, holding a row in every value the contract enumerates for its rows' fields: for
 * each enumerated field, a copy of the list's first row per value no row holds yet. A recorded answer without, say, a
 * planned closure then still carries one, so the nulling below reaches the card that lists it.
 */
function widened(schema: Schema | undefined, v: unknown): unknown {
  const s = valueSchema(schema);
  if (s === undefined || v === null || typeof v !== "object") return v;
  if (Array.isArray(v)) {
    const rows = v.map((x) => widened(s.items, x));
    const row = valueSchema(s.items);
    const head = rows[0];
    if (row?.properties === undefined || head === null || typeof head !== "object") return rows;
    const extra = Object.entries(row.properties).flatMap(([key, prop]) => {
      const values = (valueSchema(prop) as EnumSchema | undefined)?.enum ?? [];
      return values.filter((x) => !rows.some((r) => (r as Record<string, unknown>)[key] === x)).map((x) => ({ ...(head as Record<string, unknown>), [key]: x }));
    });
    return [...rows, ...extra];
  }
  if (s.properties === undefined) return v;
  const o: Record<string, unknown> = { ...(v as Record<string, unknown>) };
  for (const [key, prop] of Object.entries(s.properties)) if (key in o) o[key] = widened(prop, o[key]);
  return o;
}
/**
 * The lists `widened` is meant to widen (their rows have an enumerated field) that are empty in `v`, by path: an empty
 * list gains no row, so the cards it feeds would go unread.
 */
function unwidenable(schema: Schema | undefined, v: unknown): readonly string[] {
  const empty = new Set<string>();
  const filled = new Set<string>();
  const walk = (sc: Schema | undefined, x: unknown, path: string): void => {
    const s = valueSchema(sc);
    if (s === undefined || x === null || typeof x !== "object") return;
    if (Array.isArray(x)) {
      const enumerated = Object.values(valueSchema(s.items)?.properties ?? {}).some((p) => ((valueSchema(p) as EnumSchema | undefined)?.enum ?? []).length > 0);
      if (enumerated) (x.length === 0 ? empty : filled).add(path);
      for (const row of x) walk(s.items, row, `${path}[]`);
      return;
    }
    for (const [key, prop] of Object.entries(s.properties ?? {})) if (key in x) walk(prop, (x as Record<string, unknown>)[key], `${path}.${key}`);
  };
  walk(schema, v, "");
  // a list empty in one row and filled in another is reached
  return [...empty].filter((p) => !filled.has(p));
}
/**
 * `v` with every property the contract marks nullable at nullable depth `k` set to null (present in the answer or not),
 * the nullable ones above it kept so the ones below are reached: rendering k = 1, 2, … sets every nullable property, at
 * every depth, to null once. `hit`: whether any was.
 */
function nulledAt(schema: Schema | undefined, v: unknown, k: number, depth = 0): { readonly value: unknown; readonly hit: boolean } {
  const s = valueSchema(schema);
  if (s === undefined || v === null || v === undefined) return { value: v, hit: false };
  if (Array.isArray(v)) {
    const out = v.map((x) => nulledAt(s.items, x, k, depth));
    return { value: out.map((x) => x.value), hit: out.some((x) => x.hit) };
  }
  if (typeof v !== "object" || s.properties === undefined) return { value: v, hit: false };
  const o: Record<string, unknown> = { ...(v as Record<string, unknown>) };
  let hit = false;
  for (const [key, prop] of Object.entries(s.properties)) {
    const own = deref(prop);
    const d = nullableOf(own) ? depth + 1 : depth;
    if (d === k && d > depth) {
      o[key] = null;
      hit = true;
    } else if (key in o) {
      const r = nulledAt(own, o[key], k, d);
      o[key] = r.value;
      hit ||= r.hit;
    }
  }
  return { value: o, hit };
}

let mocks: ApiMock[] = [];
afterEach(() => {
  for (const m of mocks) m.assertClean();
  mocks = [];
});
const ok = (body: unknown): MockReply => ({ status: 200, body });
/** The recorded answers predate `meta.notesByFamily`, which the API gives on every data answer: each note beside its own source, as the contract asks. */
const split = (fetchImpl: ApiFetch): ApiFetch => async (url, init) => {
  const r = await fetchImpl(url, init);
  const body = (await r.json()) as { meta?: { attribution?: unknown; notes?: { condition?: readonly string[] }; notesByFamily?: unknown } };
  if (body.meta?.notes?.condition !== undefined && Array.isArray(body.meta.attribution) && body.meta.notesByFamily === undefined) body.meta.notesByFamily = notesByFamilyOf(body as Parameters<typeof notesByFamilyOf>[0]);
  return { status: r.status, headers: r.headers, json: () => Promise.resolve(body) };
};
const cacheOf = (o: Parameters<typeof createApiMock>[0] = {}) => {
  const m = createApiMock({ ...o, respond: { listMotorways: () => ok(motorways()), getMotorwayConditions: () => ok(conditions()), ...o.respond } });
  mocks.push(m);
  return { m, cache: createApiCache({ baseUrl: API_BASE, fetchImpl: split(m.fetch), env: {} }) };
};
/** An exit page as the exit list holds it (`verdict`); `exit-robots-13.test.ts` holds the one it does not. */
const page = async (lang: Lang, o: Parameters<typeof createApiMock>[0] = {}, segment?: string) => {
  const { m, cache } = cacheOf(o);
  const r = await fetchMotorwayPageFromApi(lang, "A3", cache, { ...(segment === undefined ? {} : { segment, verdict: { road: "A3", slug: segment } }) }, () => NOW);
  return { m, r };
};
const htmlOf = (r: Awaited<ReturnType<typeof fetchMotorwayPageFromApi>>): string => {
  if (r.kind !== "page") throw new Error(`no page: ${r.kind}`);
  return r.html;
};
const blockOf = (body: unknown, stale = false): BlockRead => {
  const e = body as { data: unknown; meta: BlockRead["meta"] };
  return { data: e.data, meta: { ...e.meta, notesByFamily: {} }, heldMs: 0, stale };
};
/** Every Tankerkönig marker a page could carry: the name, the domain, the credit, and the fuel price card's own class. */
const FUEL = /tankerk(?:ö|oe)nig|MTS-K|creativecommons\.tankerkoenig|fuel-price|e10|diesel/iu;

describe("a list of several pages", () => {
  /** SYNTHETIC: the second page's one report is of a source no row of the first page has; the API credits a page's own rows. */
  const paged = (url: URL): MockReply => {
    const c = conditions();
    if (url.searchParams.get("cursor") === null) return ok({ ...c, meta: { ...c.meta, page: { limit: 100, hasMore: true, nextCursor: "100" } } });
    const credit = { family: "amt_probe", publisher: "Amt Probe", text: "Datenquelle: Amt Probe, CC BY 4.0", licence: "CC-BY-4.0", licenceUrl: "https://creativecommons.org/licenses/by/4.0/", sourceUrl: null, shareAlike: false };
    const note = { condition: ["Hinweis des Amts Probe zu seinen Daten."], purpose: [] };
    const row = { ...c.data.situations[0], id: "amt_probe:1", sourceFamily: "amt_probe", eventKey: "amt_probe:1#1" };
    return ok({ ...c, data: { ...c.data, situations: [row] }, meta: { ...c.meta, attribution: [credit], notes: note, notesByFamily: { amt_probe: note }, page: { limit: 100, hasMore: false, nextCursor: null } } });
  };
  it("shows a later page's report with its source, its credit and its licence note", async () => {
    const { cache } = cacheOf({ respond: { getMotorwayConditions: paged } });
    const at = async (pages: number): Promise<string> => (htmlOf(await fetchMotorwayPageFromApi("de", "A3", cache, { pages }, () => NOW)));
    const whole = await at(5);
    expect(whole).toContain("Datenquelle: Amt Probe");
    expect(whole).toContain("Hinweis des Amts Probe zu seinen Daten.");
    expect(all(whole, "li").some((li) => text(li).includes("Amt Probe"))).toBe(true);
    // the first page's sources stand as before
    expect(whole).toContain("Autobahn GmbH");
    expect(await at(1)).not.toContain("Amt Probe");
  });
});

describe("the head is stable (owner 2026-12-22 09:58): what is reported and which live read failed change no title and no description", () => {
  /** The recorded conditions with the road-wide counts and situations of one state of the road. */
  const reported = (roadWide: { closures: number; jams: number; warnings: number; roadworks: number }, keep: (s: Record<string, unknown>) => boolean): Envelope => {
    const c = conditions();
    Object.assign(c.data, { situations: c.data.situations.filter(keep), roadWide });
    return c;
  };
  /** Each state of the road a page can be written in: the recorded closures, nothing reported, a jam only, an old reading, and the map, crossings and timeline reads failed. */
  /** The map read with the A3's course (the recorded one holds none, so its title rightly drops the map word). */
  const drawn = (): MockReply => {
    const s = snapshotOf<{ meta: unknown }>("getMapMotorways");
    return ok({ meta: s?.meta ?? {}, data: { type: "FeatureCollection", features: [{ type: "Feature", properties: { road: "A3" }, geometry: { type: "MultiLineString", coordinates: [[[13.3, 48.4], [6.16, 51.86]]] } }] } });
  };
  const STATES: Readonly<Record<string, Parameters<typeof createApiMock>[0]>> = {
    closure: { offered: PROPOSED, respond: { getMapMotorways: drawn } },
    nothing: { offered: PROPOSED, respond: { getMapMotorways: drawn, getMotorwayConditions: () => ok(reported({ closures: 0, jams: 0, warnings: 0, roadworks: 0 }, () => false)) } },
    jam: { offered: PROPOSED, respond: { getMapMotorways: drawn, getMotorwayConditions: () => ok(reported({ closures: 0, jams: 2, warnings: 0, roadworks: 0 }, (s) => s["kind"] === "jam")) } },
    stale: { offered: PROPOSED, respond: { getMapMotorways: drawn, getMotorwayConditions: () => ok({ ...conditions(), meta: { ...conditions().meta, generatedAt: "2026-11-01T08:00:00Z", asOf: "2026-11-01T08:00:00Z" } }) } },
    failed: { offered: PROPOSED, respond: { getMapMotorways: () => problem(503, "unavailable"), getMotorwayTimeline: () => problem(503, "unavailable"), getMotorwayAround: () => problem(503, "unavailable") } },
  };
  for (const [what, segment] of [["the road", undefined], ["an exit", "exit-115-passau-nord"]] as const) {
    it(`${what}: the same head in every state, in de and en`, async () => {
      for (const lang of ["de", "en"] as const) {
        const own = motorwayPageHead(lang, "A3", segment === undefined ? null : (EXITS[1] as never), EXITS as never);
        for (const [state, o] of Object.entries(STATES)) {
          const head = motorwayHeadOf("A3", htmlOf((await page(lang, o, segment)).r), lang);
          expect({ title: head.title, description: head.description }, `${lang} ${state}`).toEqual(own);
        }
      }
    });
  }
  it("the road's ends come from the BASt register, so the page credits it even when the junction list read failed", async () => {
    const credit = LCL_CREDIT.text.replace(/&/gu, "&amp;");
    // the junction list failed, and so did every read whose rows also come from the register (towns, crossings, parking, charging, cameras)
    const down = (): MockReply => problem(503, "unavailable");
    const FAILED: Record<string, () => MockReply> = Object.fromEntries(["listMotorways", "listMotorwayPlaces", "listMotorwayParking", "listMotorwayCarParks", "listMotorwayCharging", "listMotorwaySpeedCameras", "listMotorwayCrossings"].map((op) => [op, down]));
    for (const lang of ["de", "en"] as const) {
      const html = htmlOf((await page(lang, { offered: PROPOSED, respond: FAILED })).r);
      expect(motorwayHeadOf("A3", html, lang).description, lang).toContain("(Elten – Suben)");
      // the page's own sources (#mw-sources), not a card's: the head's ends are the page's statement
      const foot = html.slice(html.indexOf('id="mw-sources"'));
      expect(foot.slice(0, foot.indexOf("</footer>")), lang).toContain(credit);
    }
  });
  it("the road's and the exit's head as the specification writes them", () => {
    expect(motorwayPageHead("de", "A3", null, EXITS as never)).toEqual({ title: "A3 Stau aktuell: Sperrung, Baustellen – ViaFrei", description: "A3 (Elten – Suben): Stau, Vollsperrungen und Baustellen je Richtung, dazu Rastplätze, Laden und Parken an der Strecke, soweit erfasst." });
    expect(motorwayPageHead("de", "A3", EXITS[1] as never, EXITS as never).title).toBe("A3 Ausfahrt Passau-Nord: Sperrung, Stau, Baustelle aktuell");
    expect(motorwayPageHead("de", "A3", EXITS[1] as never, EXITS as never).description).toMatch(/^A3 Ausfahrt Passau-Nord( \(Bayern\))?, zwischen Pocking und Kreuz Deggendorf: Sperrungen, Stau und Baustellen je Richtung/u);
    expect(motorwayPageHead("en", "A3", EXITS[1] as never, EXITS as never).title).toBe("A3 exit Passau-Nord: closures, jams, roadworks now – ViaFrei");
  });
});

describe("the motorway page from the API", () => {
  it("writes the fragment contract the layout reads: head, Ampel, timeline, cards and route", async () => {
    const { m, r } = await page("de", { offered: PROPOSED });
    const html = htmlOf(r);
    expect(r.kind === "page" && r.state).toBe("ok");
    const head = motorwayHeadOf("A3", html, "de");
    // the evergreen head (seo-heads-spec 2026-12-22), though the recorded A3 reports closures: the road's name alone, no
    // map word (#716) and no ends from the junction list (review of #297: reads that can fail)
    expect([head.title, head.description]).toEqual(["A3 Stau aktuell: Sperrung, Baustellen – ViaFrei", "A3 (Elten – Suben): Stau, Vollsperrungen und Baustellen je Richtung, dazu Rastplätze, Laden und Parken an der Strecke, soweit erfasst."]);
    expect(head.description).not.toContain("AS Pocking");
    expect(head.robots).toBe("index, follow");
    expect(head.first).toContain("Sperrungen");
    // today's road page: the read stands in the first block, and under it the lead, the road's course
    expect(head.first).toMatch(/<p class="statusline statusline--red" id="road-status">/u);
    expect(head.first).toMatch(/<p class="lead motorway__intro">(?:<a [^>]*motorway__thumb[\s\S]*?<\/a>)?Die <span translate="no">A3<\/span> führt von /u);
    const lifted = liftAmpel(head.html);
    expect(lifted.ampel).toMatch(/^<section class="pcard pcard--attention ampel ampel--red" id="motorway-ampel" /u);
    expect(lifted.ampel).toContain("Ampel für die A3");
    // the along answer (its contract example) holds Hamburg's detours and a border crossing: their cards stand in their tiers;
    // the recorded conditions list no warning and no roadwork, their road-wide counts past the page's one read: so the
    // warnings and roadworks cards stand in their tiers, each counting what it lists and linking its whole list (0.12.11)
    expect(filterCardsOf(lifted.html).map((c) => c.kind)).toEqual(["closures", "jams", "warnings", "weather", "roadweather", "roadworks", "crossings", "detours", "parking", "charging", "fuel", "cities", "speed", "borders", "planned"]);
    expect(html).toContain('id="mw-tl"');
    // the strip links each exit page relative to the road's own page (0.11.7's `a3/exit-…`), resolving to /de/autobahn/a3/exit-…
    expect(html).toContain('href="a3/exit-115-passau-nord"');
    expect(html).toContain("Durch Bayern, Hessen, Nordrhein-Westfalen");
    expect(html).toContain("Autobahn GmbH");
    expect(m.calls.map((c) => c.url.pathname).sort()).toEqual(["/v1/lorry-rules/outlook", "/v1/map/layers/motorways", "/v1/map/layers/towns", "/v1/motorways", "/v1/motorways/A3/along", "/v1/motorways/A3/along", "/v1/motorways/A3/car-parks", "/v1/motorways/A3/charging", "/v1/motorways/A3/conditions", "/v1/motorways/A3/crossings", "/v1/motorways/A3/parking-options", "/v1/motorways/A3/places", "/v1/motorways/A3/road-weather", "/v1/motorways/A3/speed-cameras", "/v1/motorways/A3/timeline", "/v1/motorways/A3/weather"]);
  });

  it("asks no fuel operation and writes no fuel datum; the fuel card stays the person-gated fragment", async () => {
    for (const lang of ["de", "en"] as const) {
      const { m, r } = await page(lang, { offered: PROPOSED });
      expect(m.calls.some((c) => /fuel/u.test(c.url.pathname))).toBe(false);
      expect(htmlOf(r)).not.toMatch(FUEL);
    }
  });

  it("renders on the 2.7.1 API: a released read that fails says so in its card (the towns), the others stand", async () => {
    const { r } = await page("en", { respond: { listMotorwayPlaces: () => ({ status: 503, body: {} }) } });
    const html = htmlOf(r);
    expect(filterCardsOf(liftAmpel(motorwayHeadOf("A3", html).html).html).map((c) => c.kind)).toEqual(["closures", "jams", "warnings", "weather", "roadweather", "roadworks", "crossings", "detours", "parking", "charging", "fuel", "cities", "speed", "borders", "planned"]);
    expect(html).toContain('id="mw-tl"');
    expect(html).toContain(BLOCKS_COPY.en.mw.cities.unread);
    expect(html).toContain('id="mw-route"');
  });

  it("says nothing is reported, with its time and no lamp reason, when the road is quiet", async () => {
    const quiet = conditions();
    Object.assign(quiet.data, { lamp: "green", lampReasons: [], situations: [], roadWide: { jams: 0, warnings: 0, closures: 0, roadworks: 0 } });
    const { r } = await page("de", { respond: { ...NOTHING_BESIDE, getMotorwayConditions: () => ok(quiet) } });
    const html = htmlOf(r);
    expect(r.kind === "page" && r.state).toBe("empty");
    expect(html).toContain("ampel--green");
    expect(html).toContain("keine Garantie für freie Fahrt");
    expect(html).not.toContain('id="ampel-why"');
    expect(motorwayHeadOf("A3", html).first).toContain(PAGE_HEAD_COPY.de.nothing);
  });

  it("says a kept answer past its life is old, keeps today's Ampel at limited sight, and shows no old lamp, reason or live row as current", () => {
    const reads: MotorwayReads = { cond: blockOf(conditions(), true), list: blockOf(motorways()), timeline: null, crossings: null, weather: null, roadWeather: null, places: null };
    const r = renderMotorwayPage("de", "A3", reads, undefined, NOW);
    const html = htmlOf(r);
    expect(r.kind === "page" && r.state).toBe("stale");
    expect(html).toContain("nicht mehr aktuell");
    // today's page keeps its Ampel whatever the live state: yellow at most for the old read, its sight said, no old reason
    expect(first(html, "section#motorway-ampel.pcard.pcard--info.ampel.ampel--yellow")).not.toBeNull();
    const why = all(html, "#ampel-why li").map((e) => text(e));
    expect(why).toHaveLength(1);
    expect(why[0]?.startsWith(BLOCKS_COPY.de.mw.ampel.sight.autobahnStale.split("{t}")[0] ?? "?")).toBe(true);
    expect(html).not.toContain('id="mwk-closures"');
    expect(motorwayHeadOf("A3", html).first).not.toContain("Sperrungen");
  });

  it("is unavailable when the conditions cannot be read or are not the contract's shape", async () => {
    expect((await page("de", { respond: { getMotorwayConditions: () => problem(503, "unavailable") } })).r).toEqual({ kind: "unavailable" });
    expect((await page("de", { respond: { getMotorwayConditions: () => ok({ data: { lamp: "purple" }, meta: conditions().meta }) } })).r).toEqual({ kind: "unavailable" });
  });

  it("says the route cannot be read when the junctions fail, and names the gap when the register holds none", async () => {
    const { r } = await page("de", { respond: { listMotorways: () => problem(500, "internal") } });
    expect(htmlOf(r)).toContain(BLOCKS_COPY.de.mw.page.staticError);
    expect(routeHtml("en", "A3", [])).toContain(BLOCKS_COPY.en.mw.page.noJunctions);
  });

  it("the planned closures: each as an entry in the page's words (#449), never the German title; no road status, no card; no window end, fourteen days", () => {
    const base = conditions();
    const withStatus = (roadStatus: unknown): MotorwayReads => ({ cond: blockOf({ ...base, data: { ...(base.data as object), roadStatus } }), list: blockOf(motorways()), timeline: null, crossings: null, weather: null, roadWeather: null, places: null });
    const items = [
      { status: "planned", title: "AS Beispielort - AS Musterstadt", subtitle: "Vollsperrung", from: "2026-12-03T20:00:00Z", to: null },
      { status: "planned", title: "AK Beispielkreuz", subtitle: null, from: null, to: null },
      { status: "closed", title: "AS Jetztort", from: null, to: null },
    ];
    const html = htmlOf(renderMotorwayPage("en", "A3", withStatus({ windowEnd: null, items }), undefined, NOW));
    const card = first(html, "#mwk-planned");
    if (card === null) throw new Error("no planned card");
    const title = first(card, ".mwk__t");
    // 0.11.7's card: titled by its kind, the window (no end stated: fourteen days) a note inside it
    expect(title === null ? "" : text(title)).toBe(BLOCKS_COPY.en.mw.cards.kind.planned);
    const note = first(card, ".mwk__span");
    expect(note === null ? "" : text(note)).toBe(fill(BLOCKS_COPY.en.mw.planned.head, { d: 14 }));
    const rows = all(card, "li").map((e) => text(e));
    expect(rows).toHaveLength(2);
    // the stretch's junctions by their names and the page's own type words, the window's start; the German
    // title ("AS … - AS …") and its German subtitle are not printed
    expect(rows[0]).toContain("Beispielort");
    expect(rows[0]).toContain("Musterstadt");
    expect(rows[0]).not.toMatch(/\bAS\b|Vollsperrung/u);
    expect(rows[1]).toContain("Beispielkreuz");
    expect(rows[1]).not.toMatch(/\bAK\b/u);
    expect(first(htmlOf(renderMotorwayPage("en", "A3", withStatus(null), undefined, NOW)), "#mwk-planned")).toBeNull();
  });

  it("a planned closure the API sends without a title or subtitle (both nullable there) is listed by its kind's word, never a throw", async () => {
    const base = conditions();
    const roadStatus = {
      windowEnd: null,
      items: [
        { status: "planned", title: null, subtitle: null, from: "2026-12-03T20:00:00Z", to: null },
        { status: "planned", title: null, subtitle: "Vollsperrung", from: null, to: null },
        { status: "planned", title: "   ", subtitle: null, from: null, to: null },
        { status: "planned", title: "AS Beispielort - AS Musterstadt", subtitle: null, from: null, to: null },
      ],
    };
    const withNull = { ...base, data: { ...base.data, roadStatus } };
    for (const lang of ["de", "en"] as const) {
      const { r } = await page(lang, { respond: { getMotorwayConditions: () => ok(withNull) } });
      const card = first(htmlOf(r), "#mwk-planned");
      if (card === null) throw new Error("no planned card");
      const rows = all(card, "li").map((e) => text(e));
      const word = BLOCKS_COPY[lang].mw.kind.closure;
      expect(rows).toHaveLength(4);
      const from = BLOCKS_COPY[lang].mw.planned.from.split("{t}")[0] ?? "?";
      expect(rows[0]?.startsWith(`${word} · ${from}`)).toBe(true);
      expect(rows[0]?.split(" · ")).toHaveLength(2);
      expect(rows[1]).toBe(`${word} · Vollsperrung`);
      expect(rows[2]).toBe(word);
      // a stretch is an entry on every page (#1061, #449): its junctions by name, never the publisher's title
      expect(rows[3]).toContain("Beispielort");
      expect(rows[3]).not.toContain("AS Beispielort - AS Musterstadt");
    }
  });

  it("every nullable field of every released read, at every depth, null: the road's page and an exit page render in de and en", async () => {
    // the reads the pages make, from one plain render; the proposed ones (not in the released document) are left as served
    const { m } = await page("de");
    const ops = [...new Set(m.calls.map((c) => c.operationId))].filter((id) => releasedSchema(id) !== undefined);
    expect(ops).toEqual(expect.arrayContaining(["getMotorwayConditions", "listMotorways", "getMotorwayTimeline", "listMotorwayCrossings", "listMotorwayWeatherWarnings", "listMotorwayRoadWeather"]));
    // the recordings of these four hold no freshness row, which the page reads its Stand and its sign from: one each
    const FRESH: Readonly<Record<string, string>> = { getMotorwayTimeline: "autobahn", listMotorwayCrossings: "bast_lcl", listMotorwayWeatherWarnings: "dwd_warnings", listMotorwayRoadWeather: "dwd_road_catalogue" };
    const fresh = (id: string, body: unknown): unknown => {
      const family = FRESH[id];
      const b = body as { readonly meta: { readonly generatedAt: string; readonly freshness: readonly unknown[] } };
      if (family === undefined) return body;
      expect(b.meta.freshness, `${id} was recorded without a freshness row`).toEqual([]);
      const at = b.meta.generatedAt;
      return { ...b, meta: { ...b.meta, freshness: [{ family, dataAsOf: at, ageS: 0, staleAfterS: 900, stale: false, lastCheckedAt: at, role: "source" }] } };
    };
    const served = (id: string): unknown => widened(releasedSchema(id), id === "listMotorways" ? motorways() : fresh(id, snapshotOf<unknown>(id) ?? exampleOf<unknown>(id)));
    // every list widened is meant to reach is non-empty as served, the planned closures among them
    // the empty lists the pages do not read: the detour guidance and each answer's own warnings (`meta.warnings`)
    const UNREAD = ["getMotorwayConditions .data.roadStatus.guidance"];
    const empty = ops.flatMap((id) => unwidenable(releasedSchema(id), served(id)).map((p) => `${id} ${p}`));
    expect(empty.filter((x) => !UNREAD.includes(x) && !x.endsWith(" .meta.warnings"))).toEqual([]);
    const statuses = (served("getMotorwayConditions") as { data: { roadStatus: { items: { status: string }[] } | null } }).data.roadStatus?.items.map((x) => x.status) ?? [];
    expect(statuses).toContain("planned");
    let variants = 0;
    for (const id of ops) {
      for (let k = 1; ; k++) {
        const original = served(id);
        const { value, hit } = nulledAt(releasedSchema(id), original, k);
        if (!hit) break;
        variants += 1;
        const list = (id === "listMotorways" ? value : motorways()) as { data: { road: string; exits: { number: string | null; name: string }[] }[] };
        const exit = list.data.find((x) => x.road === "A3")?.exits[0];
        if (exit === undefined) throw new Error("no exit of the A3 in the list");
        for (const lang of ["de", "en"] as const) {
          for (const segment of [undefined, junctionSlug(exit)]) {
            const where = `${id} k=${String(k)} ${lang} ${segment ?? "road"}`;
            const r = (await page(lang, { respond: { [id]: () => ok(value) } }, segment)).r;
            // no refusal: conditions without `roadWide` (no motorway answer) are the quiet road today's page writes
            expect(r.kind, where).toBe("page");
          }
        }
      }
    }
    expect(variants).toBeGreaterThanOrEqual(ops.length);
  });

  it("a road-weather station without a segment type (nullable in the API) reads as a road, not a bridge", () => {
    const meta = conditions().meta;
    const R = BLOCKS_COPY.en.mw.roadWeather;
    const h = { validAt: "2026-12-01T19:00:00Z", runAt: "2026-12-01T18:00:00Z", surfaceTempC: 1, airTempC: null, roadCondition: null };
    const rw = roadWeatherCard("en", blockOf({ data: { road: "A3", runAt: null, stale: false, available: true, stations: [{ name: "Beispielmessstelle", segmentType: null, junction: null, hours: [h] }] }, meta }), NOW);
    const row = text(first(rw, "#mw-rw0") ?? { text: "" });
    expect(row).toContain(`(${R.segment.road})`);
    expect(row).not.toContain(R.segment.bridge);
  });

  it("a report without a place on the map is counted in the footnote", () => {
    const base = conditions();
    const d = base.data as { situations: Record<string, unknown>[] };
    d.situations = d.situations.map((x, i) => (i === 0 ? { ...x, location: null } : x));
    const html = htmlOf(renderMotorwayPage("en", "A3", { cond: blockOf(base), list: blockOf(motorways()), timeline: null, crossings: null, weather: null, roadWeather: null, places: null }, undefined, NOW));
    expect(html).toContain(fill(BLOCKS_COPY.en.entries.footnote, { n: 1 }));
  });

  it("a roadworks report that blocks the road is a closure, one that does not a roadwork, any other kind a warning, each in its card", () => {
    const base = conditions();
    const d = base.data as { situations: Record<string, unknown>[] };
    const [a, b, c] = d.situations.filter((x) => x["kind"] === "closure");
    // "queue" is no kind the document names: its enumeration is open, so a new kind is a warning in the words for "other"
    d.situations = [{ ...a, kind: "roadworks", blocked: true }, { ...b, kind: "roadworks", blocked: false }, { ...c, kind: "queue", blocked: false }];
    const html = htmlOf(renderMotorwayPage("en", "A3", { cond: blockOf(base), list: blockOf(motorways()), timeline: null, crossings: null, weather: null, roadWeather: null, places: null }, undefined, NOW));
    const ids = (sel: string): string[] => all(html, `${sel} li[id]`).map((e) => e.attrs["id"] ?? "");
    expect(ids("#mwk-closures")).toEqual(["mw-c0"]);
    // 0.11.7's anchors (`liveAnchors`): roadworks `mw-r`, a live warning `mw-x` (`mw-b` is a bridge's, `mw-w` a DWD warning's)
    expect(ids("#mwk-roadworks")).toEqual(["mw-r0"]);
    expect(ids("#mwk-warnings")).toEqual(["mw-x0"]);
    expect(text(first(html, "#mw-x0") ?? { text: "" })).toContain(BLOCKS_COPY.en.entries.kinds.other);
    // no jam row though the road-wide count says six (prod 2026-12-15: "1 entry", none listed, "and 1 more – your AI
    // assistant names them all"): a card counts the rows it lists and sends nothing to the AI assistant
    expect(all(html, "#mwk-jams li")).toHaveLength(0);
    // the empty card stands in the quiet line ("none"), as every card that lists nothing
    expect(first(html, "#mw-quiet #mwk-jams")).not.toBeNull();
    expect(first(html, ".motorway__more")).toBeNull();
    expect(html).not.toContain("names them all");
  });

  it("the hours' levels: none, one, two or three, more; a day without a jam says it was quiet", () => {
    const h = (hour: number, jams: number) => ({ hour, observed: true, reached: true, jams, items: jams === 0 ? [] : [{ headline: "Stau", subtitle: null }] });
    const html = timelineHtml("en", { hours: [h(0, 0), h(1, 1), h(2, 3), h(3, 4)] }, { gap: false });
    expect(all(html, ".timeline__bar").map((e) => (e.attrs["class"] ?? "").split(" ")[1])).toEqual(["timeline__bar--l0", "timeline__bar--l1", "timeline__bar--l2", "timeline__bar--l3"]);
    expect(first(html, ".timeline__quiet")).toBeNull();
    const quiet = timelineHtml("en", { hours: [h(0, 0), h(1, 0)] }, { gap: false });
    expect(text(first(quiet, ".timeline__quiet") ?? { text: "" })).toBe(BLOCKS_COPY.en.mw.timeline.timelineQuiet);
  });

  it("the towns (2.7.1's AlongPlace): big and middle first, each with its class, page, exit linked to its route row, website, map and lamp", () => {
    const exit = { id: "lcl:7", kind: "junction", km: 12.3, lat: 50.1, lon: 8.1, name: "Beispielkreuz", number: "7", order: 3, state: "06" };
    const town = (id: string, cls: "big" | "mid" | "small", o: Record<string, unknown> = {}) => ({ id, ags: `0641200${id}`, name: `Beispielstadt ${id}`, kind: "municipality", class: cls, exit, exitM: 1200, lamp: null, location: { lat: 50.12, lon: 8.12 }, motorways: [], website: null, sourceFamily: "gazetteer", districtCode: null, ...o });
    const rows = [town("4", "small"), town("1", "big", { slug: "beispielstadt", website: "https://beispielstadt.example", lamp: "red", motorways: [{ road: "A3", lamp: "red" }, { road: "A5", lamp: "green" }] }), town("2", "mid"), town("3", "small", { exit: null })];
    const html = citiesCard("en", "A3", blockOf({ data: rows, meta: conditions().meta }), NOW);
    const c = BLOCKS_COPY.en.mw.cities;
    expect(all(html, "li").map((e) => e.attrs["id"])).toEqual(["mw-city-06412001", "mw-city-06412002", "mw-city-06412004", "mw-city-06412003"]);
    expect(["1", "2", "4"].map((id) => text(first(html, `#mw-city-0641200${id} .mwcity__cls`) ?? { text: "" }))).toEqual([c.big, c.mid, ""]);
    expect(first(html, "#mw-city-06412001 .mwcity__cls--big")).not.toBeNull();
    expect(all(html, "#mw-city-06412001 a").map((e) => e.attrs["href"])).toEqual(["/en/place/beispielstadt", "#mw-j-lcl-7", "https://beispielstadt.example", "https://www.openstreetmap.org/?mlat=50.12000&mlon=8.12000#map=15/50.12000/8.12000"]);
    expect(text(first(html, "#mw-city-06412001") ?? { text: "" })).toContain("A3, A5");
    expect(first(html, "#mw-city-06412001 .mw-lamp--red")).not.toBeNull();
    expect(text(first(html, "#mw-city-06412002") ?? { text: "" })).toContain("Beispielkreuz (7)");
    expect(text(first(html, "#mw-city-06412003") ?? { text: "" })).not.toContain("Beispielkreuz");
    expect(first(html, "#mw-city-06412002 .mwp-state")).toBeNull();
    expect(html).toContain(fill(c.rule, { big: "15 km", mid: "8.0 km", small: "3.0 km" }));
  });

  it("the hours of the day: an hour said twice (the clock turned back) is marked so", () => {
    const h = (hour: number) => ({ hour, observed: true, reached: true, jams: 1, items: [{ headline: "Stau", subtitle: null }] });
    const html = timelineHtml("en", { hours: [h(1), h(2), h(2), h(3)] }, { gap: false });
    expect(html).toContain(">02<");
    expect(html).toContain(">02b<");
  });

  it("a warning of a level the words do not name says none; road weather without a condition, a temperature or a junction says so", () => {
    const meta = conditions().meta;
    const warn = (level: number) => ({ warning: { headline: "Glätte", description: null, level, validity: { from: "2026-12-01T18:00:00Z", until: null } }, stretch: null, location: null });
    const w = weatherCard("en", blockOf({ data: { road: "A3", warnings: [warn(9), warn(2)] }, meta }), NOW);
    // what it warns of leads in the page's words; the level follows where it has a name
    expect(all(w, "#mw-w0 strong").map(text)).toEqual([BLOCKS_COPY.en.hazards.ice]);
    expect(all(w, "#mw-w1 strong").map(text)).toEqual([BLOCKS_COPY.en.hazards.ice, BLOCKS_COPY.en.mw.warnLevel[2]]);
    const R = BLOCKS_COPY.en.mw.roadWeather;
    const hour = (roadCondition: number | null, surfaceTempC: number | null, airTempC: number | null) => ({ validAt: "2026-12-01T19:00:00Z", runAt: "2026-12-01T18:00:00Z", surfaceTempC, airTempC, roadCondition });
    const station = (name: string, h: ReturnType<typeof hour>, junction: { name: string } | null) => ({ name, segmentType: 1, junction, hours: [h] });
    const rw = roadWeatherCard("en", blockOf({ data: { road: "A3", runAt: "2026-12-01T18:00:00Z", stale: false, available: true, stations: [station("Beispielmessstelle 1", hour(null, null, null), null), station("Beispielmessstelle 2", hour(99, 1.5, 3), { name: "Beispielkreuz" })] }, meta }), NOW);
    const one = text(first(rw, "#mw-rw0") ?? { text: "" });
    expect(one).toContain(R.clsNone);
    expect(one).toContain(R.tempNone);
    expect(one).not.toContain(R.air.split("{v}")[0] ?? "?");
    expect(one).not.toContain("Beispielkreuz");
    const two = text(first(rw, "#mw-rw1") ?? { text: "" });
    expect(two).toContain(R.clsNone);
    expect(two).toContain("Beispielkreuz");
    expect(two).toContain(fill(R.air, { v: "3" }));
  });

  it("an exit of a motorway the exits answer does not hold, or holds without a single junction, is unreadable, never a 404", () => {
    const list = blockOf({ data: [{ road: "A1", exits: [] }], meta: conditions().meta });
    const reads: MotorwayReads = { cond: blockOf(conditions()), list, timeline: null, crossings: null, weather: null, roadWeather: null, places: null };
    expect(renderMotorwayPage("en", "A3", reads, "exit-1-beispiel", NOW).kind).toBe("unavailable");
    for (const row of [{ road: "A3", exits: [] }, { road: "A3" }]) {
      const withA3 = blockOf({ data: [row], meta: conditions().meta });
      expect(renderMotorwayPage("en", "A3", { ...reads, list: withA3 }, "exit-1-beispiel", NOW).kind).toBe("unavailable");
    }
  });

  it("the released weather answers: each warning with its level, window, stretch and the DWD's words; each station's next hour under the run", () => {
    const meta = conditions().meta;
    const ex = exampleOf<{ data: { warnings: { warning: { headline: string; description: string | null }; stretch: { from: { name: string }; to: { name: string } } | null }[] } }>("listMotorwayWeatherWarnings");
    const w = weatherCard("de", blockOf({ data: ex.data, meta }), NOW);
    expect(ex.data.warnings.length).toBeGreaterThan(0);
    expect(all(w, 'li[id^="mw-w"]').length).toBe(ex.data.warnings.length);
    expect(w).not.toContain(BLOCKS_COPY.de.mw.weather.none);
    ex.data.warnings.forEach((x, k) => {
      const row = text(first(w, `#mw-w${String(k)}`) ?? { text: "" });
      expect(row).toContain(x.warning.headline);
      if (x.stretch !== null) expect(row).toContain(x.stretch.from.name);
    });
    const R = BLOCKS_COPY.de.mw.roadWeather;
    const rex = exampleOf<{ data: { runAt: string; stale: boolean; stations: { name: string; hours: unknown[] }[] } }>("listMotorwayRoadWeather");
    const rw = roadWeatherCard("de", blockOf({ data: rex.data, meta }), NOW);
    expect(all(rw, 'li[id^="mw-rw"]').length).toBe(rex.data.stations.filter((x) => x.hours.length > 0).length);
    for (const st of rex.data.stations.filter((x) => x.hours.length > 0)) expect(rw).toContain(st.name);
    expect(rw.includes(R.stale)).toBe(rex.data.stale);
  });

  it("road weather: a stale run is said first, a forecast not offered or with no station is no card; a weather read without its list is the error line, never 'no warning'", () => {
    const meta = conditions().meta;
    const R = BLOCKS_COPY.en.mw.roadWeather;
    const rex = exampleOf<{ data: Record<string, unknown> & { stations: unknown[] } }>("listMotorwayRoadWeather");
    const stale = roadWeatherCard("en", blockOf({ data: { ...rex.data, stale: true }, meta }), NOW);
    expect(text(first(stale, ".motorway__note") ?? { text: "" }).startsWith(R.stale)).toBe(true);
    expect(roadWeatherCard("en", blockOf({ data: { ...rex.data, stale: false }, meta }), NOW)).not.toContain(R.stale);
    expect(roadWeatherCard("en", blockOf({ data: { ...rex.data, available: false }, meta }), NOW)).toBe("");
    expect(roadWeatherCard("en", blockOf({ data: { ...rex.data, available: true, runAt: null, stations: [] }, meta }), NOW)).toBe("");
    // a read that failed is no forecast that is not offered: it says so
    for (const failed of [blockOf({ data: [], meta }), null]) expect(text(first(roadWeatherCard("en", failed, NOW), "p.motorway__error")!)).toBe(BLOCKS_COPY.en.mw.cards.unread);
    const W = BLOCKS_COPY.en.mw.weather;
    for (const bad of [null, blockOf({ data: [], meta }), blockOf({ data: { road: "A3" }, meta })]) {
      const html = weatherCard("en", bad, NOW);
      expect(html).toContain(W.error);
      expect(html).not.toContain(W.none);
    }
  });

  it("writes each proposed card's empty answer in its own words", () => {
    const empty = blockOf({ data: [], meta: conditions().meta });
    expect(crossingsCard("de", "A3", empty, NOW)).toContain(fill(BLOCKS_COPY.de.mw.crossings.none, { road: "A3" }));
    expect(weatherCard("de", blockOf({ data: { road: "A3", warnings: [] }, meta: conditions().meta }), NOW)).toContain(BLOCKS_COPY.de.mw.weather.none);
    expect(citiesCard("de", "A3", empty, NOW)).toContain(fill(BLOCKS_COPY.de.mw.cities.none, { road: "A3" }));
    expect(roadWeatherCard("de", blockOf({ data: { road: "A3", runAt: null, stale: false, available: true, stations: [] }, meta: conditions().meta }), NOW)).toBe("");
    expect(timelineHtml("de", { hours: [{ hour: 0, observed: false, reached: true, jams: 0, items: [] }] }, { gap: false })).toBe("");
    // a read that failed says so in its card
    expect(crossingsCard("de", "A3", null, NOW)).toContain(BLOCKS_COPY.de.mw.cards.unread);
    expect(citiesCard("de", "A3", null, NOW)).toContain(BLOCKS_COPY.de.mw.cities.unread);
  });

  it("names an interruption's two ends on a bridge or bridged row, as 0.11.7's related block did", () => {
    const row = (kind: string, road: string, gap: unknown): Record<string, unknown> => ({ kind, road, exitId: "x1", lamp: null, lampStale: false, location: null, otherExit: null, gap });
    const ends = [{ exitId: "g1", number: "12", name: "Kreuz Nord" }, { exitId: "g2", number: "13", name: "Süd" }];
    const junctions = [{ id: "g2", name: "Süd", kind: "junction" }] as unknown as Parameters<typeof crossingsCard>[5];
    const meta = { ...conditions().meta, related: [row("bridged", "A44", ends), row("bridge", "A45", null)] };
    const html = crossingsCard("de", "A3", blockOf({ data: [], meta }), NOW, false, junctions);
    const C = BLOCKS_COPY.de.mw.crossings;
    // the bridged row: both ends named, the one on this road whole from its junction
    expect(html).toContain(C.bridged.split("{a}")[0]);
    expect(all(html, 'span[translate="no"]').map(text)).toEqual(expect.arrayContaining(["Kreuz Nord", "AS Süd"]));
    expect(html).toContain(fill(C.bridged.split("{b}")[1] ?? "", { road: "A3" }));
    // a bridge row whose answer carries no ends says only where its link leads
    expect(html).toContain(fill(C.relatedLink, { road: "A45" }));
  });
});

describe("the exit page from the API", () => {
  const leadOf = (html: string): string => text(first(html, "p.pagelead") ?? { text: "" });
  it("names its junction, scopes the lamp to the choice and states its canonical address", async () => {
    const seg = junctionSlug(EXITS[1] ?? { number: null, name: "" });
    expect(seg).toBe("exit-115-passau-nord");
    const { r } = await page("de", { offered: PROPOSED }, seg);
    const head = motorwayHeadOf("A3", htmlOf(r), "de");
    expect(head.exit).toEqual({ name: "AS Passau-Nord", lat: 48.6, lon: 13.4 });
    expect(head.canonical).toBe("/de/autobahn/a3/exit-115-passau-nord");
    // the exit named as searched, its evergreen head (seo-heads-spec 2026-12-22): its Land and its neighbours in road order
    expect(head.title).toBe("A3 Ausfahrt Passau-Nord: Sperrung, Stau, Baustelle aktuell");
    expect(head.description).toBe(motorwayPageHead("de", "A3", EXITS[1] as never, EXITS as never).description);
    // its lead: what the exit is, and the junctions beside it; no help and no choice of the whole road's page
    expect(leadOf(head.first ?? "")).toMatch(/^Passau-Nord ist eine Anschlussstelle der A3\. Benachbarte Anschlüsse der Strecke: /u);
    for (const mark of ["ampel__how", "motorway__filter", "mw-rules"]) expect(head.html.includes(mark), mark).toBe(false);
    expect(liftAmpel(head.html).ampel).toContain(fill(BLOCKS_COPY.de.mw.ampel.scope.choice, { road: "A3" }));
    expect(head.html).not.toContain('id="mw-tl"');
  });

  it("its status line says the nearest report on either way, how far it is, and its way along the road names the neighbours", async () => {
    const { r } = await page("de", { respond: NOTHING_BESIDE }, junctionSlug(EXITS[1] ?? { number: null, name: "" }));
    const said = text(first(htmlOf(r), "#road-status .statusline__text")!);
    expect(said).toMatch(/^Nächste Meldung, Richtung .+: .+ · Stand \d\d:\d\d$/u);
    const [before, exit, after] = [{ id: "a", km: 10 }, { id: "b", km: 13.2 }, { id: "c", km: null }].map((j, order) => ({ number: null, name: `Ort ${j.id}`, kind: "junction", state: null, lat: 50, lon: 9, order, ...j }));
    const way = exitNavHtml("de", "A3", [before!, exit!, after!], exit!);
    expect(all(way, "li").map((li) => text(li))).toEqual(["Vorherige: AS Ort a", "Nächste: AS Ort c", "Die ganze A3"]);
  });

  it("an exit with nothing reported says so, and keeps its lead and its search title", async () => {
    const quiet = conditions();
    Object.assign(quiet.data as object, { lamp: "green", lampReasons: [], situations: [], roadWide: { closures: 0, jams: 0, warnings: 0, roadworks: 0 } });
    const q = await page("en", { respond: { getMotorwayConditions: () => ok(quiet) } }, "exit-115-passau-nord");
    const head = motorwayHeadOf("A3", htmlOf(q.r), "en");
    expect(leadOf(head.first ?? "")).toContain("Passau-Nord");
    expect(head.title).toBe("A3 exit Passau-Nord: closures, jams, roadworks now – ViaFrei");
    expect(head.title).not.toContain(PAGE_HEAD_COPY.en.now.nothing);
  });

  it("is not found for an exit the junctions do not hold, and untold when they cannot be read", async () => {
    expect((await page("de", {}, "exit-999-nowhere")).r).toEqual({ kind: "not-found", part: true });
    expect((await page("de", { respond: { listMotorways: () => problem(500, "internal") } }, "exit-115-passau-nord")).r).toEqual({ kind: "unavailable" });
    // a choice of a road whose junctions were not read is no choice, and no error
    const { cache } = cacheOf({ respond: { listMotorways: () => problem(500, "internal") } });
    expect(await fetchMotorwayPageStreamed("de", "A3", cache, { timeoutMs: 2000, choice: { towards: "towards-zwei" } })).toEqual({ kind: "unavailable" });
  });

  it("no exit and no stretch of a road is denied by a fresh register that holds no junction of it, in either form, nor by an old copy", async () => {
    const of = async (row: (r: Record<string, unknown>) => Record<string, unknown>, o: Parameters<typeof fetchMotorwayPageStreamed>[3], old = false) => {
      const list = motorways() as { data: Record<string, unknown>[] };
      const m = createApiMock({ respond: { listMotorways: () => ok({ ...list, data: list.data.map(row) }), getMotorwayConditions: () => ok(conditions()) } });
      mocks.push(m);
      const real = createApiCache({ baseUrl: API_BASE, fetchImpl: m.fetch, env: {} });
      const get = (async (path: string, params: Record<string, unknown> | undefined, opt: CachedReadOptions = {}) => {
        const r = await real.get(path as never, params as never, opt);
        return old && path === "/v1/motorways" ? { ...r, state: "stale" } : r;
      }) as ApiCache["get"];
      const a = await fetchMotorwayPageStreamed("de", "A3", { ...real, get }, { timeoutMs: 2000, ...o });
      return a.kind === "stream" ? a.kind : a;
    };
    const asks = [{ segment: "exit-999-nowhere" }, { choice: { stretch: "eins-to-zwei" } }, { choice: { towards: "towards-zwei" } }];
    for (const ask of asks) {
      expect(await of((r) => r, ask)).toEqual({ kind: "not-found", part: true });
      expect(await of((r) => ({ ...r, exits: [] }), ask)).toEqual({ kind: "unavailable" });
      expect(await of(({ exits: _, ...r }) => r, ask)).toEqual({ kind: "unavailable" });
      expect(await of((r) => r, ask, true)).toEqual({ kind: "unavailable" });
      // the whole register is asked only of a road whose own fresh read names no junction, and decides then
      const none = (row: (r: Record<string, unknown>) => Record<string, unknown>, says: boolean, old = false) => {
        const noExits = vi.fn(() => Promise.resolve(says));
        return of(row, { ...ask, noExits }, old).then((a) => [a, noExits.mock.calls.length]);
      };
      const empty = (r: Record<string, unknown>) => ({ ...r, exits: [] });
      expect(await none(empty, true)).toEqual([{ kind: "not-found", part: true }, 1]);
      expect(await none(empty, false)).toEqual([{ kind: "unavailable" }, 1]);
      // the API leaves an empty list out of the row; a register without the road's row is asked about it the same way
      for (const other of [({ exits: _, ...r }: Record<string, unknown>) => r, (r: Record<string, unknown>) => ({ ...r, road: "A4" })]) {
        expect(await none(other, true)).toEqual([{ kind: "not-found", part: true }, 1]);
        expect(await none(other, false)).toEqual([{ kind: "unavailable" }, 1]);
      }
      expect(await none(empty, true, true)).toEqual([{ kind: "unavailable" }, 0]);
      expect((await none((r) => r, true))[1]).toBe(0);
    }
    // the road's own page needs no junction, nor does a form's choice
    for (const ask of [{}, { choice: { from: "eins", to: "zwei" } }]) {
      const noExits = vi.fn(() => Promise.resolve(true));
      expect(await of((r) => ({ ...r, exits: [] }), { ...ask, noExits })).toBe("stream");
      expect(await of(({ exits: _, ...r }) => r, { ...ask, noExits })).toBe("stream");
      expect(noExits).not.toHaveBeenCalled();
    }
  });
});

describe("the route's switch", () => {
  it("reads the API for the bare road and its exits when their groups are on, and knows no page for an unknown exit: the road is offered", async () => {
    const { cache } = cacheOf();
    const a = await resolveMotorwayPage("de", "a3", undefined, new URLSearchParams(), { cache, catalogue: cache });
    expect(a.state === "current" && a.path).toBe("/de/autobahn/a3");
    const { cache: c2 } = cacheOf();
    const b = await resolveMotorwayPage("de", "a3", "exit-999-nowhere", new URLSearchParams(), { cache: c2, catalogue: c2 });
    expect(b).toEqual({ state: "unknown", near: [{ name: "A3", path: "/de/autobahn/a3" }] });
    const { cache: c3 } = cacheOf({ respond: { getMotorwayConditions: () => problem(503, "unavailable") } });
    expect(await resolveMotorwayPage("de", "a3", undefined, new URLSearchParams(), { cache: c3, catalogue: c3 })).toEqual({ state: "untold" });
  });
});

/**
 * The exit page's robots follow the exit list the exit sitemap is written from (`lib/exit-list.ts`): the motorway
 * register, never the traffic. FIXTURE: SYNTHETIC register rows, the A3's junctions of this file.
 */
describe("the exit page's robots from the exit list", () => {
  const withRegister = (register: () => MockReply) => cacheOf({ offered: RELEASE_A, respond: { listMotorways: (u: URL) => (u.searchParams.get("with_exits") === "true" ? register() : ok(motorways())) } });
  const robotsOf = async (segment: string, register: () => MockReply): Promise<string | null> => {
    const { cache } = withRegister(register);
    const r = await resolveMotorwayPage("de", "a3", segment, new URLSearchParams(), { cache, catalogue: cache });
    if (r.state !== "current") throw new Error(`no page: ${r.state}`);
    return motorwayHeadOf("A3", r.html, "de").robots;
  };

  it("every exit of the road is indexable, with traffic or without", async () => {
    for (const e of EXITS) expect(await robotsOf(junctionSlug(e), () => ok(motorways())), e.name).toBe("index, follow");
  });

  it("an exit the list does not hold is noindex, though its junction is the road's", async () => {
    const others = { ...(motorways() as object), data: [{ road: "A3", exits: EXITS.slice(2) }] };
    expect(await robotsOf("exit-115-passau-nord", () => ok(others))).toBe("noindex, follow");
  });

  it("no list (the API failing, nothing held) is no verdict: never noindex for a list nobody read", async () => {
    clearHeldExits();
    expect(await robotsOf("exit-115-passau-nord", () => problem(503, "unavailable"))).toBe("unknown");
  });

  it("the road's own page stays indexable and asks the list nothing", async () => {
    const { cache, m } = withRegister(() => ok(motorways()));
    const r = await resolveMotorwayPage("de", "a3", undefined, new URLSearchParams(), { cache, catalogue: cache });
    if (r.state !== "current") throw new Error(`no page: ${r.state}`);
    expect(motorwayHeadOf("A3", r.html, "de").robots).toBe("index, follow");
    expect(m.calls.some((c) => c.url.searchParams.get("with_exits") === "true")).toBe(false);
  });
});

describe("the motorway page's words", () => {
  const holes = (x: string): string[] => [...x.matchAll(/\{(\w+)\}/gu)].map((m) => m[1] ?? "").sort();
  const flat = (v: unknown, p = ""): [string, string][] =>
    typeof v === "string" ? [[p, v]] : typeof v === "object" && v !== null ? Object.entries(v).flatMap(([k, x]) => flat(x, `${p}.${k}`)) : [];
  it.each([...LANGS])("%s holds every German key of the section, with its placeholders", (lang: Lang) => {
    const de = new Map(flat(BLOCKS_COPY.de.mw));
    const own = new Map(flat(BLOCKS_COPY[lang].mw));
    for (const [k, v] of de) {
      if (/\.(?:one|few|many|zero|two)$/u.test(k)) continue;
      // the main app's description with the ends and the Länder is German only; another language says its plain one
      if (k === ".seo.endsLands" && own.get(k) === own.get(".seo.plain")) continue;
      expect(own.has(k), `${lang} mw${k}`).toBe(true);
      expect(holes(own.get(k) ?? ""), `${lang} mw${k}`).toEqual(holes(v));
    }
  });

  it("matches the golden of the German and English pages from the recorded and proposed answers", async () => {
    const lines: string[] = [];
    // two languages: every other language's words are held to the German ones above, and the golden stays readable
    for (const lang of ["de", "en"] as const) {
      const { r } = await page(lang, { offered: PROPOSED });
      lines.push(`${lang}\t${htmlOf(r).replace(/\n/gu, "\\n")}`);
      const e = await page(lang, { offered: PROPOSED }, "exit-115-passau-nord");
      lines.push(`${lang}\texit\t${htmlOf(e.r).replace(/\n/gu, "\\n")}`);
    }
    expect(exampleOf("listMotorwayCrossings")).toBeDefined();
    await expect(`${lines.join("\n")}\n`).toMatchFileSnapshot("./__golden__/motorway-page-13.tsv");
  });
});

/**
 * The reads one exit page asks the API (a crawler's spread over thousands of exits misses the cache on nearly every
 * one, and each read waits for a permit of the site key's limiter): no hours (the road page's alone), the area's
 * cards in one bundled read at the junction's point, and the two reads that decide the page in the first lane.
 */
describe("an exit page's API reads", () => {
  const SEG = "exit-115-passau-nord";
  const exitPage = async (o: { readonly limiter?: ReturnType<typeof createApiLimiter>; readonly asked?: string[] } = {}) => {
    const m = createApiMock({ respond: { listMotorways: () => ok(motorways()), getMotorwayConditions: () => ok(conditions()) } });
    mocks.push(m);
    const fetchImpl: typeof m.fetch = (u, init) => (o.asked?.push(new URL(u).pathname), m.fetch(u, init));
    const cache = createApiCache({ baseUrl: API_BASE, fetchImpl, env: {}, ...(o.limiter === undefined ? {} : { limiter: o.limiter }) });
    const { cache: catalogue } = cacheOf();
    const r = await resolveMotorwayPage("de", "a3", SEG, new URLSearchParams(), { cache, catalogue });
    if (r.state !== "current") throw new Error(`no page: ${r.state}`);
    return { m, r, paths: m.calls.map((c) => c.url.pathname) };
  };

  it("asks no timeline: an exit page neither shows today's hours nor credits them; the road page keeps them", async () => {
    const { r, paths } = await exitPage();
    expect(paths).not.toContain("/v1/motorways/A3/timeline");
    expect(r.html).not.toContain('id="mw-tl"');
    const { m } = await page("de", {});
    expect(m.calls.map((c) => c.url.pathname)).toContain("/v1/motorways/A3/timeline");
  });

  /** The page's own reads (the road's), each once, the conditions one read (web 0.12.11: the cards link the rest); the area's after them. */
  const PAGE = ["/v1/motorways", "/v1/motorways/A3/conditions", "/v1/motorways/A3/crossings", "/v1/motorways/A3/weather", "/v1/motorways/A3/road-weather", "/v1/motorways/A3/places", "/v1/motorways/A3/along", "/v1/motorways/A3/along", "/v1/map/layers/motorways", "/v1/motorways/A3/parking-options", "/v1/motorways/A3/car-parks", "/v1/motorways/A3/charging", "/v1/motorways/A3/speed-cameras", "/v1/motorways/A3/exits/lcl%3A115"];

  it("the area is two reads, the point then its cards: 16 reads in all", async () => {
    const { r, paths } = await exitPage();
    expect(r.area?.kind).toBe("ok");
    expect([...paths].sort()).toEqual([...PAGE, "/v1/location", "/v1/place-cards"].sort());
    expect(paths.indexOf("/v1/location")).toBeLessThan(paths.indexOf("/v1/place-cards"));
    expect(paths).toHaveLength(16);
    // web 0.12.12: the area is asked as soon as the junction list names the exit, beside the page's reads, not after
    // them all (prod 2026-12-16: after them, the exit pages took 3.0 to 3.5 s):
    // asked with the exit's own read, as soon as the junction list named it
    expect(paths[paths.indexOf("/v1/location") + 1]).toMatch(/^\/v1\/motorways\/A3\/exits\//u);
  });

  it("web 0.12.13: the whole list's reads get what is left of its own deadline, not the page's per-read timeout", async () => {
    // prod 2026-12-16 on 0.12.12: /uk/autobahn/a7?closures=99 still cut, each later page given up (503 deadline-exhausted,
    // client gone) at the route's per-read timeout, itself cut to the page's two seconds
    const m = createApiMock({ respond: { listMotorways: () => ok(motorways()), getMotorwayConditions: () => ok(conditions()) } });
    mocks.push(m);
    const real = createApiCache({ baseUrl: API_BASE, fetchImpl: m.fetch, env: {} });
    const asked: (number | undefined)[] = [];
    const cache: ApiCache = {
      ...real,
      get: ((path: string, params: Record<string, unknown> | undefined, o: CachedReadOptions = {}) => {
        if (path === "/v1/motorways/{road}/conditions") asked.push(o.timeoutMs);
        return real.get(path as never, params as never, o);
      }) as ApiCache["get"],
    };
    const { cache: catalogue } = cacheOf();
    const t0 = Date.now();
    await resolveMotorwayPage("uk", "a3", undefined, new URLSearchParams("closures=99"), { cache, catalogue, timeoutMs: 300, endsAt: t0 + 500 });
    expect(asked.length).toBeGreaterThan(0);
    // never the page's 300 ms: the first page within the cache's own ceiling (none given), the later ones what is left
    // of the whole list's deadline, more than the request's 500 ms and at most its own
    for (const ms of asked) {
      if (ms === undefined) continue;
      expect(ms).toBeGreaterThan(500);
      expect(ms).toBeLessThanOrEqual(MOTORWAY_WHOLE_LIST_BUDGET_MS);
    }
    expect(asked[0]).toBeUndefined();
    // the same on the streamed path the route takes (web 0.12.13 after #201): the cards are read beside the head
    asked.length = 0;
    const streamed = await resolveMotorwayPageStreamed("uk", "a3", undefined, new URLSearchParams("closures=99"), { cache, catalogue, timeoutMs: 300, endsAt: Date.now() + 500 });
    if (streamed.state === "current") await streamed.late;
    expect(streamed.state).toBe("current");
    expect(asked.length).toBeGreaterThan(0);
    expect(asked[0]).toBeUndefined();
    expect(asked.every((ms) => ms === undefined || ms > 500)).toBe(true);
    // the bare page's one read keeps the page's per-read timeout, on both paths
    asked.length = 0;
    const bare = await resolveMotorwayPageStreamed("uk", "a3", undefined, new URLSearchParams(""), { cache, catalogue, timeoutMs: 300, endsAt: Date.now() + 500 });
    if (bare.state === "current") await bare.late;
    expect(asked).toHaveLength(1);
    expect(asked[0]).toBeLessThanOrEqual(300);
    asked.length = 0;
    await resolveMotorwayPage("uk", "a3", undefined, new URLSearchParams(""), { cache, catalogue, timeoutMs: 300, endsAt: Date.now() + 500 });
    expect(asked.length).toBe(1);
    expect(asked[0]).toBeLessThanOrEqual(300);
  });

  it("web 0.12.11: an exit page's own reads, its exit and its Ampel, take the first lane too; its cards do not", async () => {
    const m = createApiMock({ respond: { listMotorways: () => ok(motorways()), getMotorwayConditions: () => ok(conditions()) } });
    mocks.push(m);
    const real = createApiCache({ baseUrl: API_BASE, fetchImpl: m.fetch, env: {} });
    // each read asked of the cache: its path, its query's limit, and whether it asked the first lane
    const lanes: [string, unknown, boolean][] = [];
    const cache: ApiCache = {
      ...real,
      get: ((path: string, params: Record<string, unknown> | undefined, o: CachedReadOptions = {}) => {
        lanes.push([path, params?.["limit"], o.first === true]);
        return real.get(path as never, params as never, o);
      }) as ApiCache["get"],
    };
    const { cache: catalogue } = cacheOf();
    const r = await resolveMotorwayPage("de", "a3", SEG, new URLSearchParams(), { cache, catalogue });
    expect(r.state).toBe("current");
    const laneOf = (path: string, limit?: unknown): boolean[] => lanes.filter(([p, l]) => p === path && (limit === undefined || l === limit)).map(([, , f]) => f);
    expect(laneOf("/v1/motorways")).toEqual([true]);
    expect(laneOf("/v1/motorways/{road}/exits/{exitId}")).toEqual([true]);
    // the page's conditions, 0.12.8's size (the junction's Ampel, one row, in the stretch pages' test)
    expect(laneOf("/v1/motorways/{road}/conditions", 20)).toEqual([true]);
    expect(laneOf("/v1/motorways/{road}/crossings")).toEqual([false]);
    expect(laneOf("/v1/lorry-rules/outlook")).toEqual([]);
  });

  it.each([1, 4])("the card reads are asked beside the page's own, before the conditions answer (pages %i), and a page that turns out none gives them up", async (pages) => {
    const m = createApiMock({ respond: { listMotorways: () => ok(motorways()), getMotorwayConditions: () => ok(conditions()) } });
    mocks.push(m);
    const real = createApiCache({ baseUrl: API_BASE, fetchImpl: m.fetch, env: {} });
    let answer: () => void = () => undefined;
    const conditionsHeld = new Promise<void>((r) => (answer = r));
    const asked: string[] = [];
    const signals: (AbortSignal | undefined)[] = [];
    const cache: ApiCache = {
      ...real,
      get: ((path: string, params: Record<string, unknown> | undefined, o: CachedReadOptions = {}) => {
        asked.push(path);
        if (path === "/v1/motorways/{road}/weather") signals.push(o.signal);
        const read = () => real.get(path as never, params as never, o);
        // the page's conditions answer only when the test lets them
        return path === "/v1/motorways/{road}/conditions" ? conditionsHeld.then(read) : read();
      }) as ApiCache["get"],
    };
    const r = fetchMotorwayPageStreamed("de", "A3", cache, { timeoutMs: 2000, pages });
    await new Promise((done) => setTimeout(done, 20));
    for (const card of ["/v1/motorways/{road}/weather", "/v1/motorways/{road}/places", "/v1/motorways/{road}/charging", "/v1/motorways/{road}/speed-cameras", "/v1/motorways/{road}/timeline", "/v1/lorry-rules/outlook"]) expect(asked, card).toContain(card);
    answer();
    const a = await r;
    expect(a.kind).toBe("stream");
    if (a.kind === "stream") expect((await a.page).kind).toBe("page");
    expect(signals).toHaveLength(1);
    expect(signals[0]?.aborted).toBe(false);
  });

  it("an address that turns out no road gives its card reads up (their signal aborts)", async () => {
    const m = createApiMock({ respond: { listMotorways: () => ok(motorways()), getMotorwayConditions: () => problem(404, "not-found") } });
    mocks.push(m);
    const real = createApiCache({ baseUrl: API_BASE, fetchImpl: m.fetch, env: {} });
    const signals: (AbortSignal | undefined)[] = [];
    const cache: ApiCache = {
      ...real,
      get: ((path: string, params: Record<string, unknown> | undefined, o: CachedReadOptions = {}) => {
        if (path === "/v1/motorways/{road}/weather") signals.push(o.signal);
        return real.get(path as never, params as never, o);
      }) as ApiCache["get"],
    };
    const a = await fetchMotorwayPageStreamed("de", "A999", cache, { timeoutMs: 2000 });
    expect(a.kind).toBe("not-found");
    expect(signals).toHaveLength(1);
    expect(signals[0]?.aborted).toBe(true);
  });

  it("the conditions and the junctions, which decide the page, start before a card read queued ahead of them (the first lane)", async () => {
    const limiter = createApiLimiter(4);
    const held = await Promise.all([1, 2, 3, 4].map(() => limiter.acquire("first", 5_000)));
    const asked: string[] = [];
    const other = createApiMock();
    mocks.push(other);
    const cards = createApiCache({ baseUrl: API_BASE, fetchImpl: (u, init) => (asked.push(new URL(u).pathname), other.fetch(u, init)), env: {}, limiter });
    const card = cards.get("/v1/weather-risk", { at: "50.00000,8.00000" }, { timeoutMs: 1_500 });
    const exit = exitPage({ limiter, asked });
    await new Promise((r) => setTimeout(r, 20));
    expect(asked).toEqual([]);
    for (const release of held) release!();
    const { r } = await exit;
    await card;
    expect(r.state).toBe("current");
    expect(asked.slice(0, 2).sort()).toEqual(["/v1/motorways", "/v1/motorways/A3/conditions"]);
    expect(asked[2]).toBe("/v1/weather-risk");
  });
});

// prod 2026-12-15 (the owner's phone, /en/autobahn/a44): the closures, jams and warnings cards said "1 entry", listed
// none and sent the rest to "your AI assistant". The site answers in full: every card's count is the rows it lists, and
// every row the API holds is listed (the card pager folds the long lists; this render, unpaged, holds every row)
describe("every card lists every row it counts", () => {
  it("review of #200: no copy left that counts rows a card does not list or sends the reader to an assistant", () => {
    const gone: readonly (readonly string[])[] = [["mw", "page", "more"], ["mw", "planned", "more"], ["mw", "parking", "cap"], ["mw", "parking", "osmCap"], ["mw", "charging", "cap"], ["mw", "messages", "more"], ["mw", "detours", "moreBw"], ["state", "akd", "more"]];
    const at = (o: unknown, path: readonly string[]): unknown => path.reduce<unknown>((x, k) => (typeof x === "object" && x !== null ? (x as Record<string, unknown>)[k] : undefined), o);
    for (const [lang, copy] of Object.entries(BLOCKS_COPY)) {
      for (const path of gone) expect(at(copy, path), `${lang} ${path.join(".")}`).toBeUndefined();
      expect(copy.place.parking.noLive, lang).not.toMatch(/assist|асист|ассист|asystent|asisten|βοηθ|asszisztens|asistan/iu);
    }
    expect(Object.keys(BLOCKS_COPY)).toHaveLength(22);
  });

  type Rows = Record<string, unknown>[];
  const times = (rows: Rows, n: number, key: string): Rows => Array.from({ length: n }, (_, k) => ({ ...rows[k % rows.length], [key]: `${key}-${String(k)}` }));
  const countOf = (html: string, kind: string): number => Number(new RegExp(`id="mwk-${kind}"[^>]*>[\\s\\S]*?<data class="mwk__n" value="(\\d+)"`, "u").exec(html)?.[1] ?? NaN);
  const lisOf = (html: string, kind: string): number => all(html, `#mwk-${kind} li`).length;
  // the conditions over three pages of the API's largest page: 230 situations, the road-wide counts the whole road's
  const situations = (): Rows => {
    const s = conditions().data.situations;
    return times(s, 230, "id");
  };
  const condPage = (url: URL): MockReply => {
    const e = conditions();
    const from = Number(url.searchParams.get("cursor") ?? "0");
    const limit = Number(url.searchParams.get("limit") ?? "20");
    const xs = situations();
    e.data.situations = xs.slice(from, from + limit);
    const next = from + limit < xs.length ? String(from + limit) : null;
    e.meta = { ...e.meta, page: { limit, hasMore: next !== null, nextCursor: next } };
    return ok(e);
  };
  const ex = (id: string) => exampleOf<{ data: unknown; meta: Record<string, unknown> }>(id);
  const many = (id: string, f: (d: Record<string, unknown>) => Record<string, unknown>) => () => {
    const e = ex(id);
    return ok({ ...e, data: f(e.data as Record<string, unknown>) });
  };

  it("web 0.12.11: the road page asks one read of 0.12.8's size, each card counting the rows it lists and linking its whole list", async () => {
    const { m, r } = await page("en", { respond: { getMotorwayConditions: condPage } });
    const html = htmlOf(r);
    const asked = m.calls.filter((c) => c.operationId === "getMotorwayConditions").map((c) => [c.url.searchParams.get("limit"), c.url.searchParams.get("cursor")]);
    expect(asked).toEqual([["20", null]]);
    let listed = 0;
    for (const kind of ["closures", "jams", "warnings", "roadworks"]) {
      if (!html.includes(`id="mwk-${kind}"`)) continue;
      // a card with no row of the read writes no count (the whole list may hold some)
      const n = Number(first(html, `#mwk-${kind} .mwk__n`)?.attrs["value"] ?? "0");
      expect(n, kind).toBe(lisOf(html, kind));
      listed += n;
      // the read was cut: the card links its whole list, a page that reads it (`?<card>=99`), never a "none"
      expect(first(html, `#mwk-${kind}`)?.attrs["class"], kind).toContain(CUT_CARD_CLASS);
      expect(first(html, `#mwk-${kind} .mwk__all a`)?.attrs["href"], kind).toBe(`?${kind}=99`);
      expect(first(html, `#mwk-${kind} .motorway__none`), kind).toBeNull();
    }
    expect(listed).toBe(20);
    expect(html).not.toContain("names them all");
  });

  it("the whole list (a card's `?<card>=N`) holds every situation of every page, each card counting its rows, and links nothing further", async () => {
    const { m, cache } = cacheOf({ respond: { getMotorwayConditions: condPage } });
    const r = await fetchMotorwayPageFromApi("en", "A3", cache, { pages: MOTORWAY_PAGER_PAGES_MAX }, () => NOW);
    const html = htmlOf(r);
    // three reads of the API's largest page, page after page by its cursor
    const asked = m.calls.filter((c) => c.operationId === "getMotorwayConditions").map((c) => [c.url.searchParams.get("limit"), c.url.searchParams.get("cursor")]);
    expect(asked).toEqual([["100", null], ["100", "100"], ["100", "200"]]);
    let listed = 0;
    for (const kind of ["closures", "jams", "warnings", "roadworks"]) {
      if (!html.includes(`id="mwk-${kind}"`)) continue;
      const n = Number.isNaN(countOf(html, kind)) ? 0 : countOf(html, kind);
      expect(n, kind).toBe(lisOf(html, kind));
      listed += n;
    }
    expect(listed).toBe(230);
    expect(html).not.toContain(CUT_CARD_CLASS);
    expect(first(html, ".mwk__all")).toBeNull();
  });

  it("a road or an exit page reads the whole list only for a card's `?<card>=N` or a search", () => {
    expect(wholeListOf(null, null)).toBe(1);
    expect(wholeListOf(null, "")).toBe(1);
    expect(wholeListOf({ kind: "jams", pages: 2 }, null)).toBe(MOTORWAY_PAGER_PAGES_MAX);
    expect(wholeListOf(null, "Köln")).toBe(MOTORWAY_PAGER_PAGES_MAX);
  });

  it("a card under a road-wide count beyond its rows (a stretch's, a position's) counts the rows it lists", () => {
    const base = conditions();
    const d = base.data as { situations: Record<string, unknown>[]; roadWide: Record<string, number> };
    const closure = d.situations.find((x) => x["kind"] === "closure") ?? d.situations[0]!;
    d.situations = [{ ...closure, kind: "closure", autobahnList: "closure" }];
    d.roadWide = { closures: 5, jams: 4, warnings: 3, roadworks: 2 };
    const html = htmlOf(renderMotorwayPage("en", "A3", { cond: blockOf(base), list: blockOf(motorways()), timeline: null, crossings: null, weather: null, roadWeather: null, places: null }, undefined, NOW));
    expect(countOf(html, "closures")).toBe(1);
    expect(all(html, "#mwk-closures li")).toHaveLength(1);
    expect(first(html, ".motorway__more")).toBeNull();
    // the warnings card stands only with a row of its own
    expect(html).not.toContain('id="mwk-warnings"');
  });

  it("parking (its sites and OpenStreetMap's car parks), charging and speed list every row they count", async () => {
    const { r } = await page("de", {
      respond: {
        listMotorwayParking: () => {
          const e = ex("listMotorwayParking");
          return ok({ ...e, data: times(e.data as Rows, 70, "id").map((x) => ({ ...x, termsRequired: false, sourceFamily: "autobahn" })) });
        },
        listMotorwayCarParks: many("listMotorwayCarParks", (d) => ({ ...d, carParks: times(d["carParks"] as Rows, 60, "id") })),
        listMotorwayCharging: many("listMotorwayCharging", (d) => ({ ...d, sites: times(d["sites"] as Rows, 55, "siteId") })),
        listMotorwaySpeedCameras: many("listMotorwaySpeedCameras", (d) => ({ ...d, official: [], officialTotal: 0, osm: times(d["osm"] as Rows, 33, "id"), osmTotal: 33 })),
      },
    });
    const html = htmlOf(r);
    expect(countOf(html, "parking")).toBe(70 + 60);
    expect(all(html, "#mwk-parking li")).toHaveLength(130);
    expect(all(html, "#mwk-parking .pcard__osm li")).toHaveLength(60);
    expect(countOf(html, "charging")).toBe(55);
    expect(all(html, "#mwk-charging li")).toHaveLength(55);
    expect(countOf(html, "speed")).toBe(33);
    expect(lisOf(html, "speed")).toBe(33);
    // no "Gezeigt: n von m" line (the retired parking, OSM and charging caps)
    expect(html).not.toMatch(/Gezeigt: \d+ von \d+/u);
  });
});

/**
 * viafrei-api#111 K3 (owner, option a): the pages a visitor sees WITHOUT the SID acceptance are unchanged by the API's
 * withholding (2.17.2, #497: no `accept_terms`, the SID family's sites carry `occupancy: null` and `termsRequired: true`).
 *
 * The recorded `listMotorwayParking` answer (and the exit page's `listParkingOptions`) holds NO SID site: every row is
 * `termsRequired: false` from a non-SID family. So the API's withholding is the identity on it, and the page it writes is
 * the generated golden byte for byte. That alone proves nothing about a SID site, so the second half adds one, and holds
 * the page to depend on `termsRequired` alone: a withheld site (`occupancy: null`) writes the same bytes as the same site
 * still carrying a reading, in every site language. No figure of a site behind the terms can reach the page, so the
 * API withholding it changes no byte; and the gate is there (the page differs from one without the site).
 */
describe("api#111 K3: a page without the SID acceptance is unchanged by the API's withholding", () => {
  type Rows = Record<string, unknown>[];
  const SID_FAMILY = /sid/iu;
  const isSid = (x: Record<string, unknown>): boolean => (typeof x["sourceFamily"] === "string" && SID_FAMILY.test(x["sourceFamily"])) || x["termsRequired"] === true;
  /** The API's rule without `accept_terms`: a SID site keeps its row and loses its figure. */
  const withheld = (body: { data: unknown }): { data: unknown } => ({ ...body, data: (body.data as Rows).map((x) => (isSid(x) ? { ...x, occupancy: null, termsRequired: true } : x)) });
  const recorded = (id: string): { data: unknown; meta: Record<string, unknown> } => {
    const s = snapshotOf(id);
    if (s === undefined) throw new Error(`no recorded ${id}`);
    return structuredClone(s);
  };
  const OPS = ["listMotorwayParking", "listParkingOptions"] as const;
  const respondWith = (f: (id: (typeof OPS)[number]) => { data: unknown }) => Object.fromEntries(OPS.map((id) => [id, () => ok(f(id))]));
  const golden = readFileSync(new URL("./__golden__/motorway-page-13.tsv", import.meta.url), "utf8").split("\n").filter((l) => l !== "");

  it("the recorded parking answers carry no SID site, so the withheld form is the recorded one", () => {
    for (const id of OPS) {
      const rows = recorded(id).data as Rows;
      expect(rows.length, id).toBeGreaterThan(0);
      expect(rows.filter(isSid), id).toEqual([]);
      expect(withheld(recorded(id)), id).toEqual(recorded(id));
    }
  });

  it("de and en: the road and exit pages from the withheld answers are the generated golden, byte for byte", async () => {
    const lines: string[] = [];
    for (const lang of ["de", "en"] as const) {
      const respond = respondWith((id) => withheld(recorded(id)));
      const { r } = await page(lang, { offered: PROPOSED, respond });
      lines.push(`${lang}\t${htmlOf(r).replace(/\n/gu, "\\n")}`);
      const e = await page(lang, { offered: PROPOSED, respond }, "exit-115-passau-nord");
      lines.push(`${lang}\texit\t${htmlOf(e.r).replace(/\n/gu, "\\n")}`);
    }
    expect(golden).toHaveLength(4);
    expect(lines).toEqual(golden);
  });

  it.each([...LANGS])("%s: the road and exit pages from the withheld answers are the recorded answers' pages, byte for byte", async (lang: Lang) => {
    for (const segment of [undefined, "exit-115-passau-nord"]) {
      const before = htmlOf((await page(lang, { offered: PROPOSED }, segment)).r);
      const after = htmlOf((await page(lang, { offered: PROPOSED, respond: respondWith((id) => withheld(recorded(id))) }, segment)).r);
      expect(after, `${lang} ${segment ?? "road"}`).toBe(before);
    }
  });

  it.each([...LANGS])("%s: a withheld SID site stands as a site with no reading, behind its gate", async (lang: Lang) => {
    const base = recorded("listMotorwayParking");
    const rows = base.data as Rows;
    const truck = rows.find((x) => x["kind"] === "truck") ?? rows[0];
    const reading = rows.map((x) => x["occupancy"]).find((o) => o !== null && typeof o === "object");
    expect(truck).toBeDefined();
    expect(reading).toBeDefined();
    const sid = { ...truck, id: "sid:4711", name: "Rastanlage Sidfeld", kind: "truck", sourceFamily: "toll_collect_sid" };
    const body = (x: Record<string, unknown>) => ({ ...base, data: [...rows, x] });
    const htmlWith = async (b: { data: unknown } | null) => htmlOf((await page(lang, { offered: PROPOSED, ...(b === null ? {} : { respond: { listMotorwayParking: () => ok(b) } }) })).r);
    // the card writes a site's row as mw-pk<its index in the answer>: the added site is the last one
    const rowOf = (html: string): string => html.match(new RegExp(`<li id="mw-pk${String(rows.length)}"[^>]*>(?:(?!</li>).)*</li>`, "su"))?.[0] ?? "";
    // the API's answer without accept_terms: the site's reading is withheld, whatever the store held
    const withheldPage = await htmlWith(withheld(body({ ...sid, occupancy: reading, termsRequired: false })));
    const plainPage = await htmlWith(body({ ...sid, occupancy: null, termsRequired: false }));
    expect(rowOf(withheldPage), lang).not.toBe("");
    expect(rowOf(withheldPage), lang).toBe(rowOf(plainPage));
    // the gate names the withheld site; a page without the site has neither
    expect(withheldPage).toContain('data-sid-ids="sid:4711"');
    expect(all(plainPage, ".sid-gate")).toHaveLength(0);
    expect(rowOf(await htmlWith(null))).toBe("");
  });

  it.each([...LANGS])("%s: a site behind the terms writes no figure even when the answer carries one", async (lang: Lang) => {
    const base = recorded("listMotorwayParking");
    const rows = base.data as Rows;
    const truck = rows.find((x) => x["kind"] === "truck") ?? rows[0];
    const reading = rows.map((x) => x["occupancy"]).find((o) => o !== null && typeof o === "object");
    expect(reading).toBeDefined();
    const sid = { ...truck, id: "sid:4711", name: "Rastanlage Sidfeld", kind: "truck", sourceFamily: "toll_collect_sid" };
    const htmlWith = async (x: Record<string, unknown>) =>
      htmlOf((await page(lang, { offered: PROPOSED, respond: { listMotorwayParking: () => ok({ ...base, data: [...rows, x] }) } })).r);
    // the whole page, so the row, its chips and the card's count all hold: the figure the terms gate never reaches it
    const leaked = await htmlWith({ ...sid, occupancy: reading, termsRequired: true });
    expect(leaked, lang).toBe(await htmlWith({ ...sid, occupancy: null, termsRequired: true }));
    // the same reading on a site no terms gate is written, so the comparison above is about a figure the card would show
    expect(await htmlWith({ ...sid, occupancy: reading, termsRequired: false }), lang).not.toBe(await htmlWith({ ...sid, occupancy: null, termsRequired: false }));
  });
});

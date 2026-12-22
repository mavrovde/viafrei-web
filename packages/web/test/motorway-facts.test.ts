/**
 * Four facts the motorway page of 0.11.7 stated and the page from viafrei-api states again: the measured traffic
 * state, the operator's detour recommendations, a jam's trend and history, and the longest stretch without a fast
 * charger. Rendered from the RECORDED conditions of the A3 and SYNTHETIC junctions, on the API mock.
 */
import { afterEach, describe, expect, it } from "vitest";
import { all, first, text } from "@viafrei/design/testing";
import { createApiCache } from "../src/api/cache.js";
import type { BlockRead } from "../src/blocks/common.js";
import { renderPlaceCards, type PlaceCardReads } from "../src/blocks/place-cards.js";
import { fetchMotorwayPageFromApi } from "../src/blocks/motorway-page.js";
import { jamHtml } from "../src/blocks/motorway-jam.js";
import { measuredFamilies, measuredHtml, measuredOf } from "../src/blocks/motorway-measured.js";
import { LIVE_LANGS, type Lang } from "../src/site/pages.js";
import { API_BASE, createApiMock, problem, snapshotOf, type ApiMock, type MockReply } from "./api-mock.js";

type Json = Record<string, unknown>;
type Env = { data: Json & { situations: Json[]; motorway: Json & { events: Json[]; measured: Json | null }; roadStatus: Json }; meta: Json & { generatedAt: string; attribution: Json[] } };
const recorded = (): Env => structuredClone(snapshotOf<Env>("getMotorwayConditions")!);
const NOW = new Date(recorded().meta.generatedAt);
const EXITS = [
  { id: "lcl:118", number: "118", name: "Pocking", kind: "junction", state: "09", lat: 48.4, lon: 13.3, km: 0, order: 1 },
  { id: "lcl:115", number: "115", name: "Passau-Nord", kind: "junction", state: "09", lat: 48.6, lon: 13.4, km: 30, order: 2 },
  { id: "lcl:110", number: "110", name: "Deggendorf", kind: "interchange", state: "09", lat: 48.79, lon: 12.98, km: 80, order: 3 },
  { id: "lcl:47", number: "47", name: "Wiesbaden", kind: "interchange", state: "06", lat: 50.03, lon: 8.32, km: 500, order: 4 },
  { id: "lcl:1", number: "1", name: "Elten", kind: "junction", state: "05", lat: 51.86, lon: 6.16, km: 770, order: 5 },
];
const ok = (body: unknown): MockReply => ({ status: 200, body });
const motorways = (): unknown => {
  const s = snapshotOf<{ data: Json[]; meta: unknown }>("listMotorways")!;
  return { ...s, data: [{ ...s.data[0], road: "A3", name: "A3", exits: EXITS }] };
};
let mocks: ApiMock[] = [];
afterEach(() => {
  for (const m of mocks) m.assertClean();
  mocks = [];
});
/** The A3's page (an exit's with `segment`) over the conditions `edit` changed, and the paths it read. */
async function pageOf(lang: Lang, edit: (e: Env) => void = () => undefined, o: { readonly segment?: string; readonly respond?: Readonly<Record<string, (url: URL) => MockReply>> } = {}): Promise<{ readonly html: string; readonly asked: readonly string[] }> {
  const e = recorded();
  edit(e);
  const m = createApiMock({ respond: { listMotorways: () => ok(motorways()), getMotorwayConditions: () => ok(e), ...o.respond } });
  mocks.push(m);
  const r = await fetchMotorwayPageFromApi(lang, "A3", createApiCache({ baseUrl: API_BASE, fetchImpl: m.fetch, env: {} }), o.segment === undefined ? {} : { segment: o.segment, indexed: true }, () => NOW);
  if (r.kind !== "page") throw new Error(`no page: ${r.kind}`);
  return { html: r.html, asked: m.calls.map((c) => c.operationId) };
}
const texts = (html: string, sel: string): readonly string[] => all(html, sel).map(text);

describe("the measured traffic state", () => {
  it("stands under the live counts with its sites, levels, places and its own time, credited, with no read of its own", async () => {
    const { html, asked } = await pageOf("de");
    expect(texts(html, ".motorway__measured")).toEqual([
      "Verkehrslage an 127 Messstellen (NRW, Stand 19:37): 4 Stillstand, 2 zähfließend, 7 dicht, 114 frei; Stillstand oder zähfließend bei Bonn/Siegburg, Köln-Dellbrück, Köln-Ost; davon 10 ohne aktuellen Querschnittswert, nach dem langsamsten Fahrstreifen gezählt.",
    ]);
    expect(html.indexOf("motorway__counts")).toBeLessThan(html.indexOf("motorway__measured"));
    expect(html.indexOf("motorway__measured")).toBeLessThan(html.indexOf('id="mw-lists"'));
    expect(text(first(html, "#mw-sources")!)).toContain("Verkehrslage Nordrhein-Westfalen");
    expect(asked.filter((x) => x === "getMotorwayConditions")).toHaveLength(1);
  });

  it("says nothing, and credits nothing, on a road nobody measured", async () => {
    const { html } = await pageOf("de", (e) => void (e.data.motorway.measured = null));
    expect(html).not.toContain("motorway__measured");
    expect(text(first(html, "#mw-sources")!)).not.toContain("Verkehrslage Nordrhein-Westfalen");
  });

  it("leaves out a level with no site but the free one, and reads a reading without its time or a count as none", () => {
    const m = { sites: 1, standstill: 0, slow: 0, heavy: 0, free: 1, laneSites: 0, measuredAt: "2026-12-01T18:37:28Z", slowNear: [] };
    const of = (x: Json): ReturnType<typeof measuredOf> => measuredOf({ motorway: { measured: { ...m, ...x } } });
    expect(texts(measuredHtml("de", of({}), NOW), "p")).toEqual(["Verkehrslage an 1 Messstelle (NRW, Stand 19:37): 1 frei."]);
    expect(measuredFamilies(of({}))).toEqual(["los_nrw", "los_nrw_sites"]);
    expect(measuredFamilies(of({ laneSites: 1 }))).toEqual(["los_nrw_lanes", "los_nrw_lane_sites"]);
    for (const bad of [{ measuredAt: null }, { sites: 0 }, { free: null }, { standstill: "4" }]) expect(of(bad)).toBeNull();
    expect(measuredOf({ motorway: null })).toBeNull();
  });

  it("is said in every language, the places marked as names", () => {
    for (const lang of LIVE_LANGS) {
      const html = measuredHtml(lang, measuredOf(recorded().data), NOW);
      expect(texts(html, "p")[0], lang).toMatch(/127[\s\S]*114/u);
      expect(html, lang).toContain('<span translate="no">Köln-Ost</span>');
    }
  });
});

describe("the operator's switched strategies", () => {
  const BAB = { family: "routing_bab", domain: "roads", publisher: "Strategisches Routing", text: "Strategisches Routing: Die Autobahn GmbH", licence: "Open Data", licenceUrl: "", shareAlike: false, shareAlikeOffer: null, termsUrl: null, sourceUrl: null };
  const row = (x: Json = {}): Json => ({ road: "A3", sourceFamily: "routing_bab", id: "bab#1", kind: "detour", via: "A45", words: "Umleitung über die A45", title: null, titleEnglish: null, wordsEnglish: null, from: "Seligenstädter Dreieck", to: "Gambacher Kreuz", since: "2026-12-01T17:00:00Z", until: "2026-12-01T22:00:00Z", ...x });
  const withRows = (rows: readonly Json[], notCurrent: readonly Json[] = []) => (e: Env): void => {
    e.data.roadStatus["guidance"] = rows;
    e.data.roadStatus["guidanceNotCurrent"] = notCurrent;
    e.meta.attribution.push(BAB);
  };
  /** The detours card, in the grid or as a chip of the quiet line. */
  const card = (html: string): string => /<(section|details)[^>]*id="mwk-detours"[\s\S]*?(?=<(?:section|details) class="(?:pcard mwk|mwk mwk-chip)|$)/u.exec(html)?.[0] ?? "";

  it("stand in the detours card as the operator's own recommendation, credited there, with no read of their own", async () => {
    const { html, asked } = await pageOf("de", withRows([row()]));
    expect(texts(html, "#mwk-detours .motorway__detours li")).toEqual([
      "geschaltet bis 23:00 · bei Seligenstädter Dreieck – Gambacher Kreuz · empfohlen über A45 · „Umleitung über die A45“. Empfehlung der Autobahn GmbH, keine Routenempfehlung von ViaFrei.",
    ]);
    const c = card(html);
    expect(c).toContain("Umleitungsempfehlungen der Autobahn GmbH (strategisches Routing)");
    expect(c).toContain("Strategisches Routing: Die Autobahn GmbH");
    expect(c).toContain("Location Code List");
    expect(asked).not.toContain("listMotorwayPlans");
  });

  it("carry the publisher's German on the German page alone, and its own English on the English one", async () => {
    const guidance = row({ kind: "guidance", title: "Stau am Kreuz", words: "Bitte weiträumig ausweichen", titleEnglish: "Congestion ahead", until: null });
    const en = card((await pageOf("en", withRows([guidance]))).html);
    expect(en).toContain("Traffic guidance by the Autobahn GmbH");
    expect(en).toContain("Congestion ahead");
    expect(en).toContain("switched on</strong>");
    expect(en).not.toContain("weiträumig");
    expect(en).toContain("German page");
    const fr = card((await pageOf("fr", withRows([guidance, row()]))).html);
    for (const no of ["Stau am Kreuz", "Congestion ahead", "Umleitung über"]) expect(fr).not.toContain(no);
    expect(fr).toContain("Gambacher Kreuz");
  });

  it("an ended strategy is not shown; a source not current is said with its last check", async () => {
    expect(card((await pageOf("de", withRows([row({ until: "2026-12-01T18:00:00Z" })]))).html)).not.toContain("strategisches Routing");
    const stale = card((await pageOf("de", withRows([], [{ sourceFamily: "routing_bab", lastChecked: "2026-12-01T10:00:00Z" }]))).html);
    expect(stale).toContain("ist nicht aktuell (Stand 11:00)");
    expect(stale).not.toContain("motorway__detours");
  });

  it("stand without the along read, never on an exit's page, and fold past the first page", async () => {
    const respond = { listMotorwayAlong: () => problem(503, "unavailable") };
    expect(texts((await pageOf("de", withRows([row()]), { respond })).html, "#mwk-detours .motorway__detours li")).toHaveLength(1);
    expect((await pageOf("de", withRows([row()]), { segment: "exit-115-passau-nord" })).html).not.toContain("strategisches Routing");
    const many = card((await pageOf("de", withRows(Array.from({ length: 30 }, (_, i) => row({ id: String(i) }))))).html);
    expect(many.slice(many.indexOf("motorway__detours"))).toContain("pcard__rest");
  });

  it("stand in a place's motorway card, each naming its motorway, from the nearby read", () => {
    const near = snapshotOf<{ data: Json; meta: { attribution: Json[] } }>("listNearby")!;
    const notRead = [{ sourceFamily: "roadworks_akd", lastChecked: "2026-12-01T10:00:00Z" }];
    const mw = (road: string, strategies: readonly Json[]): Json => ({ road, sourceFamily: "bast_lcl", junction: { code: 1, number: "1", name: "Probeort", location: { lat: 50, lon: 8 }, distanceM: 900 }, plans: { road, strategies, plans: [], morePlans: 0, sourcesNotRead: notRead } });
    const of = (stale: boolean): string => {
      const nearby = { data: { ...near.data, motorways: [mw("A3", [row()]), mw("A45", [])] }, meta: { ...near.meta, notesByFamily: {}, attribution: [...near.meta.attribution, BAB] }, heldMs: 0, stale } as unknown as BlockRead;
      return renderPlaceCards("de", { roads: null, weather: null, parking: null, lorry: null, charging: null, nearby, stops: null, speed: null, bays: null } as unknown as PlaceCardReads, { slug: null, label: "Probeort", now: NOW });
    };
    const html = of(false);
    const li = texts(html, "#pcard-motorways .motorway__detours li");
    expect(li).toHaveLength(1);
    expect(li[0]).toMatch(/^A3 · geschaltet bis 23:00/u);
    expect(html).toContain("Strategisches Routing: Die Autobahn GmbH");
    // the plans' own source is no strategy source: its last check is not said as one
    expect(html).not.toContain("strategisches Routing) ist nicht aktuell");
    expect(of(true)).not.toContain("geschaltet bis");
  });
});

describe("a jam's trend and history", () => {
  it("stand on the operator's jam rows of the page, joined by the site id, and on no other publisher's", async () => {
    const { html } = await pageOf("de");
    const lines = texts(html, "#mwk-jams .motorway__jam");
    expect(lines).toHaveLength(5);
    expect(lines[0]).toBe("wächst (vor 29 Min.: ca. 1,7 km) · für Dienstag 19–20 Uhr ungewöhnlich (Stau in 0 von 5 Wochen)");
    expect(lines[2]).toBe("für Dienstag 19–20 Uhr ungewöhnlich (Stau in 0 von 5 Wochen) · Staus an dieser Stelle lösten sich werktags meist innerhalb von 1–3 Std. auf (13 Fälle in 8 Wochen)");
    expect(all(html, "#mwk-jams li").length).toBeGreaterThan(lines.length);
    expect(texts(html, ".motorway__jam")).toHaveLength(5);
  });

  it("says nothing of a jam whose detail the answer does not carry", async () => {
    const { html } = await pageOf("de", (e) => {
      for (const x of e.data.motorway.events) x["jam"] = null;
    });
    expect(html).not.toContain("motorway__jam\"");
  });

  it("reads each part on its own: a delay in minutes, one length of hours, the weekend; a malformed part is left out", () => {
    const at = new Date("2026-12-01T18:45:00Z");
    const line = (jam: Json, lang: Lang = "de"): string | undefined => texts(jamHtml(lang, jam, at), "span")[0];
    expect(line({ trend: { direction: "shrinking", metric: "delay", earlier: 600, earlierAt: "2026-12-01T18:25:00Z" } })).toMatch(/\+10 min/u);
    expect(line({ howLong: { cases: 9, fromHours: 2, toHours: 2, dayKind: "weekend", weeks: 8 } })).toMatch(/2[\s\S]*9[\s\S]*8/u);
    expect(line({ usual: { verdict: "usual", weeks: 5, jamWeeks: 4, weekday: 7, hour: 23 } })).toMatch(/Sonntag[\s\S]*23[\s\S]*00/u);
    expect(jamHtml("de", { trend: { direction: "sideways", metric: "length", earlier: 1, earlierAt: "2026-12-01T18:25:00Z" }, usual: { verdict: "usual", weekday: 9 }, howLong: null }, at)).toBe("");
    for (const lang of LIVE_LANGS) expect(line({ usual: { verdict: "unusual", weeks: 5, jamWeeks: 0, weekday: 2, hour: 19 } }, lang), lang).toMatch(/19[\s\S]*20/u);
  });
});

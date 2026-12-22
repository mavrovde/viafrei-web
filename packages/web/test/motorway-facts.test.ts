/**
 * Four facts the motorway page of 0.11.7 stated and the page from viafrei-api states again: the measured traffic
 * state, the operator's detour recommendations, a jam's trend and history, and the longest stretch without a fast
 * charger. Rendered from the RECORDED conditions of the A3 and SYNTHETIC junctions, on the API mock.
 */
import { afterEach, describe, expect, it } from "vitest";
import { all, first, text } from "@viafrei/design/testing";
import { createApiCache } from "../src/api/cache.js";
import { fetchMotorwayPageFromApi } from "../src/blocks/motorway-page.js";
import { measuredFamilies, measuredHtml, measuredOf } from "../src/blocks/motorway-measured.js";
import { LIVE_LANGS, type Lang } from "../src/site/pages.js";
import { API_BASE, createApiMock, snapshotOf, type ApiMock, type MockReply } from "./api-mock.js";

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

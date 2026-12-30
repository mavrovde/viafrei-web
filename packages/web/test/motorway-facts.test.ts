/**
 * Four facts the motorway page of 0.11.7 stated and the page from viafrei-api states again: the measured traffic
 * state, the operator's detour recommendations, a jam's trend and history, and the longest stretch without a fast
 * charger. Rendered from the RECORDED conditions of the A3 and SYNTHETIC junctions, on the API mock.
 */
import { afterEach, describe, expect, it } from "vitest";
import { all, first, text } from "@viafrei/design/testing";
import { createApiCache } from "../src/api/cache.js";
import type { BlockRead } from "../src/blocks/common.js";
import { NO_CHARGING_FILTER, type ChargingFilter } from "../src/blocks/charging-filter-bar.js";
import { chargingCard } from "../src/features/motorway/charging.js";
import { renderPlaceCards } from "../src/features/place/set.js";
import type { PlaceCardReads } from "../src/features/place/reads.js";
import { fetchMotorwayPageFromApi } from "../src/features/motorway/read.js";
import { CHARGING_SITES_MAX, chargingGapHtml, longestGapOf } from "../src/blocks/motorway-charging-gap.js";
import { jamHtml } from "../src/blocks/motorway-jam.js";
import { strategiesHtml, strategiesOf } from "../src/blocks/motorway-strategies.js";
import { measuredHtml, measuredOf } from "../src/blocks/motorway-measured.js";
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
  const r = await fetchMotorwayPageFromApi(lang, "A3", createApiCache({ baseUrl: API_BASE, fetchImpl: m.fetch, env: {} }), o.segment === undefined ? {} : { segment: o.segment, verdict: { road: "A3", slug: o.segment } }, () => NOW);
  if (r.kind !== "page") throw new Error(`no page: ${r.kind}`);
  return { html: r.html, asked: m.calls.map((c) => c.operationId) };
}
const texts = (html: string, sel: string): readonly string[] => all(html, sel).map(text);

describe("the measured traffic state", () => {
  it("stands under the live counts with its sites, levels, places and its own time, credited, with no read of its own", async () => {
    const { html, asked } = await pageOf("de");
    expect(texts(html, "#mw-measured")).toEqual([
      "Verkehrslage an 127 Messstellen (NRW, Stand 19:37): 4 Stillstand, 2 zähfließend, 7 dicht, 114 frei; Stillstand oder zähfließend bei Bonn/Siegburg, Köln-Dellbrück, Köln-Ost; davon 10 ohne aktuellen Querschnittswert, nach dem langsamsten Fahrstreifen gezählt.",
    ]);
    expect(html.indexOf("motorway__counts")).toBeLessThan(html.indexOf("mw-measured"));
    expect(html.indexOf("mw-measured")).toBeLessThan(html.indexOf('id="mw-lists"'));
    expect(text(first(html, "#mw-sources")!)).toContain("Verkehrslage Nordrhein-Westfalen");
    expect(asked.filter((x) => x === "getMotorwayConditions")).toHaveLength(1);
  });

  it("is credited to every source the answer names for it, and to no other: a lane reading's site register too", async () => {
    const named = async (families: readonly string[]): Promise<readonly string[]> => {
      const { html } = await pageOf("de", (e) => {
        const row = e.meta.attribution.find((x) => x["family"] === "los_nrw")!;
        e.meta.attribution = [...e.meta.attribution.filter((x) => !String(x["family"]).startsWith("los_nrw")), ...families.map((family) => ({ ...row, family, text: `Nennung ${family}.` }))];
        e.data.motorway.measured!["laneSites"] = e.data.motorway.measured!["sites"];
      });
      return [...new Set(text(first(html, "#mw-sources")!).match(/Nennung \w+/gu) ?? [])];
    };
    expect(await named(["los_nrw_lanes", "los_nrw_lane_sites", "los_nrw_sites"])).toEqual(["Nennung los_nrw_lanes", "Nennung los_nrw_lane_sites", "Nennung los_nrw_sites"]);
    expect(await named(["los_nrw"])).toEqual(["Nennung los_nrw"]);
  });

  it("says nothing, and credits nothing, on a road nobody measured", async () => {
    const { html } = await pageOf("de", (e) => void (e.data.motorway.measured = null));
    expect(html).not.toContain("mw-measured");
    expect(text(first(html, "#mw-sources")!)).not.toContain("Verkehrslage Nordrhein-Westfalen");
  });

  it("leaves out a level with no site but the free one, and reads a reading without its time or a count as none", () => {
    const m = { sites: 1, standstill: 0, slow: 0, heavy: 0, free: 1, laneSites: 0, measuredAt: "2026-12-01T18:37:28Z", slowNear: [] };
    const of = (x: Json): ReturnType<typeof measuredOf> => measuredOf({ motorway: { measured: { ...m, ...x } } });
    expect(texts(measuredHtml("de", of({}), NOW), "p")).toEqual(["Verkehrslage an 1 Messstelle (NRW, Stand 19:37): 1 frei."]);
    for (const bad of [{ measuredAt: null }, { sites: 0 }, { free: null }, { standstill: "4" }]) expect(of(bad)).toBeNull();
    expect(measuredOf({ motorway: null })).toBeNull();
  });

  it("is said in every language, the places marked as names", () => {
    for (const lang of LIVE_LANGS) {
      const html = measuredHtml(lang, measuredOf(recorded().data), NOW);
      expect(texts(html, "p")[0], lang).toMatch(/127[\s\S]*114/u);
      expect(all(html, "span").filter((x) => x.attrs["translate"] === "no").map(text), lang).toContain("Köln-Ost");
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
  /** The rows of the switched strategies in a card: each ends by saying it is no route of ours. */
  const switched = (html: string, sel: string): readonly string[] => texts(html, `${sel} li`).filter((t) => t.endsWith("keine Routenempfehlung von ViaFrei."));
  /** The detours card, in the grid or as a chip of the quiet line. */
  const card = (html: string): string => /<(section|details)[^>]*id="mwk-detours"[\s\S]*?(?=<(?:section|details) class="(?:pcard mwk|mwk mwk-chip)|$)/u.exec(html)?.[0] ?? "";

  it("stand in the detours card as the operator's own recommendation, credited there, with no read of their own", async () => {
    const { html, asked } = await pageOf("de", withRows([row()]));
    expect(switched(html, "#mwk-detours")).toEqual([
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
    expect(stale).toContain('Nicht aktuell: <span translate="no">Strategisches Routing (Autobahn GmbH)</span>, Stand 11:00.');
    expect(stale).not.toContain("geschaltet");
  });

  it("each of the three sources stands under its own publisher, in the head, the line and the note; an unknown one shows nothing", async () => {
    const AUTHORITY = "Niedersächsischen Landesbehörde für Straßenbau und Verkehr";
    const cases = [
      ["routing_bab", "der Autobahn GmbH", "Strategisches Routing (Autobahn GmbH)"],
      ["routing_bayern", "der Autobahn GmbH", "Strategisches Routing Bayern (Autobahn GmbH)"],
      ["routing_dvl_ni", `der ${AUTHORITY}`, "Verkehrsstrategien Niedersachsen (Niedersächsische Landesbehörde für Straßenbau und Verkehr)"],
    ] as const;
    for (const [family, by, name] of cases) {
      const c = card((await pageOf("de", (e) => {
        withRows([row({ sourceFamily: family })])(e);
        e.meta.attribution.push({ ...BAB, family, text: `Nennung ${family}` });
      })).html);
      expect(c, family).toContain(`Umleitungsempfehlungen ${by} (`);
      expect(c, family).toContain(`Empfehlung ${by}, keine`);
      if (family !== "routing_bab") expect(c, family).toContain(`Nennung ${family}`);
      if (family === "routing_dvl_ni") expect(c.slice(c.indexOf("Umleitungsempfehlungen"))).not.toContain("Autobahn GmbH");
      const guided = card((await pageOf("de", withRows([row({ sourceFamily: family, kind: "guidance" })]))).html);
      expect(guided, family).toContain(`Verkehrslenkung ${by} (`);
      expect(card((await pageOf("de", withRows([], [{ sourceFamily: family, lastChecked: "2026-12-01T10:00:00Z" }]))).html), family).toContain(`>${name}<`);
    }
    for (const family of ["routing_neu", "bw_bedarfsumleitungen"]) {
      const none = (await pageOf("de", withRows([row({ sourceFamily: family })], [{ sourceFamily: family, lastChecked: "2026-12-01T10:00:00Z" }]))).html;
      expect(none, family).not.toContain("geschaltet");
      expect(card(none), family).not.toContain("Nicht aktuell");
    }
  });

  it("names the authority, never the Autobahn GmbH, for its strategies in every language", () => {
    const r = { data: {}, meta: { ...recorded().meta, attribution: [], notesByFamily: {} }, heldMs: 0, stale: false } as unknown as BlockRead;
    for (const lang of LIVE_LANGS) {
      for (const kind of ["detour", "guidance"]) {
        const html = strategiesHtml(lang, strategiesOf([row({ sourceFamily: "routing_dvl_ni", kind })], [], NOW), r, NOW, false);
        expect(html.match(/Landesbehörde für Straßenbau und Verkehr/gu), lang).toHaveLength(2);
        expect(html, lang).not.toContain("Autobahn GmbH");
      }
      const old = strategiesHtml(lang, strategiesOf([], [{ sourceFamily: "routing_dvl_ni", lastChecked: "2026-12-01T10:00:00Z" }], NOW), r, NOW, false);
      expect(old, lang).toContain("Verkehrsstrategien Niedersachsen (Niedersächsische Landesbehörde für Straßenbau und Verkehr)");
      expect(old, lang).toMatch(/11[.:]00/u);
    }
  });

  it("one old source beside a current one: the old one is named, its own rows left out, the current one's stand", async () => {
    const old = [{ sourceFamily: "routing_bayern", lastChecked: "2026-12-01T10:00:00Z" }];
    const { html } = await pageOf("de", withRows([row(), row({ sourceFamily: "routing_bayern", id: "by#1", via: "A92" })], old));
    const li = switched(html, "#mwk-detours");
    expect(li).toHaveLength(1);
    expect(li[0]).toContain("A45");
    const c = card(html);
    expect(c).toContain('Nicht aktuell: <span translate="no">Strategisches Routing Bayern (Autobahn GmbH)</span>, Stand 11:00. Empfehlungen dieser Quelle werden hier nicht genannt.');
    expect(c.match(/Nicht aktuell:/gu)).toHaveLength(1);
  });

  it("carry their own source's time, with the along read and without it", async () => {
    const fresh = (e: Env): void => {
      withRows([row()])(e);
      (e.meta["freshness"] as Json[]).push({ family: "routing_bab", dataAsOf: "2026-12-01T17:22:00Z", ageS: 1, staleAfterS: 9000, stale: false, lastCheckedAt: "2026-12-01T17:22:00Z" });
    };
    for (const respond of [{}, { listMotorwayAlong: () => problem(503, "unavailable") }]) {
      const c = card((await pageOf("de", fresh, { respond })).html);
      const head = c.slice(c.indexOf("Umleitungsempfehlungen"), c.indexOf("geschaltet"));
      expect(head).toContain("fresh__t");
      expect(head).toContain("18:22");
    }
  });

  it("stand without the along read, never on an exit's page, and fold past the first page", async () => {
    const respond = { listMotorwayAlong: () => problem(503, "unavailable") };
    expect(switched((await pageOf("de", withRows([row()]), { respond })).html, "#mwk-detours")).toHaveLength(1);
    expect((await pageOf("de", withRows([row()]), { segment: "exit-115-passau-nord" })).html).not.toContain("strategisches Routing");
    const many = card((await pageOf("de", withRows(Array.from({ length: 30 }, (_, i) => row({ id: String(i), until: new Date(Date.UTC(2026, 11, 2, 0, i)).toISOString() }))))).html);
    expect(many.slice(many.indexOf("geschaltet"))).toContain("pcard__rest");
  });

  it("stand in a place's motorway card, each naming its motorway, from the nearby read", () => {
    const near = snapshotOf<{ data: Json; meta: { attribution: Json[] } }>("listNearby")!;
    const notRead = [{ sourceFamily: "roadworks_akd", lastChecked: "2026-12-01T10:00:00Z" }];
    const mw = (road: string, strategies: readonly Json[]): Json => ({ road, sourceFamily: "bast_lcl", junction: { code: 1, number: "1", name: "Probeort", location: { lat: 50, lon: 8 }, distanceM: 900 }, plans: { road, strategies, plans: [], morePlans: 0, sourcesNotRead: notRead } });
    const own = { family: "routing_bab", dataAsOf: "2026-12-01T17:22:00Z", stale: false };
    const of = (stale: boolean, freshness: readonly Json[] = [own]): string => {
      const nearby = { data: { ...near.data, motorways: [mw("A3", [row()]), mw("A45", [])] }, meta: { ...near.meta, freshness: [{ family: "bast_lcl", dataAsOf: "2026-12-01T18:01:00Z", stale: false }, ...freshness], notesByFamily: {}, attribution: [...near.meta.attribution, BAB] }, heldMs: 0, stale } as unknown as BlockRead;
      return renderPlaceCards("de", { roads: null, weather: null, parking: null, lorry: null, charging: null, nearby, stops: null, speed: null, bays: null } as unknown as PlaceCardReads, { slug: null, label: "Probeort", now: NOW });
    };
    const html = of(false);
    const li = switched(html, "#pcard-motorways");
    expect(li).toHaveLength(1);
    expect(li[0]).toMatch(/^A3 · geschaltet bis 23:00/u);
    expect(html).toContain("Strategisches Routing: Die Autobahn GmbH");
    // the plans' own source is no strategy source: its last check is not said as one
    expect(html).not.toContain("Nicht aktuell: ");
    const head = (h: string): string => h.slice(h.indexOf("Umleitungsempfehlungen"), h.indexOf("geschaltet"));
    expect(head(html)).toContain("18:22");
    // its last check stands for a data time the answer does not know; with neither, no time, never another source's
    expect(head(of(false, [{ ...own, dataAsOf: null, lastCheckedAt: "2026-12-01T17:31:00Z" }]))).toContain("18:31");
    for (const none of [[], [{ ...own, dataAsOf: null, lastCheckedAt: null }]]) {
      expect(head(of(false, none))).toContain("Umleitungsempfehlungen");
      expect(head(of(false, none))).not.toContain("fresh");
    }
    expect(of(true)).not.toContain("geschaltet bis");
  });
});

describe("a jam's trend and history", () => {
  it("stand on the operator's jam rows of the page, joined by the site id, and on no other publisher's", async () => {
    const { html } = await pageOf("de");
    const lines = texts(html, "#mwk-jams .pcard__sub");
    expect(lines).toHaveLength(5);
    expect(lines[0]).toBe("wächst (vor 29 Min.: ca. 1,7 km) · für Dienstag 19–20 Uhr ungewöhnlich (Stau in 0 von 5 Wochen)");
    expect(lines[2]).toBe("für Dienstag 19–20 Uhr ungewöhnlich (Stau in 0 von 5 Wochen) · Staus an dieser Stelle lösten sich werktags meist innerhalb von 1–3 Std. auf (13 Fälle in 8 Wochen)");
    expect(all(html, "#mwk-jams li").length).toBeGreaterThan(lines.length);
    expect(texts(html, ".entry .pcard__sub")).toHaveLength(5);
  });

  it("says nothing of a jam whose detail the answer does not carry", async () => {
    const { html } = await pageOf("de", (e) => {
      for (const x of e.data.motorway.events) x["jam"] = null;
    });
    expect(texts(html, ".entry .pcard__sub")).toEqual([]);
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

describe("the longest stretch without a fast charger", () => {
  const at = (k: number): Json => ({ id: EXITS[k]!.id, number: EXITS[k]!.number, name: EXITS[k]!.name, lat: EXITS[k]!.lat, lon: EXITS[k]!.lon });
  const site = (id: string, maxPowerKw: number | null, k: number | null): Json => ({ siteId: id, sourceFamily: "bnetza", alsoFamilies: [], name: id, operator: "Op", points: 2, maxPowerKw, plugs: ["ccs2"], status: null, address: {}, location: { lat: 50, lon: 8 }, junction: k === null ? null : at(k) });
  const SITES = [site("a", 300, 1), site("b", 150, 2), site("c", 149, 3), site("d", 22, 3), site("e", null, null)];
  const respond = (sites: readonly Json[]) => ({ listMotorwayCharging: () => ok({ data: { road: "A3", sites }, meta: { ...recorded().meta, attribution: [] } }) });
  const block = async (sites: readonly Json[], segment?: string): Promise<readonly string[]> => texts((await pageOf("de", undefined, { respond: respond(sites), ...(segment === undefined ? {} : { segment }) })).html, "#mwk-charging .motorway__chgap p");

  it("stands in the charging card with the sites by power class, from the sites and the junctions already read", async () => {
    expect(await block(SITES)).toEqual([
      "Längste Strecke ohne eine der hier gelisteten Ladestationen ab 150 kW (mit bekannter Leistung und Anschlussstelle): von AK Deggendorf bis AS Elten, etwa 690 km (schematisch).",
      "Nach Leistung: unter 50 kW: 1 · 50 bis 149 kW: 1 · ab 150 kW: 2 · ohne Angabe: 1.",
      "Unsere Auswertung der Standorte oben (bis zur genannten Entfernung von einer Anschlussstelle oder Rastanlage) – ob einer frei ist, steht in der Liste.",
    ]);
  });

  it("says that no site is fast, and nothing at all without a site or on an exit's page", async () => {
    expect((await block([SITES[2]!, SITES[3]!]))[0]).toBe("Keine der hier gelisteten Ladestationen mit bekannter Leistung erreicht 150 kW.");
    expect(await block([])).toEqual([]);
    expect(await block(SITES, "exit-115-passau-nord")).toEqual([]);
  });

  it("beside a site of unknown power, or a fast one at no junction, speaks only of the sites whose power and junction are known", async () => {
    const [slow, unknown, fastNowhere] = [SITES[3]!, SITES[4]!, site("f", 300, null)];
    // a site of unknown power may be fast: "none" is said of the known ones alone, and of no site at all when none is known
    expect((await block([slow, unknown]))[0]).toBe("Keine der hier gelisteten Ladestationen mit bekannter Leistung erreicht 150 kW.");
    expect(longestGapOf(EXITS, [unknown])).toBeNull();
    expect((await block([unknown]))[0]).toBe("Nach Leistung: ohne Angabe: 1.");
    // a fast site at no junction: never "none", and no stretch when it is the only fast one
    expect(longestGapOf(EXITS, [slow, fastNowhere])).toBeNull();
    expect((await block([...SITES, fastNowhere]))[0]).toContain("(mit bekannter Leistung und Anschlussstelle)");
  });

  it("claims no stretch the answers cannot prove: a full answer, an unknown junction, a missing kilometre", () => {
    expect(longestGapOf(EXITS, SITES)).toMatchObject({ km: 690 });
    expect(longestGapOf(EXITS, Array.from({ length: CHARGING_SITES_MAX }, () => SITES[0]!))).toBeNull();
    expect(longestGapOf(EXITS, [{ ...SITES[0]!, junction: { id: "lcl:9", number: "9", name: "Unbekannt" } }])).toBeNull();
    expect(longestGapOf(EXITS.map((x, k) => (k === 2 ? { ...x, km: null } : x)), SITES)).toBeNull();
    expect(longestGapOf(EXITS.slice(0, 1), SITES)).toBeNull();
    // the junction is matched by its number and name when its id differs
    expect(longestGapOf(EXITS, [{ ...SITES[0]!, junction: { ...at(1), id: "x" } }])).toMatchObject({ from: { number: "115" }, km: 740 });
  });

  it("is said in every language with its two junctions", () => {
    for (const lang of LIVE_LANGS) {
      const said = texts(chargingGapHtml(lang, EXITS, SITES), "p")[0];
      expect(said, lang).toContain("Deggendorf");
      expect(said, lang).toContain("Elten");
      expect(said, lang).toContain("690");
    }
  });

  it("is left out while the charging filter narrows the sites", () => {
    const r = { data: { road: "A3", sites: SITES }, meta: { ...recorded().meta, attribution: [], notesByFamily: {} }, heldMs: 0, stale: false } as unknown as BlockRead;
    const card = (filter: ChargingFilter): string => chargingCard("de", r, NOW, null, { filter, circle: null }, undefined, EXITS);
    expect(card(NO_CHARGING_FILTER)).toContain("motorway__chgap");
    expect(card({ ...NO_CHARGING_FILTER, freeNow: true })).not.toContain("motorway__chgap");
  });
});

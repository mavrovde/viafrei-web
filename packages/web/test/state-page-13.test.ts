/**
 * The Land pages from viafrei-api (viafrei-web#13): `listStateRoadConditions` (the Land's
 * motorways, and its jams), `getNationalSummary`'s punctuality, `listStateServiceAlerts` and `listStateWeatherWarnings`
 * as recorded for Nordrhein-Westfalen (`api-snapshots/`), with the proposed `StateConditionsData.roads`,
 * `AreaPunctuality.slug` and `getStateFacts` (their SYNTHETIC examples). The jams read is the recorded answer with its
 * situations made jams (the recording held none): a fixture, said so where it is built. Every outcome: the page, no
 * Land (404), another spelling (301), the motorways read failing (503), each other part failing, empty and stale; the
 * index with a Land that does not answer and with none; no fuel figure anywhere.
 */
import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it } from "vitest";
import { all, first, text } from "@viafrei/design/testing";
import { PAGE_HEAD_COPY } from "@viafrei/design";
import { createApiCache, type ApiCache, type ApiLane, type ApiLimiter } from "../src/api/cache.js";
import type { BlockRead } from "../src/blocks/common.js";
import { BLOCKS_COPY, fill } from "../src/blocks/copy.js";
import { stateHead } from "../src/blocks/heads.js";
import { lampOf } from "../src/features/state/counts.js";
import { citiesCard, factsCard, placesCard } from "../src/features/state/facts.js";
import { stateFirstHtml } from "../src/features/state/first.js";
import { mapRoads } from "../src/features/state/map.js";
import { renderStatePage } from "../src/features/state/page.js";
import { railCard } from "../src/features/state/rail.js";
import type { StateReads } from "../src/features/state/read.js";
import { STATE_LIMITS } from "../src/features/state/rules.js";
import { longestJams } from "../src/features/state/situations.js";
import { stationsBlock } from "../src/features/state/stations.js";
import { landName, stateCodeOf } from "../src/shared/lands.js";
import { trafficCard } from "../src/features/state/traffic.js";
import { weekBlock } from "../src/features/state/week.js";
import { placesOfLand } from "../src/lib/place-catalogue.js";
import { readCatalogue } from "../src/lib/sitemap-api.js";
import { liftPlaceFirst } from "../src/lib/place-head.js";
import { resolveStateIndex } from "../src/features/state/resolve.js";
import { LIVE_LANGS as LANGS, type Lang } from "../src/site/pages.js";
import { API_BASE, createApiMock, exampleOf, problem, snapshotOf, withAddedFields, type ApiMock, type MockReply } from "./api-mock.js";
import { statePageOf } from "./state-page-of.js";

type Env = { data: unknown; meta: Record<string, unknown> & { generatedAt: string } };
const snap = (id: string): Env => {
  const s = snapshotOf<Env>(id);
  if (s === undefined) throw new Error(`no recorded ${id}`);
  const copy = structuredClone(s);
  // the recording is a first page of twenty; the page asks a hundred, and here they are the whole list
  if (id === "listStateRoadConditions") (copy.meta as { page?: unknown }).page = { limit: 100, hasMore: false, nextCursor: null };
  return copy;
};
const ok = (body: unknown): MockReply => ({ status: 200, body });
const NOW = new Date(snap("listStateRoadConditions").meta.generatedAt);
const NRW = "nordrhein-westfalen";
const FIELDS = ["StateConditionsData.roads", "AreaPunctuality.slug"];
/** Every Tankerkönig marker a page could carry: the name, the domain, the credit, and the price card's own classes. */
const FUEL = /tankerk(?:ö|oe)nig|MTS-K|creativecommons\.tankerkoenig|fuel-price|fuelst|place-fuel--|\be10\b|diesel|super e5/iu;

type Sit = Record<string, unknown>;
/** FIXTURE, SYNTHETIC: the recording held no jam; its first situation as Autobahn GmbH jams, with invented texts, a length, a delay and a start. */
const jamsOf = (): Env => {
  const s = snap("listStateRoadConditions");
  const d = s.data as { situations: Sit[] };
  const base = d.situations[0] ?? {};
  const jam = (road: string, headline: string, subtitle: string, lengthM: number | null, delayMin: number | null, from: string): Sit => ({ ...base, id: `fixture:${road}:${headline}`, kind: "jam", severity: "major", road, sourceFamily: "autobahn", headline, subtitle, lengthM, delayMin, validity: { from, fromLocal: from, until: null, untilLocal: null } });
  d.situations = [
    jam("A3", "A3 | Beispielort 3 - Musterort 3", "Beispielstadt -> Musterstadt", 1300, 2, "2026-12-01T18:11:00Z"),
    jam("A1", "A1 | Beispielort 1 - Musterort 1", "Beispielstadt -> Musterstadt", 2900, 14, "2026-12-01T18:12:00Z"),
    { ...jam("A44", "A44 | Beispielort 4", "Beispielstadt -> Musterstadt", 900, null, "2026-12-01T18:30:00Z"), sourceFamily: "traffic_nrw" },
    jam("A1", "A1 | Beispielort 2 - Musterort 2", "Beispielstadt -> Musterstadt", 2200, 11, "2026-12-01T17:56:00Z"),
  ];
  return s;
};
/** The recorded Land answer for the asked Land, with the proposed roads where the test's API carries them. */
const roadsFor = (fields: readonly string[]) => (url: URL): MockReply => {
  if (url.searchParams.get("kinds") === "jam") return ok(jamsOf());
  const s = snap("listStateRoadConditions");
  (s.data as { state: string }).state = url.pathname.split("/")[3] ?? "";
  return ok(withAddedFields("listStateRoadConditions", s, fields.filter((f) => f.startsWith("StateConditionsData."))));
};
const factsFor = (url: URL): MockReply => (url.pathname === "/v1/states/05/facts" ? ok(exampleOf("getStateFacts")) : problem(404, "not-found"));

let mocks: ApiMock[] = [];
afterEach(() => {
  for (const m of mocks) m.assertClean();
  mocks = [];
});
type Respond = Readonly<Record<string, (url: URL) => MockReply>>;
const apiOf = (respond: Respond = {}, fields: readonly string[] = FIELDS) => {
  const m = createApiMock({ fields, respond: { listStateRoadConditions: roadsFor(fields), getStateFacts: factsFor, ...respond } });
  mocks.push(m);
  return { m, api: { cache: createApiCache({ baseUrl: API_BASE, fetchImpl: m.fetch, env: {} }), now: () => NOW } };
};
const page = async (lang: Lang, respond: Respond = {}, fields?: readonly string[]) => {
  const { m, api } = apiOf(respond, fields);
  const a = await statePageOf(lang, NRW, api);
  if (a.state !== "current") throw new Error(`no page: ${a.state}`);
  return { m, a, html: a.html };
};
const one = (html: string | ReturnType<typeof first>, sel: string) => {
  const e = first(html ?? "", sel);
  if (e === null) throw new Error(`no ${sel}`);
  return e;
};
/** The i-th element of a list, or the test fails there. */
const at = <T,>(xs: readonly T[], i: number): T => {
  const x = xs[i];
  if (x === undefined) throw new Error(`no element ${String(i)}`);
  return x;
};
const card = (html: string, id: string) => one(html, `#state-${id}`);
const blockOf = (body: unknown, stale = false): BlockRead => {
  const e = body as { data: unknown; meta: BlockRead["meta"] };
  return { data: e.data, meta: { ...e.meta, notesByFamily: {} }, heldMs: 0, stale };
};
const roadsBody = (): Env => withAddedFields("listStateRoadConditions", snap("listStateRoadConditions"), FIELDS.slice(0, 1));
const nationalBody = (): Env => withAddedFields("getNationalSummary", snap("getNationalSummary"), FIELDS.slice(1));
const reads = (o: Partial<StateReads> = {}): StateReads => ({
  roads: blockOf(roadsBody()),
  jams: blockOf(jamsOf()),
  national: blockOf(nationalBody()),
  alerts: blockOf(snap("listStateServiceAlerts")),
  weather: blockOf(snap("listStateWeatherWarnings")),
  facts: blockOf(exampleOf("getStateFacts")),
  ...o,
});
const render = (lang: Lang, o: Partial<StateReads> = {}): string => {
  return renderStatePage(lang, "05", reads(o), NOW);
};
const first3 = (html: string) => liftPlaceFirst(html).first ?? "";

describe("the Land page from the API", () => {
  it("lists the places of the Land the sitemaps list, linked by name, and says from which size on; no card without the list or its credit (viafrei-web#358)", () => {
    const places = ["Aachen", "Bad Münstereifel", "Köln", "Zülpich", "Wesel", "Xanten"].map((name, i) => ({ name, slug: `ort-${String(i)}`, ags: `0531${String(i)}000` }));
    const facts = { ...exampleOf<Env>("getStateFacts"), stale: false } as unknown as BlockRead;
    const html = placesCard("de", "05", places, facts);
    expect(text(first(html, "h2")!)).toBe("Orte ab 10.000 Einwohnern: Nordrhein-Westfalen");
    expect(all(html, "li a").map((e) => [text(e), e.attrs["href"]])).toEqual(places.map((p) => [p.name, `/de/place/${p.slug}`]));
    expect([placesCard("de", "05", undefined, facts), placesCard("de", "05", [], facts)]).toEqual(["", ""]);
    // the list that did not come is said; one whose credit did not come is left out
    for (const credit of [facts, null]) expect(text(first(placesCard("de", "05", null, credit), "p")!)).toBe(BLOCKS_COPY.de.state.sectionFailed);
    expect(placesCard("de", "05", places, null)).toBe("");
  });
  it("the Land's places are the place sitemap's list, by name, asked with it and never twice", async () => {
    const asked: string[] = [];
    const items = [["Köln", "05315000"], ["München", "09162000"], ["Aachen", "05334002"], ["Ohne", null]].map(([name, municipalityCode]) => ({ slug: `s-${String(name).toLowerCase().replace("ö", "oe").replace("ü", "ue")}`, name, municipalityCode, lastModified: null }));
    const cache = { get: (_: string, q: unknown) => (asked.push(JSON.stringify(q)), Promise.resolve({ state: "fresh", envelope: { data: { kind: "places", total: 4, items }, meta: {} } })) } as unknown as ApiCache;
    expect((await placesOfLand(cache, "05"))?.map((p) => p.name)).toEqual(["Aachen", "Köln"]);
    await readCatalogue(cache, "places");
    expect(new Set(asked).size).toBe(1);
  });
  it("writes the head and the first block in the main app's contract, from the Land's motorways", async () => {
    const { a, m, html } = await page("de");
    expect(a.slug).toBe(NRW);
    expect(a.code).toBe("05");
    // the search head (seo-heads-spec 2026-12-22): the Land, its capital and largest towns; the H1 stays the page's line
    expect(stateHead("de", a.code, landName("de", a.code))).toEqual({
      title: "Verkehr Nordrhein-Westfalen aktuell: Stau, Sperrungen",
      description: "Verkehrslage Nordrhein-Westfalen mit Düsseldorf: Stau, Sperrungen und Baustellen auf den Autobahnen, Unwetterwarnungen, Störungen bei Bus und Bahn.",
    });
    const f = first3(html);
    // the proposed roads' sum (SYNTHETIC: the live page's totals), the recorded lamp and Stand
    expect(text(one(f, ".statusline__text"))).toBe("Autobahnen in Nordrhein-Westfalen: Vollsperrungen: 71, Staus: 3, Warnungen: 1, Baustellen: 531 · Stand 19:43");
    expect(one(f, ".statusline").attrs["class"]).toBe("statusline statusline--red");
    // the recorded closures (Autobahn GmbH's) come first and fill the block (its desk length), each linked to its motorway
    const rows = all(f, ".topitems__row");
    expect(rows.map((r) => (r.attrs["class"] ?? "").split(" ")[1])).toEqual(Array.from({ length: 5 }, () => "topitems__row--closure"));
    expect(text(one(at(rows, 0), ".topitems__where"))).toBe("A1");
    expect(all(f, ".jumps__chip").map((x) => [x.attrs["href"], text(x)])).toEqual([
      ["#state-traffic", "Straßen 606"],
      ["#state-rail", "Bahn und Nahverkehr"],
      ["#state-weather", "Wetter 2"],
      ["#state-cities", "Die größten Städte 10"],
      ["#state-facts", "Fakten"],
    ]);
    // one read of each, by the Land's code; no fuel operation asked
    const q = (id: string) => m.calls.filter((c) => c.operationId === id).map((c) => `${c.url.pathname}?${c.url.searchParams.toString()}`);
    expect(q("listStateRoadConditions").sort()).toEqual([`/v1/states/05/road-conditions?kinds=jam&road_class=motorway&limit=${String(STATE_LIMITS.situations)}&lang=de`, `/v1/states/05/road-conditions?kinds=roadworks%2Cclosure&horizon_days=7&road_class=motorway&limit=${String(STATE_LIMITS.situations)}&starting=true&lang=de`, `/v1/states/05/road-conditions?road_class=motorway&limit=${String(STATE_LIMITS.situations)}&lang=de`, `/v1/states/05/road-conditions?kinds=closure&road_class=motorway&limit=${String(STATE_LIMITS.situations)}&min_age_h=24&lang=de`].sort());
    expect(q("getNationalSummary")).toEqual(["/v1/germany?lang=de"]);
    expect(q("listStateServiceAlerts")).toEqual([`/v1/states/05/service-alerts?limit=${String(STATE_LIMITS.alerts)}&lang=de`]);
    expect(q("listStateWeatherWarnings")).toEqual(["/v1/states/05/weather?lang=de"]);
    expect(q("getStateFacts")).toEqual(["/v1/states/05/facts?lang=de"]);
    expect(q("listAffectedStations")).toEqual([`/v1/affected-stations?limit=${String(STATE_LIMITS.affected)}&state=05&lang=de`]);
    expect(q("listMotorways")).toEqual(["/v1/motorways?lang=de"]);
    expect(m.calls.map((c) => c.operationId).filter((id) => /fuel/iu.test(id))).toEqual([]);
  });

  it("writes the roads card: the counts, the longest jams with the publisher's words in German, the motorways worst first", async () => {
    const { html } = await page("de");
    const c = card(html, "traffic");
    expect(text(one(c, ".section__title"))).toBe("Straßen 606");
    expect(text(one(c, ".statepage__counts"))).toBe("Vollsperrungen: 71, Staus: 3, Warnungen: 1, Baustellen: 531 · Stand 19:43");
    expect(all(c, ".statepage__jams li").map(text)).toEqual([
      "A1 · A1 | Beispielort 1 - Musterort 1 · Beispielstadt -> Musterstadt · 2,9 km · +14 Min. · seit 19:12 · Karte",
      "A1 · A1 | Beispielort 2 - Musterort 2 · Beispielstadt -> Musterstadt · 2,2 km · +11 Min. · seit 18:56 · Karte",
      "A3 · A3 | Beispielort 3 - Musterort 3 · Beispielstadt -> Musterstadt · 1,3 km · +2 Min. · seit 19:11 · Karte",
    ]);
    // each jam: its motorway's page, and the main app's map link at the jam's own point (the recorded rows share one)
    const osm = "https://www.openstreetmap.org/?mlat=50.76467&mlon=6.82091#map=15/50.76467/6.82091";
    expect(all(c, ".statepage__jams a").map((x) => x.attrs["href"])).toEqual(["/de/autobahn/a1", osm, "/de/autobahn/a1", osm, "/de/autobahn/a3", osm]);
    const roads = all(c, ".statepage__roads li").map(text);
    expect(roads[0]).toBe("A45 · Vollsperrungen: 12, Baustellen: 64");
    expect(roads[1]).toBe("A1 · Vollsperrungen: 9, Staus: 2, Baustellen: 111");
    expect(roads.length).toBe(12);
    // the timeline's note first (the contract serves getStateTimeline since ecee25e5), then the card's method
    expect(all(c, ".statepage__method").map(text)).toEqual([BLOCKS_COPY.de.state.timelineNote, fill(BLOCKS_COPY.de.state.method, { km: 20 })]);
    // only the Autobahn GmbH's credit and the gazetteer's, never another family the read names
    expect(text(one(c, ".statepage__src"))).toMatch(/Autobahn GmbH/u);
    expect(text(one(c, ".statepage__src"))).not.toMatch(/Mobilithek|DWD|Wetterdienst/u);
    // the English page: no publisher's words, the facts only
    const en = card((await page("en")).html, "traffic");
    expect(all(en, ".statepage__jams li").map(text)[0]).toBe("A1 · 2.9 km · +14 min · since 19:12 · Map");
  });

  it("writes the rail card: no Land line (the Länder withheld), its most-late kreisfreie Städte linked by the proposed slug, the alerts", async () => {
    const { html } = await page("de");
    const c = card(html, "rail");
    // the national answer carries no Land row (national plus at most ten cities): no count, and never "no trip reported"
    expect(first(c, ".statepage__counts")).toBeNull();
    expect(all(c, ".statepage__none").map(text)).not.toContain(BLOCKS_COPY.de.state.railNone);
    expect(all(c, ".statepage__railcities li").map(text)).toEqual(["Düsseldorf · 138 von 520 verspätet (27 %)", "Bonn · 125 von 474 verspätet (26 %)", "Duisburg · 37 von 176 verspätet (21 %)", "Krefeld · 9 von 43 verspätet (21 %)", "Mönchengladbach · 10 von 53 verspätet (19 %)"]);
    // Krefeld's code has no slug in the example: named, not linked
    expect(all(c, ".statepage__railcities a").map((x) => x.attrs["href"])).toEqual(["/de/place/duesseldorf", "/de/place/bonn", "/de/place/duisburg", "/de/place/moenchengladbach"]);
    expect(all(c, "h3").map(text)).toEqual([BLOCKS_COPY.de.state.railCities, BLOCKS_COPY.de.state.stationsHead, BLOCKS_COPY.de.state.alertsHead]);
    expect(text(all(c, ".statepage__none").at(-1) ?? one(c, "h3"))).toBe(fill(BLOCKS_COPY.de.state.alertsNone, { land: "Nordrhein-Westfalen" }));
    expect(text(c)).toMatch(/DELFI|Mobilithek/u);
    // today's API: no slug, every town named, none linked
    expect(all(card((await page("de", {}, FIELDS.slice(0, 1))).html, "rail"), ".statepage__railcities a")).toEqual([]);
  });

  it("writes the alerts: the publisher's headline in German, the lines, the end, the rest counted; in English the word and the note", () => {
    const s = snap("listStateServiceAlerts");
    const alert = (n: number) => ({ header: `Störung ${String(n)}`, lines: ["S11", "RE1"], sourceFamilies: ["service_alerts_siri_sx"], until: n === 1 ? "2026-12-01T21:00:00Z" : null });
    const body = { ...s, data: { state: "05", alerts: [1, 2, 3, 4, 5].map(alert), total: 7 } };
    const de = card(render("de", { alerts: blockOf(body) }), "rail");
    expect(all(de, ".statepage__alerts li").map(text)[0]).toBe(`Störung 1 · ${fill(BLOCKS_COPY.de.state.alert.alertLines, { lines: "S11, RE1" })} · ${fill(BLOCKS_COPY.de.state.alert.alertUntil, { t: "22:00" })}`);
    expect(text(one(de, ".statepage__more"))).toBe(fill(BLOCKS_COPY.de.state.alert.alertsMore, { n: 2 }));
    const en = card(render("en", { alerts: blockOf(body) }), "rail");
    expect(text(one(en, ".statepage__alerts li strong"))).toBe(BLOCKS_COPY.en.state.alert.alert);
    // the publisher's words stay off the English page (its credit line is the API's, as given)
    expect(text(one(en, ".statepage__alerts"))).not.toMatch(/Störung/u);
    expect(text(en)).toContain(BLOCKS_COPY.en.state.alert.germanOnly);
  });

  it("writes the weather, the honest lines, the fuel link, the towns with their lamps and the facts", async () => {
    const { html } = await page("de");
    expect(all(card(html, "weather"), ".statepage__warn").map(text)).toEqual(["frost · Stufe 1, 63 Warngebiete", "icy surfaces · Stufe 1, 43 Warngebiete"]);
    expect(text(card(html, "weather"))).toMatch(/Deutscher Wetterdienst/u);
    expect(all(card(html, "elsewhere"), "li").length).toBe(3);
    expect(one(card(html, "fuel"), "a").attrs["href"]).toBe("/de/fuel");
    const towns = all(card(html, "cities"), "li");
    expect(towns.map(text)[0]).toBe("Köln · Vollsperrungen: 1, Staus: 1, Baustellen: 18");
    expect(towns.map((t) => t.attrs["class"])[1]).toBe("statepage__city statepage__city--green");
    expect(text(at(towns, 1))).toBe("Düsseldorf");
    expect(one(at(towns, 9), "a").attrs["href"]).toBe("/de/place/muenster-nordrhein-westfalen");
    const facts = card(html, "facts");
    expect(all(facts, "li").map(text)).toEqual(["Fläche: 34.112,65 km²", "Landeshauptstadt: Düsseldorf", "Nachbarländer: Niedersachsen, Hessen, Rheinland-Pfalz"]);
    expect(all(facts, ".statepage__facts a").map((x) => x.attrs["href"])).toEqual(["/de/place/duesseldorf", "/de/state/niedersachsen", "/de/state/hessen", "/de/state/rheinland-pfalz"]);
    expect(text(facts)).toMatch(/Destatis/u);
    expect(text(facts)).toMatch(/BKG/u);
    // the cards in the main app's order, the map left out (no API answer draws it)
    expect(all(html, ".statepage__card").map((x) => x.attrs["id"])).toEqual(["state-map", "state-traffic", "state-rail", "state-weather", "state-elsewhere", "state-fuel", "state-cities", "state-facts"]);
  });

  it("answers 404 for no Land, 301 for another spelling, both without a read, and 503 when the motorways read fails", async () => {
    for (const [raw, state, to] of [["nowhere", "unknown", undefined], ["", "unknown", undefined], ["NRW", "unknown", undefined], ["nw", "moved", "/de/state/nordrhein-westfalen"], ["Bayern", "moved", "/de/state/bayern"], ["thuringen", "moved", "/de/state/thueringen"]] as const) {
      const { m, api } = apiOf();
      const a = await statePageOf("de", raw, api);
      expect(a.state, raw).toBe(state);
      if (to !== undefined) expect(a, raw).toMatchObject({ to });
      expect(m.calls, raw).toEqual([]);
    }
    for (const reply of [problem(500, "internal"), problem(503, "unavailable"), ok({ data: null })]) {
      const { api } = apiOf({ listStateRoadConditions: (u) => (u.searchParams.get("kinds") === "jam" ? ok(jamsOf()) : reply) });
      expect((await statePageOf("de", NRW, api)).state).toBe("untold");
    }
  });

  it("stands without the added fields and the facts: no counts (the lamp unknown, said so), no towns, no facts, the towns of the rail card unlinked", async () => {
    const { html, m } = await page("de", { getStateFacts: () => problem(503, "unavailable") }, []);
    const f = first3(html);
    expect(one(f, ".statusline").attrs["class"]).toBe("statusline statusline--unknown");
    expect(text(one(f, ".statusline__text"))).toMatch(new RegExp(`^${PAGE_HEAD_COPY.de.error} · Stand`, "u"));
    expect(all(f, ".topitems__row")).toEqual([]);
    expect(text(one(card(html, "traffic"), ".statepage__failed"))).toBe(BLOCKS_COPY.de.state.sectionFailed);
    expect(first(html, "#state-cities")).toBeNull();
    expect(text(one(card(html, "facts"), "h2"))).toBe(`${BLOCKS_COPY.de.state.cities} · ${BLOCKS_COPY.de.state.facts}`);
    expect(text(one(card(html, "facts"), ".statepage__failed"))).toBe(BLOCKS_COPY.de.state.sectionFailed);
    expect(all(card(html, "rail"), ".statepage__railcities li").length).toBe(5);
    expect(m.calls.filter((c) => c.operationId === "getStateFacts").length).toBe(1);
  });

  it("says each other part that fails in its own card, the page standing", async () => {
    const fail = () => problem(503, "unavailable");
    const { html } = await page("de", {
      listStateRoadConditions: (u) => (u.searchParams.get("kinds") === "jam" ? fail() : roadsFor(FIELDS)(u)),
      getNationalSummary: fail,
      listStateServiceAlerts: fail,
      listStateWeatherWarnings: fail,
      getStateFacts: fail,
      getStateTimeline: fail,
    });
    const t = BLOCKS_COPY.de.state;
    // a missing read takes only its own block (#93), and the block says so in its place (#358): the jams and today's hours
    // in the traffic card, the map without the facts, and the towns and the facts once for both
    expect(all(card(html, "traffic"), ".statepage__failed").map(text)).toEqual([t.sectionFailed, t.sectionFailed]);
    expect(text(one(one(html, "#st-tl"), ".statepage__failed"))).toBe(t.sectionFailed);
    expect(all(card(html, "rail"), ".statepage__failed").map(text)).toEqual([t.railFailed, t.sectionFailed]);
    expect(text(one(card(html, "weather"), ".statepage__failed"))).toBe(t.weatherFailed);
    for (const id of ["map", "facts"]) expect(text(one(card(html, id), ".statepage__failed")), id).toBe(t.sectionFailed);
    // the chips: the weather's uncounted (as the main app's when its read failed), no towns
    expect(all(first3(html), ".jumps__chip").map((x) => x.attrs["href"])).toEqual(["#state-traffic", "#state-rail", "#state-weather", "#state-facts"]);
  });

  it("a Land row, should the API answer one, is said as itself: its count, or 'no trip' when it counted none", () => {
    const withLand = (trips: number, late: number): StateReads["national"] => {
      const nat = nationalBody();
      const p = (nat.data as { punctuality: Record<string, unknown>[] }).punctuality;
      p.splice(1, 0, { level: "land", code: "05", name: null, trips, late, medianDelayS: 60, sourceFamily: "tripupdates" });
      return blockOf(nat);
    };
    const t = BLOCKS_COPY.de.state;
    const counted = card(render("de", { national: withLand(6760, 796) }), "rail");
    expect(text(one(counted, ".statepage__counts"))).toBe("Pünktlichkeit: 796 von 6760 Fahrten mehr als 5 Minuten verspätet, in den letzten 30 Minuten.");
    expect(all(counted, ".statepage__railcities li")).toHaveLength(5);
    const none = card(render("de", { national: withLand(0, 0) }), "rail");
    expect(first(none, ".statepage__counts")).toBeNull();
    expect(text(one(none, ".statepage__none"))).toBe(t.railNone);
    // another Land's row is not this Land's: no line
    const other = nationalBody();
    (other.data as { punctuality: Record<string, unknown>[] }).punctuality.push({ level: "land", code: "09", name: null, trips: 9, late: 1, sourceFamily: "tripupdates" });
    expect(first(card(render("de", { national: blockOf(other) }), "rail"), ".statepage__counts")).toBeNull();
  });

  it("says empty parts as empty: nothing on the motorways, no warning, no town of the rail card, no punctuality", () => {
    const roads = roadsBody();
    Object.assign(roads.data as object, { roads: [], lamp: "green", lampReasons: [] });
    (roads.data as { situations: unknown[] }).situations = [];
    const nat = nationalBody();
    (nat.data as { punctuality: unknown[] }).punctuality = [];
    const w = snap("listStateWeatherWarnings");
    (w.data as { events: unknown[] }).events = [];
    const html = render("de", { roads: blockOf(roads), jams: blockOf({ ...jamsOf(), data: { ...(jamsOf().data as object), situations: [] } }), national: blockOf(nat), weather: blockOf(w) });
    const t = BLOCKS_COPY.de.state;
    expect(text(one(first3(html), ".statusline__text"))).toBe(`${fill(t.firstLine, { land: "Nordrhein-Westfalen", counts: PAGE_HEAD_COPY.de.now.nothing })} · Stand 19:43`);
    expect(text(one(card(html, "traffic"), ".statepage__none"))).toBe(`${fill(t.nothing, { land: "Nordrhein-Westfalen" })} Stand 19:43`);
    expect(first(card(html, "traffic"), ".statepage__jams")).toBeNull();
    expect(first(card(html, "traffic"), ".statepage__roads")).toBeNull();
    expect(text(one(card(html, "rail"), ".statepage__none"))).toBe(t.railNone);
    expect(first(card(html, "rail"), ".statepage__railcities")).toBeNull();
    expect(text(one(card(html, "weather"), ".statepage__none"))).toBe(fill(t.weatherNone, { land: "Nordrhein-Westfalen" }));
    expect(all(first3(html), ".jumps__chip").map((x) => x.attrs["href"])).toEqual(["#state-rail", "#state-cities", "#state-facts"]);
  });

  it("says a kept answer past its life as old: the lamp unknown, the weather's state unknown", () => {
    const html = render("de", { roads: blockOf(roadsBody(), true), weather: blockOf(snap("listStateWeatherWarnings"), true) });
    expect(one(first3(html), ".statusline").attrs["class"]).toBe("statusline statusline--unknown");
    expect(text(one(first3(html), ".statusline__text"))).toBe(`${PAGE_HEAD_COPY.de.stale} · Stand 19:43`);
    expect(all(first3(html), ".topitems__row")).toEqual([]);
    expect(text(one(card(html, "weather"), ".statepage__failed"))).toBe(BLOCKS_COPY.de.state.weatherStale);
    // the counts are still the counts the answer gave, with their Stand
    expect(text(one(card(html, "traffic"), ".statepage__counts"))).toMatch(/^Vollsperrungen: 71/u);
  });

  it("lists the longest Autobahn GmbH jams among the top items when no closure fills the block, with their delay and start", () => {
    const roads = roadsBody();
    (roads.data as { situations: unknown[] }).situations = [];
    const f = first3(render("de", { roads: blockOf(roads) }));
    expect(all(f, ".topitems__row--jam").map((r) => text(one(r, ".topitems__where")))).toEqual(["A1 · +14 Min.", "A1 · +11 Min.", "A3 · +2 Min."]);
    expect(all(f, ".topitems__row--jam").map((r) => r.attrs["data-vf-key"])).toEqual(["jam|A1|A1 | Beispielort 1 - Musterort 1", "jam|A1|A1 | Beispielort 2 - Musterort 2", "jam|A3|A3 | Beispielort 3 - Musterort 3"]);
  });

  it("lists warnings of level 2 and above among the top items, highest first, and a city-state's own town as such", () => {
    const w = snap("listStateWeatherWarnings");
    (w.data as { events: unknown[] }).events = [
      { event: "GLÄTTE", level: 1, notices: 1, cells: 43, until: null },
      { event: "STURMBÖEN", level: 2, notices: 3, cells: 12, until: null },
      { event: "ORKANBÖEN", level: 3, notices: 1, cells: 2, until: null },
    ];
    const quiet = roadsBody();
    (quiet.data as { situations: unknown[] }).situations = [];
    const html = render("de", { weather: blockOf(w) });
    const top = first3(render("de", { roads: blockOf(quiet), jams: null, weather: blockOf(w) }));
    expect(all(top, ".topitems__row--info").map((r) => text(one(r, ".topitems__where")))).toEqual(["Stufe 3, 2 Warngebiete", "Stufe 2, 12 Warngebiete"]);
    expect(all(card(html, "weather"), ".statepage__warn").map((x) => x.attrs["class"])).toEqual(["statepage__warn statepage__warn--3", "statepage__warn statepage__warn--2", "statepage__warn statepage__warn--1"]);
    const hh = renderStatePage("de", "02", reads({ facts: blockOf({ ...exampleOf<Env>("getStateFacts"), data: { state: "02", areaKm2: 755.09, capitals: [{ name: "Hamburg", slug: "hamburg" }], neighbours: ["01", "03"], cities: [] } }) }), NOW);
    expect(all(card(hh, "facts"), "li").map(text)).toEqual(["Fläche: 755,09 km²", "Stadtstaat: Hamburg", "Nachbarländer: Schleswig-Holstein, Niedersachsen"]);
    expect(first(hh, "#state-cities")).toBeNull();
  });

  it.each(["de", "en"] as const)("%s: carries no fuel figure, no Tankerkönig line, on the page or the index", async (lang) => {
    const { html } = await page(lang);
    expect(html).not.toMatch(FUEL);
    const { api } = apiOf();
    const idx = await resolveStateIndex(lang, api);
    expect(idx.kind === "page" ? idx.html : "").not.toMatch(FUEL);
  });

  // prod 2026-12-15: the Land's motorways read, the one the page stands or falls with, went in the card lane behind every
  // other page's cards (65–135 queued) and failed at its deadline: a crawler's 503 at 1.8 s with the limiter full
  it("asks the read the page stands on in the first lane, every other read as a card", async () => {
    const lanes: ApiLane[] = [];
    const limiter: ApiLimiter = {
      acquire: (lane) => {
        lanes.push(lane);
        return Promise.resolve(() => undefined);
      },
      stats: () => ({ max: 16, inFlight: 0, background: 0, queued: 0 }),
    };
    const m = createApiMock({ fields: FIELDS, respond: { listStateRoadConditions: roadsFor(FIELDS), getStateFacts: factsFor } });
    mocks.push(m);
    const a = await statePageOf("de", NRW, { cache: createApiCache({ baseUrl: API_BASE, fetchImpl: m.fetch, env: {}, limiter }), now: () => NOW });
    expect(a.state).toBe("current");
    // the page's own read is asked first and synchronously, so the limiter's first acquire is its
    expect(Object.fromEntries(m.calls[0]!.url.searchParams)).not.toHaveProperty("kinds");
    expect(m.calls[0]!.url.pathname).toBe("/v1/states/05/road-conditions");
    expect(lanes[0]).toBe("first");
    expect(lanes.length).toBeGreaterThan(5);
    expect(lanes.slice(1).every((l) => l === "card")).toBe(true);
  });

  it("answers from the API", () => {
    const p = readFileSync(new URL("../src/pages/[lang]/state/[slug].astro", import.meta.url), "utf8");
    expect(p).toMatch(/const \{ timeoutMs \} = withinBudget\(\{ timeoutMs: env\.tileTimeoutMs \}, Astro\.locals\.budgetEndsAt\);/u);
    expect(p).toMatch(/\(lang\) => resolveStatePage\(lang, Astro\.params\["slug"\] \?\? "", \{ cache: siteApiCache\(env\.apiUrl\), index: sitemapApiCache\(env\.apiUrl\), timeoutMs \}\)\);/u);
    const i = readFileSync(new URL("../src/pages/[lang]/states.astro", import.meta.url), "utf8");
    expect(i).toMatch(/const a = await resolveStateIndex\(lang, \{ cache: siteApiCache\(env\.apiUrl\), timeoutMs: env\.tileTimeoutMs \}\);/u);
  });
});

describe("the index of the sixteen from the API", () => {
  it("reads each Land's motorways once and writes each row with its lamp in words and its counts", async () => {
    const { api, m } = apiOf();
    const a = await resolveStateIndex("de", api);
    if (a.kind !== "page") throw new Error(a.kind);
    expect(m.calls.map((c) => `${c.url.pathname}?${c.url.searchParams.toString()}`)).toEqual(Array.from({ length: 16 }, (_, i) => `/v1/states/${String(i + 1).padStart(2, "0")}/road-conditions?road_class=motorway&limit=1&lang=de`));
    const rows = all(a.html, ".stateindex__row");
    expect(rows.length).toBe(16);
    expect(text(at(rows, 4))).toBe("Nordrhein-Westfalen · Rot · Vollsperrungen: 71, Staus: 3, Warnungen: 1, Baustellen: 531");
    // every other Land: the example gives its roads 'otherwise' (none); the recorded lamp is red, and its reason is said
    expect(text(at(rows, 8))).toBe("Bayern · Rot · Vollsperrung · 21 ×");
    expect(one(at(rows, 4), "a").attrs["href"]).toBe("/de/state/nordrhein-westfalen");
    expect(a.html).not.toMatch(/data-title|data-description|data-robots|data-path/u);
    // the page's sources: the map's (the BKG's VG2500), then the rows' (Autobahn GmbH)
    const srcs = all(a.html, ".statepage__src").map((x) => text(x));
    expect(srcs).toHaveLength(2);
    expect(srcs[0]).toMatch(/BKG/u);
    expect(srcs[1]).toMatch(/Autobahn GmbH/u);
  });

  it("#1182 AC 5: the map of the sixteen is sixteen links at their Länder, each named with its lamp in words", async () => {
    for (const lang of LANGS) {
      const a = await resolveStateIndex(lang, apiOf().api);
      if (a.kind !== "page") throw new Error(a.kind);
      const fig = one(a.html, "figure.stmap--index");
      expect(one(fig, "svg").attrs["aria-label"], lang).toBe(BLOCKS_COPY[lang].state.indexMap);
      const links = all(fig, "svg a");
      expect(links.length, lang).toBe(16);
      const rows = all(a.html, ".stateindex__row");
      links.forEach((l, i) => {
        // the same Land, page and lamp as its row in the list under the map
        expect(l.attrs["href"], lang).toBe(one(at(rows, i), "a").attrs["href"]);
        const lamp = /stateindex__row--([a-z]+)/u.exec(at(rows, i).attrs["class"] ?? "")?.[1] as keyof (typeof PAGE_HEAD_COPY)["de"]["lamp"];
        expect(l.attrs["aria-label"], lang).toBe(`${text(one(at(rows, i), "a"))}: ${PAGE_HEAD_COPY[lang].lamp[lamp]}`);
        expect(one(l, "circle").attrs["class"]).toBe(`stmap-lamp stmap-lamp--${lamp}`);
      });
    }
  });

  it("writes a Land that does not answer as unknown, today's API without counts, and 503 when none answers", async () => {
    const { api } = apiOf({ listStateRoadConditions: (u) => (u.pathname.startsWith("/v1/states/09/") ? problem(503, "unavailable") : roadsFor(FIELDS)(u)) });
    const a = await resolveStateIndex("de", api);
    if (a.kind !== "page") throw new Error(a.kind);
    const by = at(all(a.html, ".stateindex__row"), 8);
    expect(by.attrs["class"]).toBe("stateindex__row stateindex__row--unknown");
    expect(text(by)).toBe(`Bayern · ${PAGE_HEAD_COPY.de.lamp.unknown}`);
    const today = await resolveStateIndex("de", apiOf({}, []).api);
    expect(all(today.kind === "page" ? today.html : "", ".stateindex__counts")).toEqual([]);
    const none = await resolveStateIndex("de", apiOf({ listStateRoadConditions: () => problem(500, "internal") }).api);
    expect(none.kind).toBe("unavailable");
  });
});

describe("the Land pages' words", () => {
  const holes = (x: string): string[] => [...x.matchAll(/\{(\w+)\}/gu)].map((m) => at(m, 1)).sort();
  const flat = (v: unknown, p = ""): [string, string][] =>
    typeof v === "string" ? [[p, v]] : typeof v === "object" && v !== null ? Object.entries(v).flatMap(([k, x]) => flat(x, `${p}.${k}`)) : [];
  it.each([...LANGS])("%s holds every German key of the state section, with its placeholders, none empty where the German is not", (lang: Lang) => {
    const de = new Map(flat(BLOCKS_COPY.de.state));
    const own = new Map(flat(BLOCKS_COPY[lang].state));
    expect([...own.keys()].sort(), lang).toEqual([...de.keys()].sort());
    for (const [k, v] of de) {
      expect(holes(own.get(k) ?? ""), `${lang} state${k}`).toEqual(holes(v));
      if (v !== "") expect(own.get(k), `${lang} state${k}`).toMatch(/\S/u);
    }
  });

  it("matches the golden of the German and English Land page and index from the recorded and proposed answers", async () => {
    const lines: string[] = [];
    for (const lang of ["de", "en"] as const) {
      const { html } = await page(lang);
      lines.push(`${lang}\tpage\t${html.replace(/\n/gu, "\\n")}`);
      const idx = await resolveStateIndex(lang, apiOf().api);
      lines.push(`${lang}\tindex\t${(idx.kind === "page" ? idx.html : idx.kind).replace(/\n/gu, "\\n")}`);
    }
    await expect(`${lines.join("\n")}\n`).toMatchFileSnapshot("./__golden__/state-page-13.tsv");
  });
});

describe("the Land's roadworks of the week and its most affected stations (the main app's blocks)", () => {
  const NOW_W = new Date("2026-12-01T18:45:00Z");
  const meta = (families: string[]) => {
    const m = snapshotOf<{ meta: BlockRead["meta"] }>("listStateRoadConditions")?.meta as BlockRead["meta"];
    return { ...m, attribution: [...m.attribution.filter((a) => families.includes(a.family)), ...(families.includes("roadworks_akd") ? [{ ...m.attribution[0], family: "roadworks_akd" } as BlockRead["meta"]["attribution"][number]] : [])], notesByFamily: {} };
  };
  const blockOfW = (data: unknown, families: string[]): BlockRead => ({ data, meta: meta(families), heldMs: 0, stale: false });
  const sit = (id: string, road: string, from: string, family = "autobahn", kind = "roadworks") => ({ id, kind, severity: null, road, roadType: "motorway", direction: "unknown", directionText: null, location: { lat: 51, lon: 7 }, validity: { from, until: null }, lanes: null, delayMin: null, lengthM: null, headline: `${road} Beispielbaustelle ${id}`, description: null, textLanguage: "de", subtitle: null, blocked: false, closureScope: null, position: null, sourceFamily: family });
  const W = BLOCKS_COPY.de.state;

  it("lists the roadworks and closures that begin after now and within seven days, the earliest first, five shown and the rest counted", () => {
    const rows = [
      sit("a", "A1", "2026-12-01T10:00:00Z"),
      sit("b", "A3", "2026-12-03T06:00:00Z"),
      sit("c", "A1", "2026-12-02T06:00:00Z", "roadworks_akd"),
      sit("d", "A4", "2026-12-09T06:00:00Z"),
      sit("e", "A2", "2026-12-04T06:00:00Z"),
      sit("f", "A43", "2026-12-05T06:00:00Z"),
      sit("g", "A44", "2026-12-06T06:00:00Z"),
      sit("h", "A45", "2026-12-07T06:00:00Z"),
      sit("i", "A46", "2026-12-02T08:00:00Z", "autobahn", "closure"),
      sit("j", "A47", "2026-12-02T09:00:00Z", "autobahn", "jam"),
    ];
    const html = weekBlock("de", "05", blockOfW({ situations: rows }, ["autobahn", "roadworks_akd"]), NOW_W);
    expect(text(one(html, "h3"))).toBe(W.weekHead);
    // every one listed (2026-12-15: five, then "+1 more"): five open, the others in the fold that names all seven
    expect(all(html, "li").map((x) => text(x).split(" ")[0])).toEqual(["A1", "A46", "A3", "A2", "A43", "A44", "A45"]);
    expect(all(html, ".statepage__more li").map((x) => text(x).split(" ")[0])).toEqual(["A44", "A45"]);
    expect(text(one(html, ".statepage__more summary"))).toBe(fill(BLOCKS_COPY.de.mw.cards.showAll, { n: 7 }));
    expect(html).not.toContain("+1");
    expect(text(one(html, ".credit--note"))).toBe(W.akd.note);
    expect(all(html, "a").filter((x) => x.attrs["translate"] === "no").map((x) => x.attrs["href"])).toEqual(["/de/autobahn/a1", "/de/autobahn/a46", "/de/autobahn/a3", "/de/autobahn/a2", "/de/autobahn/a43", "/de/autobahn/a44", "/de/autobahn/a45"]);
  });

  it("at the same start the road decides, then the id; under the cap and with no estimate, no count and no method line", () => {
    const at = "2026-12-03T06:00:00Z";
    const html = weekBlock("de", "05", blockOfW({ situations: [sit("c", "A3", at), sit("z", "A1", at), sit("b", "A3", at)] }, ["autobahn"]), NOW_W);
    expect(all(html, "li").map((x) => text(x).split(" ")[0])).toEqual(["A1", "A3", "A3"]);
    expect(all(html, "li").map((x) => (/Beispielbaustelle (\w)/u.exec(text(x)) ?? [])[1])).toEqual(["z", "b", "c"]);
    expect(first(html, ".statepage__more")).toBeNull();
    expect(first(html, ".statepage__method")).toBeNull();
  });

  it("says none, and a failed read, each as itself", () => {
    expect(text(one(weekBlock("de", "05", blockOfW({ situations: [sit("a", "A1", "2026-11-30T10:00:00Z")] }, ["autobahn"]), NOW_W), ".statepage__none"))).toBe(fill(W.weekNone, { land: "Nordrhein-Westfalen" }));
    expect(text(one(weekBlock("de", "05", null, NOW_W), ".statepage__failed"))).toBe(W.sectionFailed);
    expect(text(one(stationsBlock("de", "05", null), ".statepage__failed"))).toBe(W.sectionFailed);
  });

  it("cuts the national ranked stations to the Land's by district, five at most, those with cancellations or delays, each a link with its chips", () => {
    const st = (name: string, districtCode: string, cancelled: number, late: number, slug: string | null) => ({ id: name, name, slug, districtCode, cancelled, late, alerts: 0, liftsOut: 0, sourceFamily: "delfi_static" });
    const data = [st("Beispiel Hbf", "05111", 3, 2, "beispiel-hbf"), st("Anderswo Hbf", "09162", 9, 9, "anderswo-hbf"), st("Musterbahnhof", "05315", 0, 4, null), st("Ruhig Bf", "05124", 0, 0, "ruhig-bf")];
    const html = stationsBlock("de", "05", blockOfW(data, ["delfi_static"]));
    expect(text(one(html, "h3"))).toBe(W.stationsHead);
    expect(all(html, ".sttop__n").map(text)).toEqual(["Beispiel Hbf", "Musterbahnhof"]);
    expect(all(html, "a.sttop").map((x) => x.attrs["href"])).toEqual(["/de/station/beispiel-hbf"]);
    expect(all(html, ".sttop__chip").map((x) => x.attrs["data-kind"])).toEqual(["cancelled", "late", "late"]);
    expect(text(one(stationsBlock("de", "05", blockOfW([st("Anderswo Hbf", "09162", 9, 9, "anderswo-hbf")], ["delfi_static"])), ".statepage__none"))).toBe(fill(W.stationsNone, { land: "Nordrhein-Westfalen" }));
  });

  /** SYNTHETIC: one attribution row per family, each its own publisher, so a credit line names exactly the families kept. */
  const credited = (data: unknown, families: readonly string[]): BlockRead => {
    const m = meta(["autobahn"]);
    const row = m.attribution[0] as BlockRead["meta"]["attribution"][number];
    return { data, meta: { ...m, attribution: families.map((f) => ({ ...row, family: f, text: `Daten: Herausgeber ${f}`, publisher: `Herausgeber ${f}` })) }, heldMs: 0, stale: false };
  };
  const creditLine = (html: string): string => all(html, "p.credit").map((x) => text(x)).join(" ");

  it("viafrei-web#100: when the API refuses the Land's parameters, the week and the stations say unreadable, never the unfiltered lists", async () => {
    const refused = () => problem(400, "invalid-parameter");
    const { html } = await page("de", { listStateRoadConditions: (u) => (u.searchParams.has("starting") ? refused() : roadsFor(FIELDS)(u)), listAffectedStations: refused });
    const t = BLOCKS_COPY.de.state;
    for (const sel of [".statepage__week", ".statepage__stations"]) expect(first(html, sel)).toBeNull();
    expect(all(html, ".statepage__failed").map(text).filter((x) => x === t.sectionFailed).length).toBeGreaterThanOrEqual(2);
  });

  it("viafrei-web#100: credits only the families of the stations shown; a row naming none credits every family", () => {
    const st = (name: string, cancelled: number, families?: string[]) => ({ id: name, name, slug: null, districtCode: "05111", cancelled, late: 0, alerts: 0, liftsOut: 0, ...(families === undefined ? {} : { families }) });
    const shown = creditLine(stationsBlock("de", "05", credited([st("Eins Hbf", 2, ["fa", "fb"]), st("Zwei Hbf", 1, ["fa"]), st("Still Bf", 0, ["fc"])], ["fa", "fb", "fc", "fd"])));
    expect(shown).toContain("Herausgeber fa");
    expect(shown).toContain("Herausgeber fb");
    expect(shown).not.toContain("Herausgeber fc");
    expect(shown).not.toContain("Herausgeber fd");
    const older = creditLine(stationsBlock("de", "05", credited([st("Eins Hbf", 2, ["fa"]), st("Zwei Hbf", 1)], ["fa", "fb", "fc"])));
    for (const f of ["fa", "fb", "fc"]) expect(older).toContain(`Herausgeber ${f}`);
    const none = creditLine(stationsBlock("de", "05", credited([st("Still Bf", 0, ["fa"])], ["fa", "fb"])));
    for (const f of ["fa", "fb"]) expect(none).toContain(`Herausgeber ${f}`);
  });

  it("viafrei-web#100: a plan that began yesterday and is next in force tomorrow is listed from tomorrow (the API's next window)", () => {
    const html = weekBlock("de", "05", blockOfW({ situations: [sit("nacht", "A1", "2026-12-02T20:00:00Z")] }, ["autobahn"]), NOW_W);
    expect(all(html, "li").map((x) => text(x).split(" ")[0])).toEqual(["A1"]);
    expect(first(html, ".statepage__none")).toBeNull();
  });

  it("viafrei-web#100: under the map, the Land's motorways as links in road order, credited with their families; nothing without them", () => {
    const mw = (road: string, states: string[], sourceFamily: string | null = "fa") => ({ road, name: road, states, ...(sourceFamily === null ? {} : { sourceFamily }) });
    const html = mapRoads("de", "05", credited([mw("A43", ["05"]), mw("A3", ["05", "06"], "fb"), mw("A7", ["03"], "fc"), mw("A1", ["05"])], ["fa", "fb", "fc"]));
    expect(text(one(html, "h3"))).toBe(fill(W.mapRoads, { land: "Nordrhein-Westfalen" }));
    expect(all(html, ".statepage__maproads a").map((x) => [text(x), x.attrs["href"]])).toEqual([["A1", "/de/autobahn/a1"], ["A3", "/de/autobahn/a3"], ["A43", "/de/autobahn/a43"]]);
    expect(creditLine(html)).not.toContain("Herausgeber fc");
    expect(creditLine(mapRoads("de", "05", credited([mw("A1", ["05"], null)], ["fa", "fc"])))).toContain("Herausgeber fc");
    expect(mapRoads("de", "05", credited([mw("A7", ["03"])], ["fa"]))).toBe("");
    expect(mapRoads("de", "05", undefined)).toBe("");
    expect(text(one(mapRoads("de", "05", null), "p"))).toBe(W.sectionFailed);
    expect(mapRoads("de", "05", credited({ roads: [] }, ["fa"]))).toBe("");
  });
});

describe("the Land page's readers of malformed rows (SYNTHETIC rows)", () => {
  it("the API's lamp: yellow is amber, anything unknown is unknown; a slug that is no Land is no page", () => {
    expect(["red", "amber", "green", "yellow", "blue", null].map(lampOf)).toEqual(["red", "amber", "green", "amber", "unknown", "unknown"]);
    expect(stateCodeOf("atlantis")).toBeNull();
  });

  it("a situation without a road or a kind, a warning without a level, a punctuality row without its trips, a town without a name: each left out", () => {
    const roads = roadsBody();
    const d = roads.data as { situations: unknown[] };
    const sit = d.situations[0] as Record<string, unknown>;
    d.situations = [null, { ...sit, road: null }, { ...sit, kind: "" }, { ...sit, id: "fixture:rw", kind: "roadworks", road: "A1", validity: null, location: null }];
    const nat = nationalBody();
    const nd = nat.data as { punctuality: Record<string, unknown>[] };
    const city = { ...(nd.punctuality.find((r) => r["level"] === "city") ?? {}), code: "05111000", name: "Beispielstadt", trips: 900, late: 300, slug: "../x" };
    nd.punctuality = [null as unknown as Record<string, unknown>, { ...city, trips: null }, city];
    const weather = snap("listStateWeatherWarnings");
    (weather.data as Record<string, unknown>)["events"] = [null, { event: "FROST", level: null, cells: 2 }, { event: "FROST", level: 2, cells: 4 }];
    const facts = exampleOf<Env>("getStateFacts");
    const fd = facts.data as Record<string, unknown>;
    fd["cities"] = [null, { name: " " }, { name: "Beispielstadt", slug: "beispielstadt", lamp: null }];
    const html = render("de", { roads: blockOf(roads), national: blockOf(nat), weather: blockOf(weather), facts: blockOf(facts) });
    // the one roadworks report is a top item, linked to its motorway
    expect(first3(html)).toContain(PAGE_HEAD_COPY.de.what.roadworks);
    expect(first(first3(html), 'a[href="/de/autobahn/a1"]')).not.toBeNull();
    expect(all(card(html, "weather"), ".statepage__warn").map((e) => text(e))).toEqual([`FROST · ${fill(BLOCKS_COPY.de.state.weatherRow, { level: 2, n: 4 })}`]);
    const rail = card(html, "rail");
    expect(all(rail, ".statepage__railcities li").length).toBe(1);
    // a slug that is no place page's names the city without a link
    expect(first(rail, ".statepage__railcities a")).toBeNull();
    expect(all(card(html, "cities"), ".statepage__cities li").map((e) => text(e))).toEqual(["Beispielstadt"]);
  });

  it("the towns card: a town without a lamp is its name alone, no counts; no towns, no card", () => {
    const facts = exampleOf<Env>("getStateFacts");
    const r = blockOf({ ...facts, data: { ...(facts.data as object), cities: [{ name: "Beispielstadt", slug: "beispielstadt", lamp: null, counts: { closures: 1 } }] } });
    const h = citiesCard("en", r);
    expect(all(h, ".statepage__cities li").map((e) => e.attrs["class"] ?? "")).toEqual([""]);
    expect(h).not.toContain("statepage__method");
    expect(citiesCard("en", blockOf({ ...facts, data: { cities: [] } }))).toBe("");
    expect(citiesCard("en", blockOf({ ...facts, data: [] }))).toBe("");
  });
});

describe("the Land page's orders and its parts left out (SYNTHETIC rows)", () => {
  it("the longest jams: by length, then by delay, then by road; one without a length after those with one", () => {
    const jam = (id: string, road: string, lengthM: number | null, delayMin: number | null) => ({ id, kind: "jam", road, sourceFamily: "autobahn", headline: null, subtitle: null, lengthM, delayMin, validity: { from: "2026-12-01T18:00:00Z" }, location: null });
    const r = blockOf({ ...jamsOf(), data: { situations: [jam("a", "A3", 2000, 10), jam("b", "A1", 2000, 10), jam("c", "A4", 2000, 30), jam("d", "A2", null, 60), jam("e", "A5", 5000, null)] } });
    expect(longestJams(r).map((s) => s.id)).toEqual(["e", "c", "b", "a", "d"]);
  });

  it("a jam without its length, delay or start: its row and its first-screen item say only what is given", () => {
    const jam = { id: "j", kind: "jam", road: "A1", sourceFamily: "autobahn", headline: "Stau", subtitle: null, lengthM: null, delayMin: null, validity: { from: null }, location: null };
    const r = blockOf({ ...jamsOf(), data: { situations: [jam] } });
    const traffic = trafficCard("en", "05", reads({ jams: r }), NOW);
    const row = all(traffic, ".statepage__jams li").map(text);
    expect(row).toHaveLength(1);
    expect(row[0]).not.toMatch(/\d+ (?:km|m)\b|min|since/u);
    // the first screen's item: the jam on its road, no delay and no start
    const head = stateFirstHtml("en", "05", reads({ jams: r }), NOW);
    expect(all(head, "a").map((x) => x.attrs["href"])).toContain("/en/autobahn/a1");
    expect(head.replace(/<[^>]+>/gu, " ")).not.toMatch(/\d+ min\b/u);
  });

  it("a jam on no stretch says its municipality in the first block, linked where it has a page; none when the answer names none", () => {
    const near = { id: "16062008", name: "Ellrich", slug: "ellrich", district: "Nordhausen", inside: true, distanceM: 0 };
    const jam = { id: "j", kind: "jam", road: "A1", sourceFamily: "autobahn", headline: "Stau", validity: { from: null }, lengthM: 900, position: null };
    const where = (o: Record<string, unknown>) => {
      const roads = roadsBody();
      const head = stateFirstHtml("de", "05", reads({ roads: blockOf({ ...roads, data: { ...(roads.data as Record<string, unknown>), situations: [] } }), jams: blockOf({ ...jamsOf(), data: { situations: [{ ...jam, ...o }] } }) }), NOW);
      const row = all(head, "li").find((x) => text(x).includes("A1") && text(x).includes("Stau"));
      if (row === undefined) throw new Error("no row of the jam");
      return [/A1(?: · .*Ellrich)?/u.exec(text(row))?.[0], all(head, "a").filter((x) => x.attrs["href"] === "/de/place/ellrich").length];
    };
    expect(where({ nearMunicipality: near })).toEqual(["A1 · in Ellrich", 1]);
    expect(where({ nearMunicipality: { ...near, slug: null, inside: false } })).toEqual(["A1 · bei Ellrich", 0]);
    expect(where({})).toEqual(["A1", 0]);
    // a stretch goes before it
    expect(where({ nearMunicipality: near, position: { junctionFrom: "AS Nord", junctionTo: null } })).toEqual(["A1", 0]);
  });

  it("the motorways: most closures first, then jams, then all reports, then the road; roads without a report left out", () => {
    const road = (r: string, closures: number, jams: number, warnings: number) => ({ road: r, closures, jams, warnings, roadworks: 0 });
    const body = roadsBody();
    (body.data as Record<string, unknown>)["roads"] = [road("A3", 1, 0, 0), road("A1", 1, 0, 0), road("A4", 1, 2, 0), road("A2", 0, 2, 5), road("A40", 0, 2, 1), road("A57", 0, 0, 0)];
    const html = trafficCard("de", "05", reads({ roads: blockOf(body) }), NOW);
    expect(all(html, ".statepage__roads li a").map(text)).toEqual(["A4", "A1", "A3", "A2", "A40"]);
  });

  it("the most-late towns: by share, then by the trips counted, then by code; a town without a name is said by its code", () => {
    const nat = nationalBody();
    const city = (code: string, trips: number, late: number, name: string | null = `Beispielstadt ${code}`) => ({ level: "city", code, name, trips, late, slug: null, sourceFamily: "tripupdates" });
    (nat.data as { punctuality: unknown[] }).punctuality = [city("05111000", 100, 10), city("05112000", 200, 20), city("05113000", 200, 20, null), city("05114000", 50, 25)];
    const html = railCard("de", "05", reads({ national: blockOf(nat) }), NOW);
    expect(all(html, ".statepage__railcities li").map((x) => text(x).split(" · ")[0])).toEqual(["Beispielstadt 05114000", "Beispielstadt 05112000", "05113000", "Beispielstadt 05111000"]);
  });

  it("the facts: no capital and no neighbour, no line for either; the area alone", () => {
    const html = factsCard("de", "05", blockOf({ ...exampleOf<Env>("getStateFacts"), data: { state: "05", areaKm2: 34_112.44, capitals: [], neighbours: ["17", 3] } }));
    expect(all(html, ".statepage__facts li").map(text)).toEqual(["Fläche: 34.112,44 km²"]);
  });

  it("the alerts: no more than the page shows, no count of the rest", () => {
    const s = snap("listStateServiceAlerts");
    const html = railCard("de", "05", reads({ alerts: blockOf({ ...s, data: { state: "05", alerts: [{ header: "Störung 1", lines: [], sourceFamilies: ["service_alerts_siri_sx"], until: null }], total: 1 } }) }), NOW);
    expect(all(html, ".statepage__alerts li")).toHaveLength(1);
    expect(first(html, ".statepage__more")).toBeNull();
  });
});

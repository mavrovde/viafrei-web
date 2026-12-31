/**
 * Old data on the cards of the place, station, motorway and Land pages: one line, "Stand 06:35, möglicherweise
 * veraltet", with the oldest time of the sources whose rows it shows, where the API calls their data old
 * (`meta.freshness[].stale`); who they are, each with its own time, stands inside its line of sources. The rows stay, and no lamp is green on old data.
 */
import { describe, expect, it } from "vitest";
import { all, parse, text as textOf, type El } from "@viafrei/design/testing";
import { berlinWhen, staleHtml, staleSourcesHtml, type BlockRead } from "../src/blocks/common.js";
import { BLOCKS_COPY, fill } from "../src/blocks/copy.js";
import { cardSourcesRewriter } from "../src/lib/card-sources.js";
import { madeOf, oneOfThem, overviewOf } from "../src/lib/sources-line.js";
import { creditsFor } from "../src/shared/answer-credits.js";
import { crossingsCard } from "../src/features/motorway/crossings.js";
import { fetchMotorwayPageFromApi } from "../src/features/motorway/read.js";
import { weatherCard as motorwayWeather } from "../src/features/motorway/weather.js";
import { renderPlaceCards } from "../src/features/place/set.js";
import { firstReason } from "../src/blocks/place-cards.js";
import type { PlaceCardReads } from "../src/features/place/reads.js";
import { firstHtml } from "../src/features/station/figures.js";
import { sectionsOf } from "../src/features/station/sections.js";
import { citiesCard as stateCities } from "../src/features/state/facts.js";
import { weatherCard as stateWeather } from "../src/features/state/warnings.js";
import { LIVE_LANGS as LANGS, type Lang } from "../src/site/pages.js";
import { createApiCache, createApiLimiter } from "../src/api/cache.js";
import { API_BASE, createApiMock, exampleOf, snapshotOf } from "./api-mock.js";

const NOW = new Date("2026-12-22T08:35:00Z");
const SINCE = "2026-12-22T05:35:00.000Z";
const EARLIER = "2026-12-22T04:10:00.000Z";
type Credit = BlockRead["meta"]["attribution"][number];
type Body = { data: unknown; meta: BlockRead["meta"] };
type Fresh = { family: string; dataAsOf: string | null; stale: boolean };
const text = (x: string | El): string => textOf(typeof x === "string" ? parse(x).root : x);

const old = (family: string, dataAsOf: string | null = SINCE): Fresh => ({ family, dataAsOf, stale: true });
const live = (family: string): Fresh => ({ family, dataAsOf: NOW.toISOString(), stale: false });
function read(op: string, freshness: readonly Fresh[], data?: Record<string, unknown>, stale = false): BlockRead {
  const s = structuredClone(snapshotOf<Body>(op) ?? exampleOf<Body>(op));
  return { data: data === undefined ? s.data : { ...(s.data as object), ...data }, meta: { ...s.meta, notesByFamily: {}, generatedAt: NOW.toISOString(), freshness }, heldMs: 0, stale };
}
/** The same answer with every source it credits old. */
const allOld = (r: BlockRead): BlockRead => ({ ...r, meta: { ...r.meta, freshness: r.meta.attribution.map((a) => old(a.family)) } });
const allLive = (r: BlockRead): BlockRead => ({ ...r, meta: { ...r.meta, freshness: r.meta.attribution.map((a) => live(a.family)) } });
const lineAt = (lang: Lang, at: string): string => fill(BLOCKS_COPY[lang].sources.old, { t: berlinWhen(lang, new Date(at), NOW) });
/** As a part of a page leaves. */
const leaves = (html: string): string => {
  const r = cardSourcesRewriter(false);
  return r.piece(html) + r.rest();
};
const lines = (html: string): string[] => all(leaves(html), "p.fresh--stale").map((x) => text(x));
const inside = (html: string): string[] => all(leaves(html), ".sources__list .credit__old").map((x) => text(x));

const credit = (family: string, t: string): Credit => ({ ...(snapshotOf<Body>("getWeatherRisk")!.meta.attribution[0] as Credit), family, text: t });
const A = credit("source_a", "Datenbasis: Stadt Musterhausen");
const A2 = credit("source_a2", "Datenbasis: Stadt Musterhausen");
const B = credit("source_b", "Datenbasis: Landkreis Beispiel");
const answer = (attribution: readonly Credit[], freshness: readonly Fresh[], stale = false): BlockRead => ({ data: {}, meta: { ...snapshotOf<Body>("getWeatherRisk")!.meta, generatedAt: NOW.toISOString(), attribution, freshness, notesByFamily: {} }, heldMs: 0, stale });

describe("the line", () => {
  it.each(LANGS)("says the Stand and that it may be out of date, in the page's language (%s)", (lang) => {
    const html = staleSourcesHtml(lang, answer([A], [old("source_a")]), [A]);
    expect(lines(html)).toEqual([lineAt(lang, SINCE)]);
    expect(lineAt(lang, SINCE)).toContain(berlinWhen(lang, new Date(SINCE), NOW));
    expect(all(html, "time")[0]?.attrs["datetime"]).toBe(SINCE);
    // its own words in every language, never the English ones
    if (lang !== "en") expect(BLOCKS_COPY[lang].sources.old).not.toBe(BLOCKS_COPY.en.sources.old);
    expect(BLOCKS_COPY[lang].sources.old.split("{t}")).toHaveLength(2);
  });

  it("is one, with the oldest instant and no name; inside, one per publisher with its own", () => {
    const r = answer([A, A2, B], [old("source_a"), old("source_a2", EARLIER), live("source_b")]);
    expect(lines(staleSourcesHtml("de", r, [A, A2, B]))).toEqual([lineAt("de", EARLIER)]);
    expect(inside(staleSourcesHtml("de", r, [A, A2, B]))).toEqual([`Stadt Musterhausen · ${lineAt("de", EARLIER)}`]);
    const both = answer([A, B], [old("source_a"), old("source_b", EARLIER)]);
    for (const list of [[A, B], [B, A]]) expect([lines(staleSourcesHtml("de", both, list)), inside(staleSourcesHtml("de", both, list)).sort()]).toEqual([[lineAt("de", EARLIER)], [`Landkreis Beispiel · ${lineAt("de", EARLIER)}`, `Stadt Musterhausen · ${lineAt("de", SINCE)}`]]);
  });

  it("is absent for current sources and for an old source the card does not show", () => {
    expect(staleSourcesHtml("de", answer([A, B], [live("source_a"), live("source_b")]), [A, B])).toBe("");
    expect(staleSourcesHtml("de", answer([A, B], [live("source_a"), old("source_b")]), [A])).toBe("");
  });

  it("a source never known current has no time to say", () => {
    expect(lines(staleSourcesHtml("de", answer([A], [old("source_a", null)]), [A]))).toEqual([BLOCKS_COPY.de.mw.panels.state.stale]);
  });

  it("is the same line for the site's own copy past its life", () => {
    expect(lines(staleHtml("de", answer([A], [{ family: "source_a", dataAsOf: SINCE, stale: false }], true), NOW))).toEqual([lineAt("de", SINCE)]);
    expect(staleHtml("de", answer([A], [old("source_a")]), NOW)).toBe("");
  });

  it("a time that is no date is left out, and never fails the card", () => {
    const word = BLOCKS_COPY.de.mw.panels.state.stale;
    expect(lines(staleSourcesHtml("de", answer([A], [old("source_a", "soon")]), [A]))).toEqual([word]);
    const r = answer([A], [], true);
    expect(lines(staleHtml("de", { ...r, meta: { ...r.meta, asOf: null, generatedAt: "soon" } } as BlockRead, NOW))).toEqual([word]);
  });

  it("a copy kept across midnight says the date, not a clock time that reads as today's", () => {
    // generated yesterday at 23:50 in Berlin, kept for nine hours: "06:35" of that day is yesterday's
    const kept = { ...answer([A], [old("source_a", "2026-12-21T05:35:00Z")], true), heldMs: 9 * 3_600_000 };
    const r: BlockRead = { ...kept, meta: { ...kept.meta, generatedAt: "2026-12-21T22:50:00Z" } };
    expect(lines(staleSourcesHtml("de", r, [A]))).toEqual([lineAt("de", "2026-12-21T05:35:00Z")]);
    expect(lineAt("de", "2026-12-21T05:35:00Z")).toContain("21. Dez.");
    expect(lines(staleSourcesHtml("de", { ...r, heldMs: 0 }, [A]))[0]).not.toContain("21. Dez.");
  });

  it("speaks of the rows shown: not of a source that was only asked, without a time where nobody says whose they are", () => {
    const r = answer([A, B], [old("source_a"), old("source_b", EARLIER)]);
    const [a, b] = [creditsFor("de", r, new Set(["source_a"])), creditsFor("de", r, new Set(["source_b"]))];
    const word = BLOCKS_COPY.de.mw.panels.state.stale;
    expect(lines(a + overviewOf(b)), "the row's own time, not the older one of the source without a row").toEqual([lineAt("de", SINCE)]);
    expect(lines(a + oneOfThem(b))).toEqual([lineAt("de", SINCE)]);
    expect(lines(oneOfThem(a + b))).toEqual([word]);
    expect(lines(overviewOf(a + b)), "no row at all").toEqual([word]);
    const current = creditsFor("de", allLive(r), new Set(["source_a"]));
    expect(lines(current + overviewOf(b)), "current rows are not called old").toEqual([]);
    expect([lines(current + madeOf(b)), lines(madeOf(a + b))], "nor beside a figure made of many").toEqual([[], [word]]);
    expect(lines(current + oneOfThem(b))).toEqual([word]);
    expect(lines(oneOfThem(current) + overviewOf(b))).toEqual([]);
    for (const x of [a + overviewOf(b), overviewOf(a + b), current + overviewOf(b)]) expect(inside(x).some((l) => l.startsWith("Landkreis Beispiel · "))).toBe(true);
    // one publisher asked in one place and shown in another is shown
    for (const x of [overviewOf(a) + a, a + overviewOf(a)]) expect(lines(x)).toEqual([lineAt("de", SINCE)]);
  });
  it("is not said twice where the card is a kept copy and says so", () => {
    const r = answer([A], [old("source_a")], true);
    expect(lines(staleHtml("de", r, NOW) + creditsFor("de", r, new Set(["source_a"])))).toHaveLength(1);
  });

  it("stands in view before the credits, never behind the sources' disclosure", () => {
    const r = answer([A, B], [old("source_b"), live("source_a")]);
    const foot = leaves(creditsFor("de", r, new Set(["source_a", "source_b"])));
    expect(foot.startsWith('<p class="pcard__note fresh fresh--stale">')).toBe(true);
    expect(all(foot, "details p.fresh--stale")).toHaveLength(0);
  });
});

const none: PlaceCardReads = { roads: null, weather: null, parking: null, lorry: null, charging: null, nearby: null, stops: null, speed: null };
const place = (lang: Lang, o: Partial<PlaceCardReads>): string => leaves(renderPlaceCards(lang, { ...none, ...o }, { label: "Köln", slug: "koeln", now: NOW }));
const cardOf = (html: string, id: string): El => {
  const e = all(html, `#${id}`)[0];
  if (e === undefined) throw new Error(`no ${id}`);
  return e;
};
/** A card's rows, without its freshness: what must stay when its source is old. */
const rowsOf = (html: string): number => all(html, "li").length;

describe("the place and station cards", () => {
  const READS: readonly (readonly [keyof PlaceCardReads & string, string, string])[] = [
    ["roads", "listRoadConditions", "pcard-roads"],
    ["parking", "listParkingOptions", "pcard-parking"],
    ["charging", "listChargingOptions", "pcard-charging"],
    ["stops", "listStopBoards", "pcard-stations"],
    ["nearby", "listNearby", "pcard-motorways"],
  ];
  it.each(READS)("%s: the old source's line stands on its card, every row stays", (key, op, id) => {
    const r = read(op, []);
    const before = place("de", { [key]: allLive(r) });
    const after = place("de", { [key]: allOld(r) });
    expect(all(cardOf(before, id), "p.fresh--stale")).toHaveLength(0);
    const said = all(cardOf(after, id), "p.fresh--stale").map((x) => text(x));
    expect(said).toEqual([lineAt("de", SINCE)]);
    expect(all(cardOf(after, id), "li")).toHaveLength(all(cardOf(before, id), "li").length);
  });

  it("no green lamp on old reports: the Ampel is yellow and says since when, a neighbour's lamp is not green", () => {
    const green = { lamp: "green", lampReasons: [], situations: [] };
    const weather = allLive(read("getWeatherRisk", [], { lamp: "green", warnings: [], roadForecast: [] }));
    const reason = fill(BLOCKS_COPY.de.mw.ampel.sight.autobahnStale, { t: berlinWhen("de", new Date(SINCE), NOW) });
    expect(all(place("de", { weather, roads: read("listRoadConditions", [live("autobahn")], green) }), "#place-ampel")[0]?.attrs["class"]).toContain("ampel--green");
    for (const roads of [read("listRoadConditions", [old("autobahn")], green), read("listRoadConditions", [{ ...old("autobahn"), stale: false }], green, true)]) {
      expect(all(place("de", { weather, roads }), "#place-ampel")[0]?.attrs["class"]).toContain("ampel--yellow");
      expect(firstReason("de", roads, weather, NOW)?.text).toBe(reason);
    }
  });
});

describe("the station page's own block", () => {
  it("a page kept past its life: a green lamp is yellow for its limited sight, and no line stands green", () => {
    const page = read("getStationPage", []);
    const s = structuredClone(sectionsOf(page.data)) as unknown as Record<string, Record<string, unknown>>;
    s["rail_ampel"] = { ...s["rail_ampel"], railAmpel: { lamp: "green", reasons: [], lines: [{ line: "S 6", lamp: "green", long: false }, { line: "RE 1", lamp: "red", long: false }] } };
    const html = (stale: boolean): string => firstHtml("de", { ...page, stale }, s as unknown as Parameters<typeof firstHtml>[2], null, NOW, null, { board: "", lifts: "", alerts: "" }, "");
    expect(all(html(false), "#station-status")[0]?.attrs["class"]).toContain("statusline--green");
    expect(all(html(false), ".railampel__line")).toHaveLength(2);
    expect(all(html(true), "#station-status")[0]?.attrs["class"]).toContain("statusline--amber");
    expect(text(html(true))).toContain(BLOCKS_COPY.de.station.rail.sight);
    expect(all(html(true), ".railampel__line")).toHaveLength(1);
  });
});

describe("the motorway page", () => {
  it("the reports, the parking and the charging of old sources keep their rows and say it", async () => {
    const OPS = ["getMotorwayConditions", "listMotorwayParking", "listMotorwayCharging"] as const;
    const page = async (stale: boolean): Promise<string> => {
      const body = (id: string): Body => {
        const b = structuredClone(snapshotOf<Body>(id) ?? exampleOf<Body>(id));
        return { ...b, meta: { ...b.meta, freshness: b.meta.attribution.map((a) => (stale && a.family !== "autobahn" ? { ...old(a.family), ageS: 9999, staleAfterS: 900, lastCheckedAt: SINCE } : { ...live(a.family), ageS: 0, staleAfterS: 900, lastCheckedAt: NOW.toISOString() })) } };
      };
      // the road's course, without which no card stands along it
      const list = snapshotOf<{ data: object[]; meta: unknown }>("listMotorways")!;
      const EXITS = [{ id: "a3-1", number: "1", name: "Elten", lat: 51.88, lon: 6.18 }, { id: "a3-117", number: "117", name: "Passau-Nord", lat: 48.6, lon: 13.38 }];
      const listMotorways = () => ({ status: 200, body: { ...list, data: [{ ...list.data[0], road: "A3", name: "A3", exits: EXITS }] } });
      const m = createApiMock({ respond: { listMotorways, ...Object.fromEntries(OPS.map((id) => [id, () => ({ status: 200, body: body(id) })])) } });
      const cache = createApiCache({ baseUrl: API_BASE, fetchImpl: m.fetch, env: {}, limiter: createApiLimiter(22) });
      const r = await fetchMotorwayPageFromApi("de", "A3", cache, {}, () => NOW);
      if (r.kind !== "page") throw new Error(`no page: ${r.kind}`);
      return leaves(r.html);
    };
    const [before, after] = [await page(false), await page(true)];
    const mine = (html: string): string[] => all(html, "p.fresh--stale").map((x) => text(x)).filter((x) => x.includes("möglicherweise veraltet"));
    expect(mine(before)).toEqual([]);
    for (const id of ["mwk-closures", "mwk-parking", "mwk-charging"]) {
      expect(all(cardOf(after, id), "li").length, id).toBe(all(cardOf(before, id), "li").length);
    }
    for (const id of ["mwk-parking", "mwk-charging"]) expect(all(cardOf(after, id), "p.fresh--stale").length, id).toBe(1);
  });

  it("the old warnings' line stands on the weather card; the lamps beside a crossing are not green on old data", () => {
    const w = { ...read("getWeatherRisk", []), data: { road: "A3", warnings: [] } };
    expect(lines(motorwayWeather("de", allOld(w), NOW)).length).toBeGreaterThan(0);
    expect(lines(motorwayWeather("de", allLive(w), NOW))).toEqual([]);
    const x = read("listMotorwayCrossings", [live("autobahn")]);
    const rows = (x.data as { roads: object[] }[]).map((c) => ({ ...c, roads: c.roads.map((o) => ({ ...o, lamp: "green" })) }));
    const greens = (r: BlockRead): number => all(crossingsCard("de", "A3", r, NOW), ".mwc__other .mw-lamp--green").length;
    expect(greens({ ...x, data: rows })).toBeGreaterThan(0);
    expect(greens({ ...x, data: rows, meta: { ...x.meta, freshness: [old("autobahn")] } })).toBe(0);
    expect(greens({ ...x, data: rows, stale: true })).toBe(0);
  });
});

describe("the Land page", () => {
  it("a card's old source is said over its credits; a town's lamp is never green on it", () => {
    const w = read("listStateWeatherWarnings", []);
    const before = stateWeather("de", "05", allLive(w), NOW);
    const after = stateWeather("de", "05", allOld(w), NOW);
    expect(lines(before)).toEqual([]);
    expect(lines(after).some((x) => x.includes(lineAt("de", SINCE)))).toBe(true);
    expect(rowsOf(after)).toBe(rowsOf(before));
    const facts = read("getStateFacts", []);
    const cities = ((facts.data as { cities: object[] }).cities).map((c) => ({ ...c, lamp: "green" }));
    const html = (r: BlockRead): string => stateCities("de", { ...r, data: { ...(facts.data as object), cities } });
    expect(all(html(allLive(facts)), ".statepage__city--green").length).toBe(cities.length);
    const oldLamps = { ...facts, meta: { ...facts.meta, freshness: [old("autobahn")] } };
    expect(all(html(oldLamps), ".statepage__city--green")).toHaveLength(0);
    expect(all(html(oldLamps), ".statepage__city--unknown")).toHaveLength(cities.length);
  });
});

/**
 * The station page from viafrei-api renders what today's page renders: its sections in its order, in every live
 * language (`fixtures/todays-station-outline.json`, the outline recorded from today's page's own renderers over its
 * Köln Hbf test page, recorded from the main app at the commit its `_about` names). Each card ported for it is held to today's
 * contents, and each check is shown to turn red on a mutant of the page; a part that was not read says so, never "none".
 * FIXTURES: the RECORDED production answers at Köln (`api-snapshots/`), the proposal's SYNTHETIC register record of
 * Köln Hbf (header, facility flags, stepless access), and the SYNTHETIC rows each case names.
 */
import { readFileSync } from "node:fs";
import { all, first, text, type El } from "@viafrei/design/testing";
import { afterEach, describe, expect, it } from "vitest";
import { createApiCache } from "../src/api/cache.js";
import type { BlockRead } from "../src/blocks/common.js";
import { calendarDay } from "../src/lib/dates.js";
import { BLOCKS_COPY, fill } from "../src/blocks/copy.js";
import { chipsOf } from "../src/features/station/figures.js";
import { renderStationPage } from "../src/features/station/page.js";
import type { StationReads } from "../src/features/station/read.js";
import { sourcesCard } from "../src/features/station/sources.js";
import { STATION_AROUND_ROWS, STATION_CHARGING_CIRCLE, STATION_NEARBY, STATION_PARKING_CHARGING_M } from "../src/features/station/rules.js";
import { sectionsOf } from "../src/features/station/sections.js";
import { liftPlaceFirst } from "../src/lib/place-head.js";
import { resolveStationPageFromApi } from "../src/features/station/resolve.js";
import { departuresOf } from "../src/features/station/departures.js";
import { chipsHtml } from "../src/features/station/chips.js";
import { railLinesHtml, reasonHref, reasonText, STATION_FIRST_DEPARTURES } from "../src/features/station/first.js";
import { lineGroupsOf, linesHereHtml, servedOf } from "../src/features/station/lines-here.js";
import { mapPoint, nearbyMapSvg } from "../src/features/station/stop-map.js";
import { chargingFilterOf, connectorOf, operatorKeyOf, powerBandOf } from "../src/blocks/charging-filter-bar.js";
import { LIVE_LANGS, type Lang } from "../src/site/pages.js";
import { API_BASE, UNRECORDED, createApiMock, exampleOf, problem, snapshotOf, withAddedFields, type ApiMock, type MockReply } from "./api-mock.js";
import { siteCss } from "./site-css.js";

type Outline = readonly { readonly id: string; readonly text: string; readonly h3: readonly string[] }[];
const TODAY = JSON.parse(readFileSync(new URL("./fixtures/todays-station-outline.json", import.meta.url), "utf8")) as { readonly _about: string; readonly station: string; readonly outline: Readonly<Record<string, Outline>> };

type Env = { data: unknown; meta: Record<string, unknown> & { generatedAt: string } };
const snap = (id: string): Env => {
  const s = snapshotOf<Env>(id);
  if (s === undefined) throw new Error(`no recorded ${id}`);
  return structuredClone(s);
};
const ok = (body: unknown): MockReply => ({ status: 200, body });
const NOW = new Date(snap("getStationPage").meta.generatedAt);

type Example = { stationId: string; header: Record<string, unknown>; flags: string[]; steplessAccess: string };
const EXAMPLE = UNRECORDED.keys["getStationPage.stationId"]?.["x-example"] as Example;
type Section = Record<string, unknown> & { id: string };
/** The recorded page answer with the proposal's SYNTHETIC register record of Köln Hbf; `patch` changes its sections. */
const pageOf = (patch: (s: Section[]) => void = () => undefined): Env => {
  const s = snap("getStationPage");
  const secs = (s.data as { sections: Section[] }).sections;
  for (const x of secs) {
    if (x.id === "header") x["header"] = { ...EXAMPLE.header };
    if (x.id === "step_free_now") x["stepFreeNow"] = { ...(x["stepFreeNow"] as object), steplessAccess: EXAMPLE.steplessAccess };
    if (x.id === "parking_charging") x["facilities"] = { ...(x["facilities"] as object), flags: EXAMPLE.flags };
  }
  patch(secs);
  return s;
};
/** The recorded `listNearby` with the needs of its example (the recording holds none), as the station page tests cut it. */
const nearby = (): Env => {
  const s = snap("listNearby");
  const d = s.data as { junctions: unknown[]; junctionsFrom: unknown };
  const needs = (exampleOf<Env>("listNearby").data as { needs: unknown[] }).needs;
  return { ...s, data: { stations: [], junctions: d.junctions, junctionsFrom: d.junctionsFrom, needs } };
};

let mocks: ApiMock[] = [];
afterEach(() => {
  for (const m of mocks) m.assertClean();
  mocks = [];
});
const page = async (lang: Lang, respond: Readonly<Record<string, (url: URL) => MockReply>> = {}) => {
  const m = createApiMock({ fields: ["StopBoard.slug", "StopBoard.pageKeys"], respond: { getStationPage: () => ok(pageOf()), listNearby: () => ok(nearby()), ...respond } });
  mocks.push(m);
  const a = await resolveStationPageFromApi(lang, "koeln-hbf", { cache: createApiCache({ baseUrl: API_BASE, fetchImpl: m.fetch, env: {} }), now: () => NOW });
  if (a.state !== "current") throw new Error(`no page: ${a.state}`);
  return { m, a };
};

const strip = (s: string): string => s.replaceAll(/<[^>]*>/g, "").replaceAll("&amp;", "&").replaceAll("&quot;", '"').replaceAll("&#39;", "'").replaceAll("&lt;", "<").replaceAll("&gt;", ">").replaceAll(/\s+/g, " ").trim();
/** Each h2 in page order, its id, its text and the h3s under it: the recorder's own reading. */
function outlineOf(html: string): Outline {
  const out: { id: string; text: string; h3: string[] }[] = [];
  for (const m of html.matchAll(/<h([23])\b([^>]*)>([\s\S]*?)<\/h\1>/g)) {
    const t = strip(m[3] ?? "");
    if (m[1] === "2") out.push({ id: /\bid="([^"]*)"/.exec(m[2] ?? "")?.[1] ?? "", text: t, h3: [] });
    else out.at(-1)?.h3.push(t);
  }
  return out;
}
const one = (html: string | El, sel: string): El => {
  const e = first(html, sel);
  if (e === null) throw new Error(`no ${sel}`);
  return e;
};
/** The markup of the element with this id, its own closing tag found by depth (cards nest sections). */
function outer(html: string, id: string): string {
  const start = html.search(new RegExp(`<([a-z]+)\\b[^>]*\\bid="${id}"`, "u"));
  if (start < 0) throw new Error(`no #${id}`);
  const tag = /^<([a-z]+)/u.exec(html.slice(start))?.[1] ?? "";
  const re = new RegExp(`<(/?)${tag}\\b[^>]*>`, "gu");
  re.lastIndex = start;
  let depth = 0;
  for (let m = re.exec(html); m !== null; m = re.exec(html)) {
    depth += m[1] === "/" ? -1 : 1;
    if (depth === 0) return html.slice(start, m.index + m[0].length);
  }
  throw new Error(`#${id} not closed`);
}
/** How many children of this tag the element has (the test selectors know descendants only). */
const kids = (e: El, tag: string): number => e.children.filter((c) => "tag" in c && c.tag === tag).length;
/** Each check below holds on the page and fails on its mutant: the check is what turns a lost section or datum red. */
const turnsRed = (check: (html: string) => void, html: string, mutant: string): void => {
  expect(mutant, "the mutant changes the page").not.toBe(html);
  check(html);
  expect(() => check(mutant)).toThrow();
};

// ---------------------------------------------------------------- the outline

/** Today's sub-heads that do not depend on the rows shown: the board's two sides, the roads under the stops, parking and charging. */
const fixedH3 = (o: Outline): readonly (readonly string[])[] => [
  o.find((x) => x.id === "pcard-station-board-t")?.h3 ?? [],
  (o.find((x) => x.id === "pcard-station-nearby-t")?.h3 ?? []).slice(-1),
  o.find((x) => x.id === "pcard-station-around-t")?.h3 ?? [],
];

describe("the station page's outline is today's", () => {
  it("the recording holds every live language, each today's ten sections, from a named commit of the main app", () => {
    for (const lang of LIVE_LANGS) expect(TODAY.outline[lang]?.length, lang).toBe(10);
    expect(TODAY._about).toMatch(/at commit [0-9a-f]{40} /u);
  });

  it.each(LIVE_LANGS)("%s: every h2 of today's page in its order, by its id and its words, and today's fixed sub-heads", async (lang) => {
    const { a } = await page(lang);
    const today = TODAY.outline[lang] ?? [];
    const check = (html: string): void => {
      const ours = outlineOf(html);
      expect(ours.map((x) => x.id)).toEqual(today.map((x) => x.id));
      expect(ours.map((x) => x.text)).toEqual(today.map((x) => x.text));
      expect(fixedH3(ours)).toEqual(fixedH3(today));
    };
    // mutants: a card dropped (the stops nearby), two cards swapped (the facilities after the places around)
    turnsRed(check, a.html, a.html.replace(outer(a.html, "pcard-station-nearby"), ""));
    const fac = outer(a.html, "station-facilities");
    const around = outer(a.html, "station-around");
    turnsRed(check, a.html, a.html.replace(fac, "\u0000").replace(around, fac).replace("\u0000", around));
  });

  it("DB's train board is no card of today's page: read for its interchange's lines alone, never written", async () => {
    const { a, m } = await page("de");
    expect(m.calls.filter((c) => c.operationId === "getTrainBoard").map((c) => c.url.searchParams.get("limit"))).toEqual(["1"]);
    expect(a.html).not.toContain("pcard-station-trains");
  });
});

// ---------------------------------------------------------------- the head and the first screen

describe("the head and the first screen carry today's jumps", () => {
  it("the first screen's jumps to the cards that hold something, and the head's jump list of the cards shown", async () => {
    const { a } = await page("de");
    const lifted = liftPlaceFirst(a.html).first ?? "";
    // the recorded station lists no platform and states no alert: today's chips count 0 and are left out; the board and the lifts stay
    const checkFirst = (f: string): void => {
      expect(all(f, "nav.jumps a").map((x) => [x.attrs["href"], text(x)])).toEqual([
        ["#pcard-station-board", BLOCKS_COPY.de.station.live.boardTitle],
        ["#pcard-station-lifts", `${BLOCKS_COPY.de.station.live.liftsTitle} 4`],
      ]);
    };
    turnsRed(checkFirst, lifted, lifted.replace('<span class="jumps__n">4</span>', '<span class="jumps__n">5</span>'));
    const c = BLOCKS_COPY.de.station;
    const checkHead = (html: string): void => {
      const nav = one(html, "nav.stpage__jump");
      expect(nav.attrs["aria-label"]).toBe(c.page.jump);
      expect(all(nav, "a").map((x) => [x.attrs["href"], text(x)])).toEqual([
        ["#pcard-station-platforms", c.platforms.title],
        ["#station-facilities", c.facilities.title],
        ["#station-around", c.around.title],
        ["#station-connections", c.connections.title],
        ["#station-sources", c.sources.title],
      ]);
    };
    turnsRed(checkHead, a.html, a.html.replace('<li><a href="#station-sources">', '<li><a href="#station-sources-x">'));
  });

  it("a station whose answer states no alert list: the disruptions card says it could not read them and no chip counts them", async () => {
    const { a } = await page("de", { getStationPage: () => ok(pageOf((s) => s.splice(s.findIndex((x) => x.id === "service_alerts"), 1))) });
    expect(liftPlaceFirst(a.html).first ?? "").not.toContain('href="#pcard-station-alerts"');
    expect(text(one(outer(a.html, "pcard-station-alerts"), ".stpage__lead"))).toBe(BLOCKS_COPY.de.station.live.alertsError);
  });
});

// ---------------------------------------------------------------- the reads behind the ported cards

describe("the ported cards' reads", () => {
  it("asks the stop boards within today's walk (U-Bahn, tram, bus), the roads to the outer ring and the parking and charging within 500 m", async () => {
    const { m } = await page("de");
    const q = (id: string) => m.calls.filter((c) => c.operationId === id).map((c) => c.url.searchParams);
    const [stops] = q("listStopBoards");
    expect([stops?.get("radius_m"), stops?.get("limit"), stops?.get("per_stop"), stops?.get("modes")]).toEqual([String(STATION_NEARBY.stopsM), String(STATION_NEARBY.stops + 1), String(STATION_NEARBY.shown + 1), "subway,tram,bus"]);
    expect(q("listRoadConditions").map((p) => p.get("radius_m"))).toContain("600");
    expect(q("listParkingOptions").map((p) => p.get("radius_m"))).toContain("500");
    // review of #200: the ring's car parks asked at the API's most (was 5), so the half lists every one
    expect(q("listParkingOptions").filter((p) => p.get("radius_m") === "500").map((p) => p.get("limit"))).toEqual(["100"]);
    expect(q("listChargingOptions").map((p) => p.get("radius_m"))).toContain("500");
    const at = q("listStopBoards")[0]?.get("at");
    for (const id of ["listRoadConditions", "listParkingOptions", "listChargingOptions"]) expect(q(id)[0]?.get("at"), id).toBe(at);
  });
});

// ---------------------------------------------------------------- the cards, rendered over SYNTHETIC rows

const env = (id: string): BlockRead => {
  const e = withAddedFields(id, snap(id), ["StopBoard.pageKeys"]) as unknown as { data: unknown; meta: BlockRead["meta"] };
  return { data: e.data, meta: { ...e.meta, notesByFamily: {} }, heldMs: 0, stale: false };
};
const block = (id: string, data: unknown, stale = false): BlockRead => ({ ...env(id), data, stale });
/** The page's reads with the board naming the station's own stop family (`de:05315:11201`) and the parts given. */
const render = (lang: Lang, o: Partial<StationReads> = {}): string => {
  const p = pageOf();
  const board = env("listStationDepartures");
  const d = board.data as { station: Record<string, unknown> };
  const r = renderStationPage(lang, { page: { data: p.data, meta: { ...(p.meta as unknown as BlockRead["meta"]), notesByFamily: {} }, heldMs: 0, stale: false }, board: { ...board, data: { ...d, station: { ...d.station, stopCode: "de:05315:11201" } } }, lifts: env("listStationFacilities"), ...o }, NOW);
  if (r === null) throw new Error("no page");
  return r.html;
};
const dep = (min: number, line: string) => ({ ...(snap("listStopBoards").data as { stops: { departures: Record<string, unknown>[] }[] }).stops.flatMap((s) => s.departures)[0], line, destination: `Ziel ${line}`, plannedAt: new Date(NOW.getTime() + min * 60_000).toISOString(), expectedAt: null, delayMin: null, realtime: false });
const stop = (stopId: string, name: string, distanceM: number, n: number, slug: string | null = null) => ({ id: `1:${stopId}`, stopId, pageKeys: [stopId.split(":").slice(0, 3).join("-")], name, slug, distanceM, location: { lat: 50.94, lon: 6.96 }, departures: Array.from({ length: n }, (_, i) => dep(i * 5 + 2, String(i + 1))) });
const STOPS = {
  stops: [
    stop("de:05315:11201:1:1", "Köln Hbf", 50, 4), // the stop the station's own board reads: left out
    stop("de:05315:11213:1:1", "Breslauer Platz", 230, 4),
    stop("de:05315:11211:1:11", "Dom/Hbf", 75, 1),
    stop("de:05315:11999:1:1", "Hansaring", 960, 2), // beyond the walk
    stop("de:05315:11300:1:1", "Bahnhof Deutz", 300, 0, "koeln-hbf"), // the station's own page: left out
  ],
};
const road = (id: string, distanceM: number) => ({ ...(snap("listRoadConditions").data as { situations: Record<string, unknown>[] }).situations[0], id, distanceM });
const ROADS = { situations: [road("r1", 100), road("r2", 450), road("r3", 900)] };

describe("the stops nearby: today's card", () => {
  const W = BLOCKS_COPY.de.station.nearby;
  const S = BLOCKS_COPY.de.place.stations;
  const html = (o: Partial<StationReads> = {}): string => outer(render("de", { stops: block("listStopBoards", STOPS), roads: block("listRoadConditions", ROADS), ...o }), "pcard-station-nearby");

  it("the stops within the walk that are not the station's own, nearest first, lettered, each with its walk, three departures and the link to all", () => {
    const card = html();
    const check = (h: string): void => {
      expect(text(one(h, ".stpage__lead"))).toBe(fill(W.lead, { d: "400 m" }));
      const items = all(h, "li.stlive__stop");
      expect(items.map((x) => text(one(x, "h3")))).toEqual(["A Dom/Hbf", "B Breslauer Platz"]);
      expect(items.map((x) => one(x, "h3 a").attrs["href"])).toEqual(["/de/station/koeln-hbf/stop/de-05315-11211", "/de/station/koeln-hbf/stop/de-05315-11213"]);
      expect(items.map((x) => text(one(x, ".stlive__stopmeta")))).toEqual([`100 m · ${fill(S.walk, { w: 1 })} · ${BLOCKS_COPY.de.entries.map}`, `250 m · ${fill(S.walk, { w: 3 })} · ${BLOCKS_COPY.de.entries.map}`]);
      expect(items.map((x) => all(x, "tbody tr").length)).toEqual([1, 3]);
      expect(items.map((x) => all(x, ".stlive__all a").map((y) => y.attrs["href"]))).toEqual([[], ["/de/station/koeln-hbf/stop/de-05315-11213"]]);
    };
    turnsRed(check, card, card.replace('aria-hidden="true">A</span>', 'aria-hidden="true">C</span>'));
    turnsRed(check, card, card.replace(/<p class="stlive__all">[\s\S]*?<\/p>/u, ""));
  });

  it("a work two publishers state names both in its row and in the card's credits (alsoFrom)", () => {
    const r = block("listRoadConditions", { situations: [{ ...road("r1", 100), alsoFrom: ["land_works"] }] });
    const credit = { ...r.meta.attribution[0]!, family: "land_works", text: "Landesbetrieb Muster", publisher: "Landesbetrieb Muster" };
    const roads = { ...r, meta: { ...r.meta, attribution: [...r.meta.attribution, credit] } };
    const card = html({ roads });
    expect(text(one(card, ".stlive__roads .entry__src"))).toContain("Landesbetrieb Muster");
    expect(card.split("Landesbetrieb Muster").length).toBeGreaterThan(2);
  });

  it("the traffic around the station in today's two rings, the message beyond the outer one left out, the card marked for attention", () => {
    const card = html();
    const check = (h: string): void => {
      const roads = one(h, ".stlive__roads");
      expect(text(one(roads, "h3"))).toBe(W.roadsTitle);
      expect(all(roads, "h4").map((x) => text(x))).toEqual([fill(W.roadsInner, { d: "300 m" }), fill(W.roadsOuter, { a: "300 m", b: "600 m" })]);
      expect(all(roads, "ul.stlive__roadlist").map((u) => kids(u, "li"))).toEqual([1, 1]);
      expect(one(h, "article").attrs["class"]).toContain("pcard--attention");
    };
    turnsRed(check, card, card.replace(/<h4 class="stlive__ring">[\s\S]*?<\/ul>/u, ""));
  });

  it("nothing within the rings: each half says so with its radius; a half not read says it could not be read, never 'none'", () => {
    const quiet = html({ stops: block("listStopBoards", { stops: [STOPS.stops[0]] }), roads: block("listRoadConditions", { situations: [] }) });
    expect(all(quiet, ".stpage__note").map((x) => text(x))).toEqual([fill(W.none, { d: "400 m" }), fill(W.roadsNone, { d: "600 m" })]);
    expect(one(quiet, "article").attrs["class"]).toContain("pcard--ok");
    const unread = html({ stops: null, roads: null });
    const check = (h: string): void => expect(all(h, ".stpage__note").map((x) => text(x))).toEqual([W.error, W.roadsError]);
    turnsRed(check, unread, unread.replace(W.error, fill(W.none, { d: "400 m" })));
    expect(first(unread, ".pcard__foot")).toBeNull();
  });

  it("a kept answer the API did not renew says it is stale", () => {
    expect(all(html({ stops: block("listStopBoards", STOPS, true) }), ".fresh--stale").map((x) => text(x))).toEqual([expect.stringMatching(/^Stand .+, möglicherweise veraltet$/u)]);
    expect(first(html(), ".fresh--stale")).toBeNull();
  });

  it("a station with no point has no stops nearby and no parking and charging card, as today's page", () => {
    const p = pageOf((s) => {
      const pc = s.find((x) => x.id === "parking_charging");
      if (pc !== undefined) pc["facilities"] = { ...(pc["facilities"] as object), location: null };
    });
    const r = renderStationPage("de", { page: { data: p.data, meta: { ...(p.meta as unknown as BlockRead["meta"]), notesByFamily: {} }, heldMs: 0, stale: false }, board: null, lifts: null, stops: block("listStopBoards", STOPS), parking: env("listParkingOptions"), charging: env("listChargingOptions") }, NOW);
    const h = r?.html ?? "";
    expect(h).not.toContain('id="pcard-station-nearby"');
    expect(h).not.toContain('id="pcard-station-around"');
  });
});

// ---------------------------------------------------------------- the page section's class

describe("the station section is styled only as the station page", () => {
  // Prod 2026-12-10: the section carried the class `station`, which site.css's global `.station`
  // (the #519 main-stations row, a two-column grid) also styles. Below 1024 px nothing switched it
  // off, so the page split into a 0 px and a 350 px column and the live cards wrapped one letter a line.
  it("names no class another component styles", () => {
    const css = siteCss().replace(/\/\*[\s\S]*?\*\//g, "");
    const cls = (first(render("de"), "section#station")?.attrs.class ?? "").split(/\s+/).filter(Boolean);
    expect(cls).toContain("stpage");
    // Any selector naming the class (`.c {`, `li.c`, `.c > x`, `.c:hover`), but not `.c__part` or `.c-x`.
    const esc = (c: string): string => c.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    for (const c of cls.filter((x) => x !== "stpage")) expect(css).not.toMatch(new RegExp(`\\.${esc(c)}(?![-\\w])`));
    expect(cls).not.toContain("station");
  });

  // Prod 2026-12-10, 0.11.8: with the section fixed, the live board's destination still got only what the other
  // columns left (`.pcard__to` is width 100%, max-width 0): 31 px at 390 px, one letter a line. The board stays the
  // one-line table (#1150, and #1091's columns at the same x below the fold, which a per-row grid would break), so
  // its destination has a floor and the table scrolls in its own box. The box must stay no container, or the phone
  // layout of site.css would turn the board into per-row grids again.
  it("keeps the live board a table in its scroll box, its destination at least 9em wide", () => {
    const css = readFileSync(new URL("../src/styles/station-page.css", import.meta.url), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
    expect(css).toMatch(/\.stpage__scroll\s+\.pcard__board\s+td\.pcard__to\s*\{[^}]*min-width:\s*9em/);
    const scrollRule = /\.stpage__scroll\s*\{([^}]*)\}/.exec(css)?.[1] ?? "";
    expect(scrollRule).toContain("overflow-x: auto");
    expect(scrollRule).not.toContain("container-type");
    const board = first(render("de"), "#pcard-station-board table.pcard__board");
    expect(board?.parent?.attrs.class ?? "").toContain("stpage__scroll");
  });
});

// ---------------------------------------------------------------- parking and charging

describe("parking and charging: today's card", () => {
  const W = BLOCKS_COPY.de.station.parkingCharging;
  const P = BLOCKS_COPY.de.place;
  const inRing = (r: BlockRead): number => (r.data as { distanceM: number }[]).filter((x) => x.distanceM <= STATION_PARKING_CHARGING_M).length;
  const html = (o: Partial<StationReads> = {}): string => outer(render("de", { parking: env("listParkingOptions"), charging: env("listChargingOptions"), ...o }), "pcard-station-around");

  it("the car parks and the charging sites within 500 m, each half under its head with its rows and the credits of its rows", () => {
    const card = html();
    const check = (h: string): void => {
      expect(text(one(h, ".stpage__lead"))).toBe(fill(W.lead, { d: "500 m" }));
      const halves = all(h, "section.stlive__around");
      expect(halves.map((x) => text(one(x, "h3")))).toEqual([P.title.parking, P.title.charging]);
      // each half lists today's three nearest (`CARD_ROWS`)
      expect(halves.map((x) => kids(one(x, "ul.pcard__list"), "li"))).toEqual([Math.min(STATION_AROUND_ROWS, inRing(env("listParkingOptions"))), Math.min(STATION_AROUND_ROWS, inRing(env("listChargingOptions")))]);
      expect(halves.map((x) => first(x, ".pcard__foot") === null)).toEqual([false, false]);
    };
    turnsRed(check, card, card.replace(/(<ul class="pcard__list">)<li[\s\S]*?<\/li>/u, "$1"));
  });

  it("every site within 500 m is listed (review of #200): the nearest three open, the rest in the fold 'Alle n zeigen', each credited", () => {
    const card = html();
    const check = (h: string): void => {
      const halves = all(h, "section.stlive__around");
      const n = [inRing(env("listParkingOptions")), inRing(env("listChargingOptions"))];
      expect(n.every((x) => x > STATION_AROUND_ROWS), "the fixture rings hold more than three").toBe(true);
      expect(halves.map((x) => all(x, "li").length)).toEqual(n);
      expect(halves.map((x) => text(one(one(x, "details.pcard__more"), "summary")))).toEqual(n.map((x) => fill(BLOCKS_COPY.de.mw.cards.showAll, { n: x })));
      expect(halves.map((x) => kids(one(one(x, "details.pcard__more"), "ul.pcard__list"), "li"))).toEqual(n.map((x) => x - STATION_AROUND_ROWS));
    };
    turnsRed(check, card, card.replace(/<details class="pcard__more">[\s\S]*?<\/details>/u, ""));
  });

  it("a folded site's source is credited like an open one's (review of #200)", () => {
    const rows = (env("listParkingOptions").data as Record<string, unknown>[]).map((x) => ({ ...x })).sort((x, y) => (x["distanceM"] as number) - (y["distanceM"] as number));
    // SYNTHETIC: only the rows past the open three carry the occupancy family
    const r = block("listParkingOptions", rows.map((x, i) => (i < STATION_AROUND_ROWS ? x : { ...x, sourceFamily: "park_koeln_dyn" })));
    const foot = (h: string): string => text(one(all(h, "section.stlive__around")[0] ?? h, ".pcard__foot"));
    // a row without a count states nothing of the occupancy family
    expect(foot(html({ parking: r }))).toContain("Parkhaus-Belegung: Stadt Köln via Mobilithek");
    expect(foot(html({ parking: block("listParkingOptions", rows.slice(0, STATION_AROUND_ROWS).map((x) => ({ ...x, occupancy: null }))) }))).not.toContain("Parkhaus-Belegung");
  });

  it("a half with nothing within 500 m says so; a half not read says the place card's error, never 'none'; both empty, no card", () => {
    const none = { ...env("listParkingOptions"), data: [] };
    expect(text(one(one(html({ parking: none }), "section.stlive__around"), ".stpage__note"))).toBe(fill(W.noParking, { d: "500 m" }));
    const unread = html({ charging: null });
    const check = (h: string): void => {
      const half = all(h, "section.stlive__around")[1];
      expect(half === undefined ? "" : text(one(half, ".stpage__note"))).toBe(P.error);
    };
    turnsRed(check, unread, unread.replace(P.error, fill(W.noCharging, { d: "500 m" })));
    expect(render("de", { parking: none, charging: { ...env("listChargingOptions"), data: [] } })).not.toContain('id="pcard-station-around"');
  });
});

// ---------------------------------------------------------------- the sources

/** An HTML fragment's words, as a person reads them: no tags, entities read, spaces folded. */
const plainText = (h: string): string => h.replace(/<[^>]*>/gu, " ").replace(/&quot;/gu, '"').replace(/&#39;/gu, "'").replace(/&lt;/gu, "<").replace(/&gt;/gu, ">").replace(/&amp;/gu, "&").replace(/\s+/gu, " ").trim();

describe("the sources: today's card", () => {
  const c = BLOCKS_COPY.de.station;
  it("the station's record and its platform inventory, once, with its Stand where the answer states one; never Tankerkönig; every other source on its own card", () => {
    // prod 0.11.7's digest credited here the record, the platform inventory, OpenStreetMap under the places around and
    // BASt under the junctions (analysis/station-page.ts lines 130–145 at v2.6.65); the live parts credit on their cards
    const page = render("de");
    const html = outer(page, "station-sources");
    const answer = snap("getStationPage") as unknown as { data: { sections: { id: string; sources?: string[] }[] }; meta: { attribution: { family: string; text: string }[] } };
    const own = new Set(answer.data.sections.filter((x) => x.id === "header" || x.id === "platforms").flatMap((x) => x.sources ?? []));
    const fams = new Set(answer.meta.attribution.map((a) => a.family).filter((f) => own.has(f)));
    expect(fams.size).toBeGreaterThan(0);
    // licence: a source this card leaves to a part still stands on the page with its own line
    const rest = page.replace(html, "");
    for (const a of answer.meta.attribution.filter((x) => !own.has(x.family))) expect(plainText(rest), a.family).toContain(plainText(a.text));
    const check = (h: string): void => {
      expect(text(one(h, "h2"))).toBe(c.sources.title);
      expect(text(one(h, ".stpage__lead"))).toBe(c.sources.lead);
      expect(all(h, "ul.stpage__sources li")).toHaveLength(fams.size);
      // the timetable's instant (the page answer's freshness) as its day
      expect(all(h, ".stpage__stand").length).toBeGreaterThan(0);
      expect(text(one(h, "ul"))).not.toMatch(/Tankerk/u);
    };
    turnsRed(check, html, html.replace(/<li\b[^>]*>[\s\S]*?<\/li>/u, ""));
  });

  it("the Stand is the Europe/Berlin day: late in the UTC evening it is already the next day", () => {
    const r = env("listStationDepartures");
    const late = { ...r, meta: { ...r.meta, attribution: r.meta.attribution.slice(0, 1), freshness: r.meta.attribution.slice(0, 1).map((a) => ({ family: a.family, dataAsOf: "2026-11-30T23:30:00Z" })) } };
    const html = sourcesCard("de", [late]);
    const check = (h: string): void => {
      expect(text(one(h, ".stpage__stand"))).toBe(fill(c.page.stand, { t: calendarDay("2026-12-01", "de") }));
    };
    turnsRed(check, html, sourcesCard("de", [{ ...late, meta: { ...late.meta, freshness: late.meta.freshness.map((f) => ({ ...f, dataAsOf: "2026-11-30T22:30:00Z" })) } }]));
  });

  it("a line kept in view beside its data (ALWAYS_SHOWN) is marked, so the desktop's fold of the register leaves it standing (FS4)", () => {
    const r = env("listStationDepartures");
    const a = r.meta.attribution[0]!;
    const read = (text: string): typeof r => ({ ...r, meta: { ...r.meta, attribution: [{ ...a, text }] } });
    const check = (h: string): void => {
      expect(all(h, "ul.stpage__sources li.stpage__keep")).toHaveLength(1);
    };
    turnsRed(check, sourcesCard("de", [read("© OpenStreetMap-Mitwirkende")]), sourcesCard("de", [read("Deutsche Bahn AG")]));
  });

  it("a station the register knows carries no ODbL notice (a matched one: station-api-gaps.test.ts)", () => {
    expect(outer(render("de"), "station-sources")).not.toMatch(/OpenStreetMap|ODbL/u);
  });

  it("a part not read adds no source: only the answers that came are credited", () => {
    const n = (o: Partial<StationReads>): number => all(outer(render("de", o), "station-sources"), "ul.stpage__sources li").length;
    expect(n({ nearby: env("listNearby"), stations: env("listStations") })).toBeGreaterThan(n({}));
  });

  it("the page answer failing leaves no page at all, never a sources card naming nothing", async () => {
    const m = createApiMock({ respond: { getStationPage: () => problem(503, "unavailable") } });
    mocks.push(m);
    const a = await resolveStationPageFromApi("de", "koeln-hbf", { cache: createApiCache({ baseUrl: API_BASE, fetchImpl: m.fetch, env: {} }), now: () => NOW });
    expect(a.state).not.toBe("current");
  });
});

// ---------------------------------------------------------------- round 2: the first block, the live head, the map, the charging bar

describe("the first block: today's next departures, line lamps, linked reasons and sources", () => {
  const c = BLOCKS_COPY.de.station;
  const firstOf = (html: string): string => liftPlaceFirst(html).first ?? "";

  it("the board's first three departures, each its line, its destination and its time, in the board's order", () => {
    const html = firstOf(render("de"));
    const deps = departuresOf((env("listStationDepartures").data as { departures: unknown[] }).departures).slice(0, STATION_FIRST_DEPARTURES);
    const check = (h: string): void => {
      expect(one(h, "ul.topitems").attrs["aria-label"]).toBe(c.live.boardTitle);
      const rows = all(h, "li.topitems__row");
      expect(rows.map((r) => text(one(r, ".topitems__what")))).toEqual(deps.map((d) => d.line));
      expect(rows.map((r) => text(one(r, ".topitems__where")))).toEqual(deps.map((d) => d.destination));
      expect(rows.every((r) => first(r, "time") !== null)).toBe(true);
    };
    turnsRed(check, html, html.replace(/<li class="topitems__row[^"]*">[\s\S]*?<\/li>/u, ""));
  });

  it("the judged line lamps, each its lamp and its line linking the board filtered to it; a grey line stands out", () => {
    const html = firstOf(render("de"));
    const check = (h: string): void => {
      const lines = all(h, "li.railampel__line");
      expect(lines.map((l) => l.attrs["class"])).toEqual(["railampel__line statusline--red", "railampel__line statusline--amber", "railampel__line statusline--green"]);
      expect(lines.map((l) => one(l, "a").attrs["href"])).toEqual(["5", "16", "18"].map((l) => `/de/station/koeln-hbf?line=${l}#pcard-station-board`));
    };
    turnsRed(check, html, html.replace("?line=16#", "?line=61#"));
    expect(railLinesHtml("de", "koeln-hbf", { lines: [{ line: "7", lamp: "unknown" }] })).toBe("");
    expect(text(one(railLinesHtml("de", "koeln-hbf", { lines: [{ line: "", long: true, lamp: "green" }] }), "a"))).toBe(c.rail.long);
  });

  it("each reason links its card: a line its filtered board, an arrivals count the arrivals side, a message the alerts, the lifts the lifts", () => {
    const html = firstOf(render("de"));
    const check = (h: string): void => {
      expect(all(h, "a.railampel__why").map((a) => a.attrs["href"])).toEqual(["/de/station/koeln-hbf?line=5#pcard-station-board", "#pcard-station-board", "#pcard-station-lifts"]);
    };
    turnsRed(check, html, html.replace('href="#pcard-station-lifts">Aufz', 'href="#pcard-station-board">Aufz'));
    expect(reasonHref("de", "koeln-hbf", { kind: "late", side: "arr" })).toBe("/de/station/koeln-hbf?side=arr#pcard-station-board");
    expect(reasonHref("de", "koeln-hbf", { kind: "alert" })).toBe("#pcard-station-alerts");
    expect(reasonHref("de", "koeln-hbf", { kind: "line", long: true, line: "ICE" })).toBe("/de/station/koeln-hbf?mode=long#pcard-station-board");
    expect(reasonText("de", { kind: "cancelled", n: 2, of: 9, side: "arr" })).toBe(`${fill(c.rail.cancelled, { n: 2, of: 9 })} (${c.rail.arr})`);
  });

  it("names the publishers of what it states, each linked to the credits of its card", () => {
    const html = firstOf(render("de"));
    const check = (h: string): void => {
      const srcs = all(one(h, ".pagefirst__sources"), "a.pagefirst__src");
      expect(srcs.map((a) => a.attrs["href"])).toEqual(["#pcard-station-board-sources", "#pcard-station-lifts-sources"]);
      expect(text(srcs[1] ?? one(h, "p"))).toBe("Kölner Verkehrs-Betriebe AG");
    };
    turnsRed(check, html, html.replace('href="#pcard-station-lifts-sources"', 'href="#pcard-station-lifts"'));
  });
});

describe("the head of the live part: today's chips, the modes served and the lines here", () => {
  const k = BLOCKS_COPY.de.station.live;
  const head = (o: Partial<StationReads> = {}): string => {
    const html = outer(render("de", { stations: env("listStations"), trains: env("getTrainBoard"), ...o }), "station-live");
    return html.slice(0, html.indexOf("<article"));
  };

  it("the chips: the alerts, the cancelled on the board, the lifts out of service, each linking its card; the board's Stand", () => {
    const html = head();
    const cancelled = departuresOf((env("listStationDepartures").data as { departures: unknown[] }).departures).filter((d) => d.cancelled).length;
    const check = (h: string): void => {
      const nav = one(h, "nav.stlive__chips");
      expect(nav.attrs["aria-label"]).toBe(k.now);
      expect(all(nav, "li").map((l) => [l.attrs["class"], one(l, "a").attrs["href"], text(l)])).toEqual([
        ["stlive__chip", "#pcard-station-alerts", `✓${k.chipNoAlerts}`],
        ["stlive__chip stlive__chip--warn", "#pcard-station-board", `✕${fill(k.chipCancelled, { n: cancelled })}`],
        ["stlive__chip stlive__chip--warn", "#pcard-station-lifts", `⛔${fill(k.chipLiftsOut, { n: 1 })}`],
      ]);
      expect(text(one(nav, ".stpage__stand"))).toBe(fill(k.chipLive, { t: "19:45" }));
    };
    turnsRed(check, html, html.replace(/<li class="stlive__chip stlive__chip--warn"><a href="#pcard-station-board">[\s\S]*?<\/li>/u, ""));
  });

  it("step-free now: the platforms step-free now of those the inventory assessed, warned when fewer", () => {
    const sec = (s: Section[]): void => {
      const pl = s.find((x) => x.id === "platforms");
      if (pl !== undefined) pl["platforms"] = { releasedOn: "2026-11-01", stations: [{ name: "Köln Hbf", station: null, stepFreeCounts: null, total: 2, list: [{ name: "Gleis 1", tracks: ["1"], facts: { stepFree: "yes" } }, { name: "Gleis 2", tracks: ["2"], facts: { stepFree: "no" } }] }] };
      const sf = s.find((x) => x.id === "step_free_now");
      if (sf !== undefined) sf["stepFreeNow"] = { platforms: [{ name: "Gleis 1", tracks: ["1"], lift: "ok" }], blocked: [], steplessAccess: "yes" };
    };
    const chips = chipsOf({ ...pageOf(sec), heldMs: 0, stale: false } as unknown as BlockRead, sectionsOf(pageOf(sec).data) ?? {}, null, null);
    expect(chips.stepFree).toEqual({ now: 1, of: 2 });
    const html = chipsHtml("de", chips);
    const check = (h: string): void => {
      const chip = one(h, "li.stlive__chip--warn");
      expect(one(chip, "a").attrs["href"]).toBe("#pcard-station-platforms");
      expect(text(chip)).toBe(`♿${fill(k.chipStepFree, { n: 1, total: 2 })}`);
    };
    turnsRed(check, html, html.replace("stlive__chip stlive__chip--warn", "stlive__chip"));
    expect(chipsOf({ ...pageOf(), heldMs: 0, stale: false } as unknown as BlockRead, sectionsOf(pageOf().data) ?? {}, null, null).stepFree).toBeNull();
  });

  it("the modes served: the station's own records' modes, and the U-Bahn, tram and bus of its interchange, each a badge", () => {
    const html = head();
    const words = BLOCKS_COPY.de.place.stations.mode;
    const check = (h: string): void => {
      const p = one(h, "p.stlive__served");
      expect(text(one(p, "strong"))).toBe(k.servedBy);
      expect(all(p, ".pcard__badge").map((b) => [b.attrs["data-mode"], text(b)])).toEqual([["long", words.rail], ["sbahn", words.sbahn], ["tram", words.tram], ["bus", words.bus]]);
    };
    turnsRed(check, html, html.replace(/<span class="pcard__badge" data-mode="sbahn">[\s\S]*?<\/span><\/span> /u, ""));
    expect(servedOf(null, null, true)).toBeNull();
    expect(servedOf([], [{ modes: ["tram"], lines: ["U18"] }], true)).toEqual(["rail", "subway"]);
    expect(servedOf(["bus"], null, false)).toEqual(["bus"]);
  });

  it("the lines here: the interchange's groups under their mode words, each line linking the board filtered to it", () => {
    const html = head();
    const groups = lineGroupsOf(env("getTrainBoard").data) ?? [];
    const check = (h: string): void => {
      const p = one(h, "p.stlive__lines");
      expect(text(one(p, "strong"))).toBe(k.linesHere);
      expect(all(p, ".stlive__mode")).toHaveLength(groups.length);
      expect(all(p, "a").map((a) => text(a))).toEqual(groups.flatMap((g) => g.lines));
      expect(all(p, "a").every((a) => a.attrs["rel"] === "nofollow" && (a.attrs["href"] ?? "").endsWith("#pcard-station-board"))).toBe(true);
    };
    expect(groups.length).toBeGreaterThan(1);
    turnsRed(check, html, html.replace(/<span class="stlive__mode">[\s\S]*?(?=<span class="stlive__mode">)/u, ""));
  });

  it("a train board that failed says the place card's error in the lines' place; none asked (no EVA number) says nothing", () => {
    const html = head({ trains: null });
    const check = (h: string): void => {
      expect(text(one(h, "p.stlive__lines--error"))).toBe(`${k.linesHere} ${BLOCKS_COPY.de.place.error}`);
    };
    turnsRed(check, html, html.replace(" stlive__lines--error", ""));
    expect(linesHereHtml("de", "koeln-hbf", null)).toBe("");
    expect(linesHereHtml("de", "koeln-hbf", [])).toBe("");
  });
});

/** The page's static map, whole. */
function outerSvg(html: string): string {
  const i = html.indexOf('<svg class="stmap"');
  return html.slice(i, html.indexOf("</svg>", i) + "</svg>".length);
}

describe("the stops nearby: today's static map", () => {
  it("the ring, the scale, the station in the middle and each lettered stop at its place, linking its view", () => {
    const at = { lat: 50.94181, lon: 6.957605 };
    const stops = (env("listStopBoards").data as { stops: { name: string; location: { lat: number; lon: number } }[] }).stops;
    const rathaus = stops.find((s) => s.name === "Köln Rathaus");
    if (rathaus === undefined) throw new Error("no Rathaus");
    const pB = mapPoint(at, rathaus.location, STATION_NEARBY.stopsM);
    const svg = outerSvg(outer(render("de", { stops: env("listStopBoards") }), "pcard-station-nearby"));
    const check = (h: string): void => {
      const s = one(h, "svg.stmap");
      expect(s.attrs["aria-label"]).toBe(BLOCKS_COPY.de.station.nearby.map);
      expect(text(one(s, ".stmap__scale"))).toBe("400 m");
      expect(one(s, "rect.stmap__station").attrs["x"]).toBe("113");
      const marks = all(s, "a.stmap__stop");
      // the stops within the walk but the station's own family, nearest first: Dom/Hbf, Breslauer Platz, Rathaus
      expect(marks.map((m) => m.attrs["data-letter"])).toEqual(["A", "B", "C"]);
      const b = one(marks[2] ?? s, "circle");
      expect([b.attrs["cx"], b.attrs["cy"]]).toEqual([String(pB.x), String(pB.y)]);
      expect(marks[2]?.attrs["href"]).toBe("/de/station/koeln-hbf/stop/de-05315-11114");
    };
    turnsRed(check, svg, svg.replace(`cx="${String(pB.x)}"`, `cx="${String(pB.x + 1)}"`));
  });

  it("a point past the frame is held at its edge; a stop without a point or a view is not drawn", () => {
    const at = { lat: 50, lon: 7 };
    expect(mapPoint(at, { lat: 51, lon: 7 }, 400)).toEqual({ x: 120, y: 12 });
    expect(mapPoint(at, at, 400)).toEqual({ x: 120, y: 120 });
    const svg = nearbyMapSvg("de", at, [{ letter: "A", name: "X", href: null, point: at }, { letter: "B", name: "Y", href: "/y", point: null }], 400);
    expect(all(svg, "a.stmap__stop")).toEqual([]);
    expect(one(svg, "svg").attrs["role"]).toBe("img");
  });
});

describe("parking and charging: today's charging filter bar", () => {
  const w = BLOCKS_COPY.de.place.chargingFilter;
  const reads = (): StationReads => {
    const p = pageOf();
    return { page: { data: p.data, meta: { ...(p.meta as unknown as BlockRead["meta"]), notesByFamily: {} }, heldMs: 0, stale: false }, board: env("listStationDepartures"), lifts: env("listStationFacilities"), charging: env("listChargingOptions"), parking: env("listParkingOptions") };
  };
  const half = (q: string, charging: BlockRead = env("listChargingOptions")): string => {
    const r = renderStationPage("de", { ...reads(), charging }, NOW, undefined, chargingFilterOf(new URLSearchParams(q)));
    const card = outer(r?.html ?? "", "pcard-station-around");
    return card.slice(card.lastIndexOf('<section class="stlive__around">'));
  };
  const ring = (): Record<string, unknown>[] => (env("listChargingOptions").data as Record<string, unknown>[]).filter((x) => (x["distanceM"] as number) <= STATION_PARKING_CHARGING_M);
  const count = (o: El): number => Number(/\((\d+)\)$/u.exec(text(o))?.[1] ?? 0);

  it("the circle's summary, then the bar offering what the circle holds: its operators with counts, its power bands, free now", () => {
    const html = half("");
    const sites = ring();
    const check = (h: string): void => {
      expect(text(one(h, "p.evst__sum"))).toBe(fill(w.summary, { d: "500 m", n: sites.length }));
      const form = one(h, "form.evf");
      expect([form.attrs["method"], form.attrs["action"], form.attrs["aria-label"]]).toEqual(["get", "#pcard-station-around", w.legend]);
      const ops = all(form, "option");
      expect(ops).toHaveLength(1 + new Set(sites.map((x) => operatorKeyOf(x["operator"]))).size);
      expect(ops.slice(1).reduce((n, o) => n + count(o), 0)).toBe(sites.length);
      expect(all(form, "input").map((i) => [i.attrs["name"], i.attrs["value"]])).toEqual([["ev_kw", "ac"], ["ev_free", "1"]]);
      expect(first(form, "a.evf__reset")).toBeNull();
    };
    turnsRed(check, html, html.replace(/<option value="-">[\s\S]*?<\/option>/u, ""));
  });

  it("a choice filters the list and says what it kept and hid; a choice nothing meets names it and the way back", () => {
    const op = operatorKeyOf(ring()[0]?.["operator"]);
    const kept = half(`ev_op=${op}`);
    const n = ring().filter((x) => operatorKeyOf(x["operator"]) === op).length;
    const check = (h: string): void => {
      expect(text(one(h, "p.evf__count"))).toContain(fill(w.matching.other, { n, m: ring().length, d: "500 m" }));
      const chosen = all(h, "option").find((o) => o.attrs["value"] === op);
      expect(chosen?.attrs["selected"]).toBe("");
      expect(one(h, "a.evf__reset").attrs["href"]).toBe("?#pcard-station-around");
    };
    turnsRed(check, kept, kept.replace(" selected>", ">"));
    const none = half("ev_kw=hpc");
    expect(text(one(none, "p.evf__none"))).toContain(fill(w.noMatch, { d: "500 m", filters: "HPC ab 150 kW" }));
    expect(first(none, "ul.pcard__list")).toBeNull();
    // free now: the sites with a point reported available, of those examined; the others hidden with their reasons
    const free = ring().filter((x) => (x["chargePoints"] as { availability: { state: string } | null }[]).some((p) => p.availability?.state === "available")).length;
    const freeHalf = half("ev_free=1");
    const said = `Jetzt frei: ${String(free)} von ${String(ring().length)} geprüften Ladestandorten. Ausgeblendet: ${String(ring().length - free)} (`;
    expect(text(one(freeHalf, "p.evf__count")).slice(0, said.length)).toBe(said);
    expect(kids(one(freeHalf, "ul.pcard__list"), "li")).toBe(Math.min(STATION_AROUND_ROWS, free));
  });

  it("groups the operators by today's brand key: two EnBW spellings are one option counting both, and ev_op=enbw keeps both", () => {
    const rows = (env("listChargingOptions").data as Record<string, unknown>[]).map((x) => ({ ...x }));
    const near = rows.filter((x) => (x["distanceM"] as number) <= STATION_PARKING_CHARGING_M).sort((a, b) => (a["distanceM"] as number) - (b["distanceM"] as number));
    const [one1, two] = near;
    if (one1 === undefined || two === undefined) throw new Error("two sites in the ring");
    one1["operator"] = "EnBW mobility+ AG";
    two["operator"] = "EnBW ODR AG";
    const r = block("listChargingOptions", rows);
    const html = half("", r);
    const check = (h: string): void => {
      const enbw = all(h, "option").filter((o) => o.attrs["value"] === "enbw");
      expect(enbw.map((o) => text(o))).toEqual(["EnBW mobility+ AG (2)"]);
      expect(all(h, "option").filter((o) => /EnBW/u.test(text(o)))).toHaveLength(1);
    };
    turnsRed(check, html, html.replace('value="enbw"', 'value="enbwodr"'));
    const kept = half("ev_op=enbw", r);
    expect(all(one(kept, "ul.pcard__list"), "li").length).toBe(2);
    expect(text(one(kept, "p.evf__count"))).toContain(fill(w.matching.other, { n: 2, m: ring().length, d: "500 m" }));
    expect(["EnBW mobility+ AG", "EnBW ODR AG", "ENBW", "IONITY GmbH", "IONITY", "Tesla, Inc.", "Tesla Germany GmbH", "BP Europa SE", "E.ON Drive GmbH", "Stadtwerke GmbH", "", null].map(operatorKeyOf)).toEqual(["enbw", "enbw", "enbw", "ionity", "ionity", "tesla", "tesla", "bp", "eon", "-", "-", "-"]);
  });

  it("a read that filled its limit (100 sites) may not hold the whole circle: no summary and no bar, the nearest rows still shown", () => {
    const base = env("listChargingOptions").data as Record<string, unknown>[];
    const full = Array.from({ length: STATION_CHARGING_CIRCLE }, (_, i) => ({ ...base[i % base.length], id: `x${String(i)}` }));
    const html = half("ev_kw=hpc", block("listChargingOptions", full));
    const check = (h: string): void => {
      expect(first(h, "p.evst__sum")).toBeNull();
      expect(first(h, "form.evf")).toBeNull();
      expect(first(h, "p.evf__none")).toBeNull();
      expect(all(one(h, "ul.pcard__list"), "li")).toHaveLength(STATION_AROUND_ROWS);
    };
    turnsRed(check, html, half("ev_kw=hpc", block("listChargingOptions", full.slice(1))));
  });

  it("reads the address's choices by their shape and drops what it does not know", () => {
    expect(chargingFilterOf(new URLSearchParams("ev_kw=ac,zz&ev_plug=ccs2&ev_plug=schuko&ev_free=1&ev_op=EnBW"))).toEqual({ operators: ["enbw"], bands: ["ac"], plugs: ["ccs2"], freeNow: true });
    expect(chargingFilterOf(new URLSearchParams("ev_op=a b"))).toEqual({ operators: [], bands: [], plugs: [], freeNow: false });
    expect(powerBandOf(22.08)).toBe("ac");
    expect([powerBandOf(0), powerBandOf(40), powerBandOf(149), powerBandOf(150)]).toEqual([null, "mid", "fast", "hpc"]);
    expect(["CCS2", "Typ 2", "Type 2", "CHAdeMO", "MCS", "Schuko"].map(connectorOf)).toEqual(["ccs2", "type2", "type2", "chademo", "mcs", null]);
  });
});

describe("the station's around block carries today's neighbouring towns and low-emission zone", () => {
  // SYNTHETIC lez answer: the station's point inside the national register's zone of its town
  const KEY = "uba_umweltzonen/de:zone:DE_NW_23";
  const zone = (): MockReply => {
    const e = exampleOf<Env>("getDrivingRules");
    const data = { ...(e.data as Record<string, unknown>), topic: "lez", zones: [{ key: KEY, role: "zone", name: "DE_NW_23", city: "Köln", publisher: "Umweltbundesamt", inside: true, distanceM: 0, sameZone: [], sourceFamily: "uba_umweltzonen" }], zoneVerdict: { kind: "inside", zone: KEY, transfer: null, exemptRoad: null, distanceM: null, plaque: { from: "national_fact", entry: null, plakette: "green", covered: null }, liftedOn: null, dataDate: "2025-06-24", boundaryReadAt: null } };
    return ok({ ...e, data });
  };

  it.each([...LIVE_LANGS])("%s: the neighbouring towns' card of the station's Gemeinde, and the zone block after the last card", async (lang) => {
    // the recorded description predates the released contract's required gemeinde.slug: the slug the contract names
    const location = (): MockReply => {
      const s = snap("describeLocation");
      const d = s.data as Record<string, unknown>;
      return ok({ ...s, data: { ...d, gemeinde: { ...(d["gemeinde"] as object), slug: "koeln" } } });
    };
    const { m, a } = await page(lang, { getDrivingRules: zone, describeLocation: location });
    if (a.area.kind !== "ok") throw new Error(`no area: ${a.area.kind}`);
    const h3 = all(a.area.html, "h3").map((h) => text(h));
    expect(h3).toContain(`🏙 ${BLOCKS_COPY[lang].place.title.neighbours}`);
    expect(h3.at(-1)).toBe(BLOCKS_COPY[lang].place.zone.head);
    // the cards' bundled read asks for the station's Gemeinde: its neighbouring towns and its zone entry ride on it
    const bundle = m.calls.filter((c) => c.operationId === "listPlaceCards").map((c) => [c.url.searchParams.get("place"), c.url.searchParams.get("city")]);
    expect(bundle).toEqual([["koeln", "Köln"]]);
    expect(m.calls.filter((c) => c.operationId === "listNeighbouringPlaces" || c.operationId === "getDrivingRules")).toEqual([]);
  });

  it("one read per card (the rollback): the neighbouring towns of the station's Gemeinde and its zone entry, each its own read", async () => {
    const location = (): MockReply => {
      const s = snap("describeLocation");
      const d = s.data as Record<string, unknown>;
      return ok({ ...s, data: { ...d, gemeinde: { ...(d["gemeinde"] as object), slug: "koeln" } } });
    };
    const { m, a } = await page("de", { getDrivingRules: zone, describeLocation: location });
    if (a.area.kind !== "ok") throw new Error(`no area: ${a.area.kind}`);
    expect(all(a.area.html, "h3").map((h) => text(h)).at(-1)).toBe(BLOCKS_COPY.de.place.zone.head);
    expect(m.calls.filter((c) => c.operationId === "listPlaceCards").map((c) => [c.url.searchParams.get("place"), c.url.searchParams.get("city")])).toEqual([["koeln", "Köln"]]);
  });
});

describe("licence: every family whose data the station page shows has its credit on the page", () => {
  // SYNTHETIC lez answer, as above: the station's point inside the national register's zone of its town, crediting the
  // register as the API does (the zone read's families join the answer's attribution: viafrei-api's rules handler)
  const KEY = "uba_umweltzonen/de:zone:DE_NW_23";
  const UBA = (snap("describeLocation").meta["attribution"] as { family: string }[]).filter((x) => x.family === "uba_umweltzonen");
  const zone = (): MockReply => {
    const e0 = exampleOf<Env>("getDrivingRules");
    const e = { ...e0, meta: { ...e0.meta, attribution: [...(e0.meta["attribution"] as unknown[]), ...UBA] } };
    const data = { ...(e.data as Record<string, unknown>), topic: "lez", zones: [{ key: KEY, role: "zone", name: "DE_NW_23", city: "Köln", publisher: "Umweltbundesamt", inside: true, distanceM: 0, sameZone: [], sourceFamily: "uba_umweltzonen" }], zoneVerdict: { kind: "inside", zone: KEY, transfer: null, exemptRoad: null, distanceM: null, plaque: { from: "curated_entry", entry: "Köln", plakette: "green", covered: true }, liftedOn: null, dataDate: "2025-06-24", boundaryReadAt: null }, zoneCity: { name: "Köln", zone: null, plakette: "green", covered: true } };
    return ok({ ...e, data });
  };
  // the released contract's gemeinde.slug (the recording predates it): the town the connections card links
  const location = (): MockReply => {
    const s = snap("describeLocation");
    const d = s.data as Record<string, unknown>;
    return ok({ ...s, data: { ...d, gemeinde: { ...(d["gemeinde"] as object), slug: "koeln" } } });
  };
  type Credit = { family: string; text: string };
  type Answer = { data: unknown; meta: { attribution: Credit[] } };
  const isAnswer = (x: unknown): x is Answer => typeof x === "object" && x !== null && "data" in x && "meta" in x && Array.isArray((x as { meta: { attribution?: unknown } }).meta.attribution);
  /** Every answer a body holds: itself, or the bundle's cards. */
  const answersIn = (x: unknown): Answer[] => (isAnswer(x) ? [x] : typeof x === "object" && x !== null ? Object.values(x).flatMap(answersIn) : []);
  /** A value a person reads: words, never a key, an id, an instant or an address of the web. */
  const shown = (s: string): boolean => s.length >= 4 && /\p{L}/u.test(s) && !/^[a-z0-9_:./-]+$/u.test(s) && !/^[A-Z0-9_:./-]+$/u.test(s) && !/^\d{4}-\d\d/u.test(s) && !/^https?:/u.test(s);
  const leaves = (x: unknown): string[] => (typeof x === "string" ? [x] : Array.isArray(x) ? x.flatMap(leaves) : typeof x === "object" && x !== null ? Object.values(x).flatMap(leaves) : []);
  /** The values of an answer's data by the family they come from: a row's `sourceFamily` or its key's register, a section's `sources`. */
  const valuesByFamily = (data: unknown, out = new Map<string, Set<string>>()): Map<string, Set<string>> => {
    if (Array.isArray(data)) for (const x of data) valuesByFamily(x, out);
    else if (typeof data === "object" && data !== null) {
      const o = data as Record<string, unknown>;
      const key = typeof o["zoneKey"] === "string" ? o["zoneKey"] : typeof o["key"] === "string" ? o["key"] : null;
      const fams = [
        ...(typeof o["sourceFamily"] === "string" ? [o["sourceFamily"]] : []),
        ...(key !== null && key.includes("/") ? [key.slice(0, key.indexOf("/"))] : []),
        ...(Array.isArray(o["sources"]) ? o["sources"].filter((x): x is string => typeof x === "string") : []),
      ];
      for (const f of fams) {
        const set = out.get(f) ?? new Set<string>();
        for (const v of leaves(o).filter(shown)) set.add(v);
        out.set(f, set);
      }
      for (const v of Object.values(o)) valuesByFamily(v, out);
    }
    return out;
  };
  /** The page without its credits: what a family's data, not its credit, puts on the page. */
  const dataHtml = (html: string): string => html.replace(/<section[^>]*id="station-sources"[\s\S]*?<\/section>/u, "").replace(/<footer[\s\S]*?<\/footer>/gu, "").replace(/<p class="credit"[\s\S]*?<\/p>/gu, "");
  const dataText = (html: string): string => plainText(dataHtml(html));
  /** The page's text nodes, each as a person reads it: a value is shown when one of them is that value (never a part of another word). */
  const textNodes = (html: string): Set<string> => new Set(dataHtml(html).split(/<[^>]*>/u).map(plainText).filter((x) => x !== ""));
  /**
   * The families whose data the page shows, each with one value it shows. A value two families both hold (a platform
   * "4 A-C" of the timetable and of the DB board; "Hamm (Westf), Hauptbahnhof", which the board writes "Hamm (Westf)
   * Hbf", the DB board's own word) tells neither apart: only a value one family alone holds counts.
   */
  const renderedFamilies = (html: string, answers: readonly Answer[]): Map<string, string> => {
    const nodes = textNodes(html);
    const holders = new Map<string, Set<string>>();
    const credited = answers.flatMap((a) => [...valuesByFamily(a.data)].filter(([f]) => a.meta.attribution.some((c) => c.family === f)));
    const same = (v: string): string => plainText(v).toLowerCase().replace(/hauptbahnhof/gu, "hbf").replace(/bahnhof/gu, "bf").replace(/[^\p{L}\p{N}]+/gu, " ").trim();
    for (const [f, vs] of credited) for (const v of vs) holders.set(same(v), (holders.get(same(v)) ?? new Set()).add(f));
    const out = new Map<string, string>();
    for (const [f, vs] of credited) {
      const v = [...vs].find((x) => holders.get(same(x))?.size === 1 && nodes.has(plainText(x)));
      if (v !== undefined && !out.has(f)) out.set(f, v);
    }
    return out;
  };

  it("de: each rendered family's credit line stands on the page (the station's fragment and its area)", async () => {
    const answers: Answer[] = [];
    const m = createApiMock({ fields: ["StopBoard.slug", "StopBoard.pageKeys"], respond: { getStationPage: () => ok(pageOf()), listNearby: () => ok(nearby()), getDrivingRules: zone, describeLocation: location } });
    mocks.push(m);
    const fetchImpl: typeof m.fetch = async (u, init) => {
      const r = await m.fetch(u, init);
      const body = await r.json();
      answers.push(...answersIn(body));
      return { status: r.status, headers: r.headers, json: () => Promise.resolve(body) };
    };
    const a = await resolveStationPageFromApi("de", "koeln-hbf", { cache: createApiCache({ baseUrl: API_BASE, fetchImpl, env: {} }), now: () => NOW });
    if (a.state !== "current") throw new Error(`no page: ${a.state}`);
    if (a.area.kind !== "ok") throw new Error(`no area: ${a.area.kind}`);
    const html = a.html + a.area.html;
    const credits = new Map(answers.flatMap((x) => x.meta.attribution).map((c) => [c.family, c.text]));
    const rendered = renderedFamilies(html, answers);
    // the trace. The town: the connections card links the Gemeinde, BKG's row of the description (gemeinde.sourceFamily);
    // its name is every town's word, so it is followed by where it stands, not by its value. The zone: the area's zone
    // block is the lez answer's, which credits the national register. GeoNames: the description's municipality and
    // district are its only GeoNames rows, and no part of the page reads them.
    const town = (h: string): boolean => /<section[^>]*id="station-connections"[\s\S]*?href="\/de\/place\/koeln"/u.test(h);
    const zoneShown = (h: string): boolean => /<aside class="place__rules"/u.test(h);
    // the lifts: a row of the lifts card is a facility of the facilities answer, each its family's (sourceFamily); its
    // position is the publisher's own wording, so it is followed by where it stands, as the town and the zone
    const liftFamilies = [...new Set(answers.flatMap((x) => (typeof x.data === "object" && x.data !== null && Array.isArray((x.data as { facilities?: unknown }).facilities) ? (x.data as { facilities: { sourceFamily?: unknown }[] }).facilities.map((f) => f.sourceFamily).filter((f): f is string => typeof f === "string") : [])))];
    const liftShown = (h: string): boolean => /<li class="stlive__lift/u.test(h);
    expect(liftShown(html)).toBe(true);
    expect(liftFamilies).toContain("kvb_aufzugsstoerung");
    expect(town(html)).toBe(true);
    expect(zoneShown(html)).toBe(true);
    expect(rendered.has("geonames"), `GeoNames shown: ${rendered.get("geonames") ?? ""}`).toBe(false);
    expect(dataText(html)).not.toMatch(/Altstadt Nord|Kreisfreie Stadt/u);
    const check = (h: string): void => {
      const text = plainText(h);
      const shownFamilies = new Map([...renderedFamilies(h, answers), ...(town(h) ? [["bkg_gvisys", "the town"] as const] : []), ...(zoneShown(h) ? [["uba_umweltzonen", "the zone"] as const] : []), ...(liftShown(h) ? liftFamilies.map((f) => [f, "a lift"] as const) : [])]);
      for (const [f, v] of shownFamilies) expect(text, `${f} shows "${v}" without its credit`).toContain(plainText(credits.get(f) ?? f));
    };
    // mutants: the town's credit, the zone's and the lifts' taken off the page
    const without = (h: string, f: string): string => h.replaceAll(/<p class="credit[ "][\s\S]*?<\/p>/gu, (p) => (plainText(p).includes(plainText(credits.get(f) ?? "\u0000")) ? "" : p));
    turnsRed(check, html, without(html, "bkg_gvisys"));
    turnsRed(check, html, without(html, "uba_umweltzonen"));
    turnsRed(check, html, without(html, "kvb_aufzugsstoerung"));
    // and every family the page shows by value (the board's, the lifts', the places around): each one's credit taken off
    for (const f of rendered.keys()) turnsRed(check, html, without(html, f));
  });
});

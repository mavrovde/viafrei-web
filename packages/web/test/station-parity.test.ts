/**
 * The station page from viafrei-api renders what today's page renders: its sections in its order, in every live
 * language (`fixtures/todays-station-outline.json`, the outline recorded from today's page's own renderers over its
 * Köln Hbf test page, never typed by hand: `bash packages/web/scripts/record-todays-station-outline.sh <checkout of the
 * main app>`, recorded from the main app at the commit its `_about` names). Each card ported for it is held to today's
 * contents, and each check is shown to turn red on a mutant of the page; a part that was not read says so, never "none".
 * FIXTURES: the RECORDED production answers at Köln (`api-snapshots/`), the proposal's SYNTHETIC register record of
 * Köln Hbf (header, facility flags, stepless access), and the SYNTHETIC rows each case names.
 */
import { readFileSync } from "node:fs";
import { all, first, text, type El } from "@viafrei/design/testing";
import { afterEach, describe, expect, it } from "vitest";
import { createApiCache } from "../src/api/cache.js";
import type { BlockRead } from "../src/blocks/common.js";
import { BLOCKS_COPY, fill } from "../src/blocks/copy.js";
import { renderStationPage, STATION_NEARBY, STATION_PARKING_CHARGING_M, type StationReads } from "../src/blocks/station-page.js";
import { liftPlaceFirst } from "../src/lib/place-head.js";
import { resolveStationPageFromApi } from "../src/lib/station-page.js";
import { LIVE_LANGS, type Lang } from "../src/site/pages.js";
import { API_BASE, UNRECORDED, createApiMock, exampleOf, problem, snapshotOf, type ApiMock, type MockReply } from "./api-mock.js";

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
  const m = createApiMock({ fields: ["StopBoard.slug"], respond: { getStationPage: () => ok(pageOf()), listNearby: () => ok(nearby()), ...respond } });
  mocks.push(m);
  const a = await resolveStationPageFromApi(lang, "koeln-hbf", { cache: createApiCache({ baseUrl: API_BASE, fetchImpl: m.fetch, env: {} }), now: () => NOW });
  if (a.kind !== "page") throw new Error(`no page: ${a.kind}`);
  return { m, a };
};

const strip = (s: string): string => s.replace(/<[^>]*>/g, "").replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/\s+/g, " ").trim();
/** Each h2 in page order, its id, its text and the h3s under it: the recorder's own reading. */
function outlineOf(html: string): Outline {
  const out: { id: string; text: string; h3: string[] }[] = [];
  for (const m of html.matchAll(/<h([23])\b([^>]*)>([\s\S]*?)<\/h\1>/g)) {
    const t = strip(m[3] ?? "");
    if (m[1] === "2") out.push({ id: /\bid="([^"]*)"/.exec(m[2] ?? "")?.[1] ?? "", text: t, h3: [] });
    else out[out.length - 1]?.h3.push(t);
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

  it("DB's train board is no card of today's page: not read, not written", async () => {
    const { a, m } = await page("de");
    expect(m.calls.some((c) => c.operationId === "getTrainBoard")).toBe(false);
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
    expect(q("listChargingOptions").map((p) => p.get("radius_m"))).toContain("500");
    const at = q("listStopBoards")[0]?.get("at");
    for (const id of ["listRoadConditions", "listParkingOptions", "listChargingOptions"]) expect(q(id)[0]?.get("at"), id).toBe(at);
  });
});

// ---------------------------------------------------------------- the cards, rendered over SYNTHETIC rows

const env = (id: string): BlockRead => {
  const e = snap(id) as unknown as { data: unknown; meta: BlockRead["meta"] };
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
const stop = (stopId: string, name: string, distanceM: number, n: number, slug: string | null = null) => ({ id: `1:${stopId}`, stopId, name, slug, distanceM, location: { lat: 50.94, lon: 6.96 }, departures: Array.from({ length: n }, (_, i) => dep(i * 5 + 2, String(i + 1))) });
const STOPS = {
  stops: [
    stop("de:05315:11201:1:1", "Köln Hbf", 50, 4), // the station's own family: left out
    stop("de:05315:11213:1:1", "Breslauer Platz", 230, 4),
    stop("de:05315:11211:1:11", "Dom/Hbf", 75, 1),
    stop("de:05315:11211:2:21", "Dom/Hbf", 90, 2), // the same family again: one stop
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

  it("the stops within the walk that are not the station's own, nearest first, one per stop family, lettered, each with its walk, three departures and the link to all", () => {
    const card = html();
    const check = (h: string): void => {
      expect(text(one(h, ".stpage__lead"))).toBe(fill(W.lead, { d: "400 m" }));
      const items = all(h, "li.stlive__stop");
      expect(items.map((x) => text(one(x, "h3")))).toEqual(["A Dom/Hbf", "B Breslauer Platz"]);
      expect(items.map((x) => one(x, "h3 a").attrs["href"])).toEqual(["/de/station/koeln-hbf/stop/de-05315-11211", "/de/station/koeln-hbf/stop/de-05315-11213"]);
      expect(items.map((x) => text(one(x, ".stlive__stopmeta")))).toEqual([`100 m · ${fill(S.walk, { w: 1 })}`, `250 m · ${fill(S.walk, { w: 3 })}`]);
      expect(items.map((x) => all(x, "tbody tr").length)).toEqual([1, 3]);
      expect(items.map((x) => all(x, ".stlive__all a").map((y) => y.attrs["href"]))).toEqual([[], ["/de/station/koeln-hbf/stop/de-05315-11213"]]);
    };
    turnsRed(check, card, card.replace('aria-hidden="true">A</span>', 'aria-hidden="true">C</span>'));
    turnsRed(check, card, card.replace(/<p class="stlive__all">[\s\S]*?<\/p>/u, ""));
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
    expect(all(html({ stops: block("listStopBoards", STOPS, true) }), ".fresh--stale").map((x) => text(one(x, ".fresh__w")))).toEqual([BLOCKS_COPY.de.mw.panels.state.stale]);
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
      expect(halves.map((x) => kids(one(x, "ul.pcard__list"), "li"))).toEqual([inRing(env("listParkingOptions")), inRing(env("listChargingOptions"))]);
      expect(halves.map((x) => first(x, ".pcard__foot") === null)).toEqual([false, false]);
    };
    turnsRed(check, card, card.replace(/(<ul class="pcard__list">)<li[\s\S]*?<\/li>/u, "$1"));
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

describe("the sources: today's card", () => {
  const c = BLOCKS_COPY.de.station;
  it("every source the page's answers credit, once, with its Stand where the answer states one; never Tankerkönig", () => {
    const html = outer(render("de"), "station-sources");
    const fams = new Set((snap("getStationPage").meta["attribution"] as { family: string }[]).map((a) => a.family));
    const check = (h: string): void => {
      expect(text(one(h, "h2"))).toBe(c.sources.title);
      expect(text(one(h, ".stpage__lead"))).toBe(c.sources.lead);
      expect(all(h, "ul.stpage__sources li")).toHaveLength(fams.size);
      // the timetable's instant (the page answer's freshness) as its day
      expect(all(h, ".stpage__stand").length).toBeGreaterThan(0);
      expect(text(one(h, "ul"))).not.toMatch(/Tankerk/u);
    };
    turnsRed(check, html, html.replace(/<li>[\s\S]*?<\/li>/u, ""));
  });

  it("a part not read adds no source: only the answers that came are credited", () => {
    const n = (o: Partial<StationReads>): number => all(outer(render("de", o), "station-sources"), "ul.stpage__sources li").length;
    expect(n({ nearby: env("listNearby"), stations: env("listStations") })).toBeGreaterThan(n({}));
  });

  it("the page answer failing leaves no page at all, never a sources card naming nothing", async () => {
    const m = createApiMock({ respond: { getStationPage: () => problem(503, "unavailable") } });
    mocks.push(m);
    const a = await resolveStationPageFromApi("de", "koeln-hbf", { cache: createApiCache({ baseUrl: API_BASE, fetchImpl: m.fetch, env: {} }), now: () => NOW });
    expect(a.kind).not.toBe("page");
  });
});

/**
 * The station page from viafrei-api (viafrei-web#13): `getStationPage` by the page's slug
 * (the proposed `getStationPage.stationId`, its SYNTHETIC header example), `listStationDepartures` and
 * `listStationFacilities` as recorded at Köln (`api-snapshots/`), the place cards of the station's point. Today's
 * sections in today's order are held by `station-parity.test.ts`. Every outcome: the page, an unknown slug (404 once the API takes slugs, 503 while proposed), a failed read (503), another spelling and a renamed station
 * (301), each part empty, stale and unreadable; the fuel datum stays the person-gated fragment's.
 */
import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it } from "vitest";
import { PAGE_HEAD_COPY } from "@viafrei/design";
import { all, first, text } from "@viafrei/design/testing";
import { createApiCache } from "../src/api/cache.js";
import type { BlockRead } from "../src/blocks/common.js";
import { BLOCKS_COPY, fill } from "../src/blocks/copy.js";
import { renderStationPage } from "../src/features/station/page.js";
import type { StationReads } from "../src/features/station/read.js";
import { aroundItemsOf } from "../src/features/station/around.js";
import { BOARD_SHOWN, STATION_LIMITS } from "../src/features/station/rules.js";
import { creditsIn } from "../src/lib/sources-line.js";
import { liftPlaceFirst } from "../src/lib/place-head.js";
import { stationDepartures } from "../e2e/api-world-station.js";
import { SETTING_SPECS } from "../src/lib/settings.js";
import { stationHeadOf } from "../src/features/station/name.js";
import { resolveStationPageFromApi } from "../src/features/station/resolve.js";
import { LIVE_LANGS as LANGS, type Lang } from "../src/site/pages.js";
import { API_BASE, UNRECORDED, createApiMock, exampleOf, problem, snapshotOf, withAddedFields, type ApiMock, type MockReply } from "./api-mock.js";

/** An around block's shape: the place cards' section. */
const AREA_SHAPE = /^<section class="place" id="place-cards"/;

type Env = { data: unknown; meta: Record<string, unknown> & { generatedAt: string } };
const snap = (id: string): Env => {
  const s = snapshotOf<Env>(id);
  if (s === undefined) throw new Error(`no recorded ${id}`);
  // how a unit is to be called, which the recording predates
  return withAddedFields(id, s, ["StationFacility.label", "StationFacility.descriptionShown"]);
};
const ok = (body: unknown): MockReply => ({ status: 200, body });
const NOW = new Date(snap("getStationPage").meta.generatedAt);
/** Every Tankerkönig marker a page could carry: the name, the domain, the credit, and the price card's own classes. */
const FUEL = /tankerk(?:ö|oe)nig|MTS-K|creativecommons\.tankerkoenig|fuel-price|fuelst|place-fuel--|\be10\b|diesel|super e5/iu;

type Example = { stationId: string; header: Record<string, unknown>; flags: string[]; steplessAccess: string };
const EXAMPLE = UNRECORDED.keys["getStationPage.stationId"]?.["x-example"] as Example;

type Section = Record<string, unknown> & { id: string };
/** The recorded page answer with the proposal's SYNTHETIC register record (header, facility flags, stepless access). */
const pageOf = (patch: (s: Section[]) => void = () => undefined): Env => {
  const s = snap("getStationPage");
  const secs = (s.data as { sections: Section[] }).sections;
  for (const x of secs) {
    if (x.id === "header") x["header"] = { ...EXAMPLE.header };
    if (x.id === "step_free_now") x["stepFreeNow"] = { ...(x["stepFreeNow"] as object), steplessAccess: EXAMPLE.steplessAccess };
    if (x.id === "parking_charging") x["facilities"] = { ...(x["facilities"] as object), flags: EXAMPLE.flags };
  }
  patch(secs);
  return { ...s, data: { ...(s.data as object), pageUrl: "https://viafrei.de/de/station/koeln-hbf" } };
};
/** The proposed parameter: the slug of the example answers it, every other slug the API's 404. */
const pageBy = (body: () => Env) => (url: URL): MockReply => (decodeURIComponent(url.pathname.split("/")[3] ?? "") === EXAMPLE.stationId ? ok(body()) : problem(404, "not-found"));

/** The recorded `listNearby` cut to the categories the place cards ask, as `place-cards-13.test.ts` cuts it. */
const nearby = (): Env => {
  const s = snap("listNearby");
  const d = s.data as { junctions: { sourceFamily: string }[]; junctionsFrom: unknown };
  const needs = (exampleOf<Env>("listNearby").data as { needs: { places: { sourceFamily: string }[] }[] }).needs;
  const fams = new Set([...d.junctions.map((x) => x.sourceFamily), ...needs.flatMap((n) => n.places.map((x) => x.sourceFamily))]);
  const meta = s.meta as unknown as { attribution: { family: string }[]; notes: { condition: string[]; purpose: string[] } };
  const fuelNote = /MTS-K|Kraftstoff/u;
  return {
    data: { stations: [], junctions: d.junctions, junctionsFrom: d.junctionsFrom, needs },
    meta: { ...s.meta, attribution: meta.attribution.filter((a) => fams.has(a.family)), notes: { condition: meta.notes.condition.filter((n) => !fuelNote.test(n)), purpose: meta.notes.purpose.filter((n) => !fuelNote.test(n)) } },
  };
};

/** The board: the recorded departures, and as arrivals the same rows each with a SYNTHETIC origin (`Departure.origin`, a made-up first stop). */
const arrivalsOf = (url: URL): MockReply => {
  const s = snap("listStationDepartures");
  if (url.searchParams.get("direction") !== "arrivals") return ok(s);
  const d = s.data as { departures: Record<string, unknown>[] };
  return ok({ ...s, data: { ...d, departures: d.departures.map((x, i) => ({ ...x, origin: `Beispielstadt ${String(i + 1)}` })) } });
};

let mocks: ApiMock[] = [];
afterEach(() => {
  for (const m of mocks) m.assertClean();
  mocks = [];
});
const apiOf = (respond: Readonly<Record<string, (url: URL) => MockReply>> = {}) => {
  const m = createApiMock({ fields: ["StopBoard.slug", "StopBoard.pageKeys", "StationFacility.label", "StationFacility.descriptionShown"], respond: { getStationPage: pageBy(() => pageOf()), listNearby: () => ok(nearby()), ...respond } });
  mocks.push(m);
  return { m, api: { cache: createApiCache({ baseUrl: API_BASE, fetchImpl: m.fetch, env: {} }), now: () => NOW } };
};
const resolve = async (lang: Lang, slug: string, respond: Readonly<Record<string, (url: URL) => MockReply>> = {}) => {
  const { m, api } = apiOf(respond);
  return { m, a: await resolveStationPageFromApi(lang, slug, api) };
};
const page = async (lang: Lang, respond: Readonly<Record<string, (url: URL) => MockReply>> = {}) => {
  const { m, a } = await resolve(lang, "koeln-hbf", respond);
  if (a.state !== "current") throw new Error(`no page: ${a.state}`);
  return { m, a };
};
const one = (html: string | ReturnType<typeof first>, sel: string) => {
  const e = first(html ?? "", sel);
  if (e === null) throw new Error(`no ${sel}`);
  return e;
};
const blockOf = (body: unknown, stale = false): BlockRead => {
  const e = body as { data: unknown; meta: BlockRead["meta"] };
  return { data: e.data, meta: { ...e.meta, notesByFamily: {} }, heldMs: 0, stale };
};
const reads = (o: Partial<StationReads> = {}): StationReads => ({ page: blockOf(pageOf()), board: blockOf(snap("listStationDepartures")), lifts: blockOf(snap("listStationFacilities")), ...o });
const render = (lang: Lang, o: Partial<StationReads> = {}): string => {
  const r = renderStationPage(lang, reads(o), NOW);
  if (r === null) throw new Error("no page");
  return r.html;
};

describe("the station page from the API", () => {
  it("its around cards link the page of the station's Gemeinde (the fuel card's prices are read by that link), from the one description of the point", async () => {
    const loc = snap("describeLocation") as { data: Record<string, unknown>; meta: unknown };
    const { a, m } = await page("de", { describeLocation: () => ok({ ...loc, data: { ...loc.data, gemeinde: { name: "Köln", code: "05315000", inside: true, kreis: "Köln", bezirk: "Köln", sourceFamily: "bkg_gvisys", slug: "koeln" } } }) });
    if (a.area.kind !== "ok") throw new Error(`no area: ${a.area.kind}`);
    expect(all(a.area.html, "a.place__page").map((x) => x.attrs["href"])).toEqual(["/de/place/koeln"]);
    expect(m.calls.filter((c) => c.operationId === "describeLocation")).toHaveLength(1);
  });

  it("names the station by its slug's register record and writes its first screen in the main app's contract", async () => {
    const { a, m } = await page("de");
    const head = stationHeadOf(a.html);
    expect(head.name).toBe("Köln Hbf");
    expect(a.path).toBe("/de/station/koeln-hbf");
    expect(a.facts).toMatchObject({ street: "Trankgasse 11", zip: "50667", city: "Köln", land: "Nordrhein-Westfalen", landKey: "05", stepless: "yes", source: "db_stada", amenities: ["WC", "Schließfächer", "DB Lounge", "WLAN"] });
    const lifted = liftPlaceFirst(head.html);
    // the recorded rail lamp (red: line 5; 3 of 38 cancelled) and the recorded lift out of service, in the main app's words
    expect(text(one(lifted.first ?? "", ".statusline__text"))).toBe("Linie 5: Rot · Ausfälle: 3 von 38 · Aufzüge/Rolltreppen außer Betrieb: 1 · Stand 19:45");
    expect(one(lifted.first ?? "", ".statusline").attrs["class"]).toBe("statusline statusline--red");
    // the operator's note on the lifts stands in view, so the block claims nothing to a snippet (today's `guardNow`)
    expect(first(lifted.first ?? "", ".pagefirst__now[data-nosnippet] .statusline")).not.toBeNull();
    expect(creditsIn(lifted.first ?? "")).toMatch(/Kölner Verkehrs-Betriebe AG/u);
    // the recorded answer lists no platform and no alert: those chips count 0 and stand out of the row, as today's
    expect(all(lifted.first ?? "", ".jumps__chip").map((x) => x.attrs["href"])).toEqual(["#pcard-station-board", "#pcard-station-lifts"]);
    expect(text(one(a.html, ".stpage__kicker"))).toBe("Bahnhof · Bahnhofskategorie 1");
    // the page asked the slug once, each part by the same slug; DB's train board is no card of today's page
    const q = (id: string) => m.calls.filter((c) => c.operationId === id).map((c) => `${c.url.pathname}?${c.url.searchParams.toString()}`);
    expect(q("getStationPage")).toEqual(["/v1/stations/koeln-hbf/page?departures=1&lang=de"]);
    expect(q("listStationDepartures")).toEqual([`/v1/stations/koeln-hbf/departures?limit=${String(STATION_LIMITS.board)}&choices=true&lang=de`, `/v1/stations/koeln-hbf/departures?limit=${String(STATION_LIMITS.board)}&direction=arrivals&choices=true&lang=de`]);
    // around and connections: the place cards' bundled read carries the nearby answer (no read of its own), the town at the point, the stations near it
    expect(q("listNearby")).toEqual([]);
    expect(q("listPlaceCards")).toEqual(["/v1/place-cards?at=50.94181%2C6.95761&lang=de"]);
    expect(q("describeLocation")).toEqual(["/v1/location?at=50.94181%2C6.95761&lang=de"]);
    expect(q("listStations")).toEqual(["/v1/stations?at=50.94181%2C6.95761&radius_m=25000&limit=9&railway=true&lang=de"]);
    expect(q("listStationFacilities")).toEqual([`/v1/stations/koeln-hbf/facilities?limit=${String(STATION_LIMITS.lifts)}&lang=de`]);
    // DB's train board is read for its interchange alone (the lines here), one departure, the least it lists
    expect(q("getTrainBoard")).toEqual(["/v1/train-boards/8000207?limit=1&lang=de"]);
  });

  it("writes the board, the lifts, the platforms, the disruptions and the facilities, each with its own credit", async () => {
    const { a } = await page("de");
    const board = one(a.html, "#pcard-station-board");
    const rec = snap("listStationDepartures").data as { departures: unknown[]; window: { matched: number } };
    expect(all(one(board, "#pcard-station-board-dep"), "tr.pcard__dep").length).toBe(rec.departures.length);
    // 2026-12-15: the window's rows past the read stand behind the pager's fold (read when opened), never only counted
    expect(text(one(one(board, "#pcard-station-board-dep"), "details.pager summary"))).toBe(fill(BLOCKS_COPY.de.station.live.boardMore, { n: rec.window.matched - rec.departures.length }));
    expect(text(one(board, ".pcard__foot"))).toMatch(/DELFI/u);
    const lifts = one(a.html, "#pcard-station-lifts");
    expect(lifts.attrs["class"]).toContain("pcard--attention");
    expect(text(one(lifts, ".stpage__lead"))).toBe("Anlagen an diesem Bahnhof: 4");
    expect(all(lifts, ".stlive__lift").map((x) => (x.attrs["class"] ?? "").split(" ")[1])).toEqual(["stlive__lift--inactive", "stlive__lift--active", "stlive__lift--active", "stlive__lift--active"]);
    // a KVB unit by its Kennung, never KVB's own description (#487, 0.11.7's `kvbUnitLabel`)
    expect(text(one(lifts, ".stlive__lift"))).toBe("🛗Aufzug Anlage Nr. 011-04: ⛔außer Betrieb");
    expect(text(lifts)).not.toContain("HÜ 011");
    // the recorded answer holds no platforms and no alert: each says so
    expect(text(one(one(a.html, "#pcard-station-platforms"), ".stpage__lead"))).toBe(BLOCKS_COPY.de.station.platforms.none);
    expect(text(one(one(a.html, "#pcard-station-alerts"), ".stpage__lead"))).toBe(fill(BLOCKS_COPY.de.station.live.alertsNone, { t: "19:45" }));
    expect(all(one(a.html, "#station-facilities"), ".stpage__flags li").map(text)).toEqual(["♿Stufenfreier Zugang", "🚻WC", "🧳Schließfächer", "🛋️DB Lounge", "📶WLAN"]);
    // and the place cards of the station's point
    if (a.area.kind !== "ok") throw new Error(`no area: ${a.area.kind}`);
    expect(a.area.html).toMatch(AREA_SHAPE);
    expect(text(one(a.area.html, "#place-title"))).toBe("In der Nähe von Köln Hbf");
  });

  it("is the 404 for a slug no station carries, a 503 when the page's read fails, a 301 for another spelling or a renamed station", async () => {
    // getStationPage takes the slug (the contract at ecee25e5): its 404 is "no such station"
    expect((await resolve("de", "nirgendwo-hbf")).a).toEqual({ state: "unknown" });
    // the API's 410: a station closed for good, gone; one closed for a shorter time is its 404, the 404 page
    expect((await resolve("de", "koeln-hbf", { getStationPage: () => problem(410, "gone") })).a).toEqual({ state: "ended" });
    expect((await resolve("de", "koeln-hbf", { getStationPage: () => problem(404, "not-found") })).a).toEqual({ state: "unknown" });
    // a 404 or a 410 that is no word of the API's own says nothing about the address
    expect((await resolve("de", "koeln-hbf", { getStationPage: () => ({ status: 404, body: "not found" }) })).a).toEqual({ state: "untold" });
    expect((await resolve("de", "koeln-hbf", { getStationPage: () => ({ status: 410, body: "gone" }) })).a).toEqual({ state: "untold" });
    expect((await resolve("de", "koeln-hbf", { getStationPage: () => problem(500, "internal") })).a).toEqual({ state: "untold" });
    expect((await resolve("de", "koeln-hbf", { getStationPage: () => problem(503, "unavailable") })).a).toEqual({ state: "untold" });
    // an answer that names no station is no page either
    expect((await resolve("de", "koeln-hbf", { getStationPage: () => ok({ ...snap("getStationPage"), data: null }) })).a).toEqual({ state: "untold" });
    const spelled = await resolve("de", "Köln Hbf");
    expect(spelled.a).toMatchObject({ state: "current", path: "/de/station/koeln-hbf" });
    expect((await resolve("de", "", {})).a).toEqual({ state: "unknown" });
    const renamed = pageBy(() => pageOf((s) => ((s.find((x) => x.id === "header")?.["header"] as Record<string, unknown>)["slug"] = "koeln-hauptbahnhof")));
    expect((await resolve("en", "koeln-hbf", { getStationPage: renamed })).a).toEqual({ state: "moved", to: "/en/station/koeln-hauptbahnhof" });
  });

  it("stands when a part fails: each failed part says so in its card, the page and the others are written", async () => {
    const down = () => problem(503, "unavailable");
    const { a } = await page("en", { listStationDepartures: down, listStationFacilities: down, listStopBoards: down, listRoadConditions: down, listParkingOptions: down, listChargingOptions: down });
    const l = BLOCKS_COPY.en.station.live;
    expect(text(one(one(a.html, "#pcard-station-board"), ".stpage__lead"))).toBe(l.boardError);
    expect(text(one(one(a.html, "#pcard-station-lifts"), ".stpage__lead"))).toBe(l.liftsError);
    for (const id of ["board", "lifts", "nearby", "around"]) expect(all(one(a.html, `#pcard-station-${id}`), ".pcard__foot"), id).toEqual([]);
    // the stops nearby, the roads, the parking and the charging: each half says it could not read them, never "none"
    expect(all(one(a.html, "#pcard-station-nearby"), ".stpage__note").map((x) => text(x))).toEqual([BLOCKS_COPY.en.station.nearby.error, BLOCKS_COPY.en.station.nearby.roadsError]);
    // the status line no longer counts lifts it could not read
    expect(text(one(a.html, ".statusline__text"))).toBe("Line 5: Red · Cancelled: 3 of 38 · as of 19:45");
  });

  it("pages a stop the register does not hold from today's answer: its own name, no DB board, no facilities", async () => {
    const today = (url: URL): MockReply => (url.pathname.includes(EXAMPLE.stationId) ? ok(snap("getStationPage")) : problem(404, "not-found"));
    const { a, m } = await page("de", { getStationPage: today });
    expect(stationHeadOf(a.html).name).toBe("Köln Dom/Hbf");
    expect(all(a.html, "#pcard-station-trains")).toEqual([]);
    expect(all(a.html, "#station-facilities")).toEqual([]);
    expect(m.calls.some((c) => c.operationId === "getTrainBoard")).toBe(false);
    expect(a.facts?.source).toBe("delfi_zhv");
  });

  it("says each part empty, and a kept answer past its life old, never as current", () => {
    const l = BLOCKS_COPY.de.station.live;
    const b = snap("listStationDepartures") as Env & { data: Record<string, unknown> };
    const f = snap("listStationFacilities") as Env & { data: Record<string, unknown> };
    const html = render("de", {
      board: blockOf({ ...b, data: { ...b.data, departures: [] } }),
      lifts: blockOf({ ...f, data: { ...f.data, facilities: [], counts: { active: 0, inactive: 0, unknown: 0 } } }),
    });
    expect(text(one(one(html, "#pcard-station-board"), ".stpage__lead"))).toBe(fill(l.boardNone, { m: 60 }));
    expect(text(one(one(html, "#pcard-station-lifts"), ".stpage__lead"))).toBe(l.liftsNone);
    expect(text(one(html, ".statusline__text"))).toBe("Linie 5: Rot · Ausfälle: 3 von 38 · Stand 19:45");
    const stale = render("de", { board: blockOf(b, true), lifts: blockOf(f, true) });
    for (const id of ["board", "lifts"]) expect(all(one(stale, `#pcard-station-${id}`), ".fresh--stale").length, id).toBe(1);
    expect(all(render("de"), ".fresh--stale")).toEqual([]);
  });

  it("writes every lamp, every reason, every lift state, the platforms' facts and each alert", () => {
    const amp = (railAmpel: unknown) => pageOf((s) => (s.find((x) => x.id === "rail_ampel")!["railAmpel"] = railAmpel));
    const status = (p: Env) => one(render("en", { page: blockOf(p) }), ".statusline");
    const green = status(amp({ lamp: "green", trips: 12, reasons: [], lines: [] }));
    expect(green.attrs["class"]).toBe("statusline statusline--green");
    // its messages, its lifts and its board are read and hold none
    const none = pageOf((s) => {
      s.find((x) => x.id === "rail_ampel")!["railAmpel"] = { lamp: "green", trips: 12, reasons: [], lines: [] };
      s.find((x) => x.id === "service_alerts")!["alerts"] = [];
    });
    const working = snap("listStationFacilities") as Env & { data: Record<string, unknown> };
    const quiet = renderStationPage("en", reads({ page: blockOf(none), lifts: blockOf({ ...working, data: { ...working.data, facilities: [], counts: { active: 2, inactive: 0, unknown: 0 } } }) }), NOW);
    expect(one(quiet?.html ?? "", ".statusline").attrs["class"]).toBe("statusline statusline--green");
    expect(text(one(quiet?.html ?? "", ".statusline__text"))).toBe(`${BLOCKS_COPY.en.station.rail.green} · as of 19:45`);
    const few = renderStationPage("en", reads({ page: blockOf(amp({ lamp: "unknown", trips: 1, reasons: [], lines: [] })), lifts: null }), NOW);
    expect(one(few?.html ?? "", ".statusline").attrs["class"]).toBe("statusline statusline--unknown");
    expect(one(few?.html ?? "", ".statusline__lamp").attrs["aria-label"]).toBe(PAGE_HEAD_COPY.en.lamp.unknown);
    const reasons = [
      { kind: "late", lamp: "red", n: 16, of: 40 },
      { kind: "median", lamp: "red", min: 15 },
      { kind: "platform", lamp: "yellow", n: 3 },
      { kind: "alert", lamp: "yellow", n: 2 },
      { kind: "sight", lamp: "yellow", sources: ["tripupdates"] },
    ];
    // a reason of a kind the page does not know is left out, never a blank part
    const all5 = renderStationPage("en", reads({ page: blockOf(amp({ lamp: "red", trips: 40, reasons: [...reasons, { kind: "newkind", lamp: "red", n: 1 }], lines: [] })), lifts: null }), NOW);
    expect(text(one(all5?.html ?? "", ".statusline__text"))).toBe("More than 5 min late: 16 of 40 · Median delay: 15 min · Platform changes: 3 · Disruption notices: 2 · Limited view: real-time data may be out of date · as of 19:45");
    // the lifts: out of service, working, unknown, a shared name by its number; a translated page names a unit by the
    // tracks its German position names and never prints the operator's German reason (0.11.7's `placeOf`/`liftItem`)
    const f = snap("listStationFacilities") as Env & { data: Record<string, unknown> };
    const base = { id: "x", kind: "escalator", position: "zu Gleis 1", sourceFamily: "db_fasta", equipmentNo: "011-51", stateExplanation: null, nameShared: false };
    const facilities = [
      { ...base, state: "inactive", stateExplanation: "under maintenance" },
      { ...base, state: "unknown", kind: "elevator" },
      { ...base, state: "active", nameShared: true },
      { ...base, state: "active", kind: "travelator", position: null, equipmentNo: null },
    ];
    const lifts = one(render("en", { lifts: blockOf({ ...f, data: { ...f.data, facilities, counts: { active: 2, inactive: 1, unknown: 1 } } }) }), "#pcard-station-lifts");
    expect(all(lifts, ".stlive__lift").map(text)).toEqual(["↗Escalator platform 1: ⛔out of service", "🛗Lift platform 1: ?state unknown", "↗Escalator unit no. 011-51: ✓working", "→Travelator ✓working"]);
    // the platforms: the inventory's rows with their facts; an unassessed one's facts are unknown, never no
    const platforms = { releasedOn: "2026-11-30", stations: [{ name: "Köln Hbf", station: null, stepFreeCounts: { yes: 1, partial: 0, no: 0, unknown: 1 }, total: 2, list: [
      { name: null, tracks: ["1"], stated: true, facts: { stepFree: "yes", wheelchair: "yes", tactileGuidance: "partial", levelBoarding: "no" }, heightCm: { min: 76, max: 76 } },
      { name: "Bahnsteig Gleis 2/3", tracks: ["2", "3"], stated: false, facts: { stepFree: "no", wheelchair: "no", tactileGuidance: "no", levelBoarding: "no" }, heightCm: { min: 55, max: 76 } },
    ] }] };
    const withPl = render("de", { page: blockOf(pageOf((s) => Object.assign(s.find((x) => x.id === "platforms")!, { asOf: "2026-11-30T01:46:39Z", sources: ["db_openstation"], platforms }))) });
    const pl = one(withPl, "#pcard-station-platforms");
    expect(text(one(pl, ".stpage__lead"))).toBe("2 Bahnsteige");
    expect(all(pl, "tr").slice(1).map((r) => [...all(r, "th"), ...all(r, "td")].map(text))).toEqual([
      ["Gleis 1", "76 cm", "ja", "ja", "teilweise", "nein"],
      ["Bahnsteig Gleis 2/3", "55–76 cm", "keine Angabe", "keine Angabe", "keine Angabe", "keine Angabe"],
    ]);
    // the alerts: each headline, at the station and its lines
    const alerts = [{ header: "Aufzug defekt", lines: [], atStation: true, until: null }, { header: "Bauarbeiten", lines: ["5", "16"], atStation: false, until: null }];
    const withAl = render("de", { page: blockOf(pageOf((s) => Object.assign(s.find((x) => x.id === "service_alerts")!, { sources: ["delfi_siri_sx"], alerts }))) });
    const al = one(withAl, "#pcard-station-alerts");
    expect(al.attrs["class"]).toContain("pcard--attention");
    expect(all(al, "li").map(text)).toEqual(["Aufzug defekt · an diesem Bahnhof", "Bauarbeiten · Linie 5, 16"]);
  });

  it("credits only the families a card shows, and names no source the answer does not credit", () => {
    const html = render("de");
    const p = snap("getStationPage") as Env & { meta: { attribution: { family: string; text: string }[] } };
    const lifts = text(one(one(html, "#pcard-station-lifts"), ".pcard__foot"));
    const kvb = p.meta.attribution.find((a) => a.family === "kvb_aufzugsstoerung");
    expect(lifts).toContain(kvb?.text.slice(0, 20));
    expect(lifts).not.toMatch(/DELFI/u);
    // the facilities' flags come with the register's header: today's header names delfi_static alone
    expect(text(one(one(html, "#station-facilities"), ".pcard__foot"))).toMatch(/DELFI/u);
  });

  it("writes no Tankerkönig datum and asks no fuel operation, in the page or in its place cards", async () => {
    for (const lang of ["de", "en"] as const) {
      const { a, m } = await page(lang);
      expect(a.html, lang).not.toMatch(FUEL);
      expect(a.area.kind === "ok" ? a.area.html : "", lang).not.toMatch(FUEL);
      expect(m.calls.some((c) => /fuel/u.test(c.url.pathname)), lang).toBe(false);
    }
  });

  it("answers every address from the API: the board's choices, the charging filter, the step-free view as the board's", () => {
    const src = readFileSync(new URL("../src/pages/[lang]/station/[slug].astro", import.meta.url), "utf8");
    expect(src).toMatch(/\(lang\) => resolveStationPageStreamed\(lang, Astro\.params\["slug"\] \?\? "", \{ cache: siteApiCache\(env\.apiUrl\), timeoutMs \}, params\)\);/u);
    expect(src).toMatch(/if \(params\.get\("access"\) === "1" && !params\.has\("stepfree"\)\) params\.set\("stepfree", "1"\);/u);
    expect(src).not.toMatch(/resolveStationPage\(/u);
  });
});

describe("the arrivals, around the station and its connections (the main app's cards)", () => {
  const W = BLOCKS_COPY.de.station;
  const block = (data: unknown, families: string[]): BlockRead => {
    const meta = snap("listNearby").meta as unknown as BlockRead["meta"];
    return { data, meta: { ...meta, attribution: meta.attribution.filter((a) => families.includes(a.family)), notesByFamily: {} }, heldMs: 0, stale: false };
  };

  it("writes the departures and the arrivals as the main app's two tabs, the arrivals with their origins under From", async () => {
    const m = createApiMock({ fields: ["StopBoard.slug", "StopBoard.pageKeys", "StationFacility.label", "StationFacility.descriptionShown", "Departure.origin"], respond: { getStationPage: pageBy(() => pageOf()), listNearby: () => ok(nearby()), listStationDepartures: arrivalsOf } });
    mocks.push(m);
    const a = await resolveStationPageFromApi("de", "koeln-hbf", { cache: createApiCache({ baseUrl: API_BASE, fetchImpl: m.fetch, env: {} }), now: () => NOW });
    if (a.state !== "current") throw new Error(a.state);
    const board = one(a.html, "#pcard-station-board");
    expect(one(board, ".stlive__tabs").attrs["hidden"]).toBe("");
    expect(all(board, ".stlive__tab").map((x) => [text(x), x.attrs["aria-selected"]])).toEqual([[W.live.boardTitle, "true"], [W.live.arrivalsTitle, "false"]]);
    const arr = one(board, "#pcard-station-board-arr");
    expect(text(one(arr, ".stlive__panelh"))).toBe(W.live.arrivalsTitle);
    expect(all(arr, "th").map((x) => text(x))[2]).toBe(W.live.colFrom);
    expect(text(one(arr, ".pcard__to"))).toBe("Beispielstadt 1");
    expect(text(one(arr, ".stpage__lead"))).toBe(fill(W.live.arrivalsLead, { t: "19:45" }));
    expect(all(one(board, "#pcard-station-board-dep"), "th").map((x) => text(x))[2]).toBe(BLOCKS_COPY.de.board.colTo);
  });

  it("keeps the departures when the arrivals cannot be read: the arrivals panel says it could not read them", async () => {
    const { a } = await page("de", { listStationDepartures: (u) => (u.searchParams.get("direction") === "arrivals" ? problem(503, "unavailable") : ok(snap("listStationDepartures"))) });
    const board = one(a.html, "#pcard-station-board");
    expect(text(one(one(board, "#pcard-station-board-arr"), ".stpage__lead"))).toBe(W.live.arrivalsError);
    expect(all(one(board, "#pcard-station-board-dep"), ".pcard__dep").length).toBeGreaterThan(0);
  });

  it("lists the places around within 300 m by kind, three at most a kind, a farther or other place left out", () => {
    const place = (kind: string, name: string, distanceM: number) => ({ name, kind, street: "Beispielweg", houseNo: "1", location: { lat: 50.94, lon: 6.95 }, distanceM, sourceFamily: "osm" });
    const needs = [
      { need: "health", places: [place("amenity=doctors", "Praxis Beispiel", 40), place("amenity=pharmacy", "Beispiel-Apotheke", 120), place("healthcare=pharmacy", "Muster-Apotheke", 290), place("amenity=pharmacy", "Ferne Apotheke", 310)] },
      { need: "food", places: [1, 2, 3, 4].map((i) => place(i === 4 ? "shop=bakery" : "amenity=cafe", `Café ${String(i)}`, 50 * i)) },
      { need: "money", places: [place("amenity=atm", "Beispielbank", 80)] },
    ];
    const html = render("de", { nearby: block({ needs, junctions: [] }, ["osm"]) });
    const card = one(html, "#station-around");
    expect(text(one(card, ".pcard__title"))).toBe(W.around.title);
    expect(text(one(card, ".stpage__lead"))).toBe(fill(W.around.lead, { m: 300 }));
    expect(all(card, ".stpage__h3").map((x) => text(x))).toEqual([W.around.kinds.pharmacy, W.around.kinds.food, W.around.kinds.atm]);
    expect(all(card, "li").map((x) => text(x).split(" ")[0])).toEqual(["Beispiel-Apotheke", "Muster-Apotheke", "Café", "Café", "Café", "Beispielbank"]);
    expect(text(one(card, ".pcard__sub"))).toMatch(/^\S+ m · Beispielweg 1 · /u);
    expect(text(one(card, ".pcard__foot"))).toMatch(/OpenStreetMap/u);
    expect(text(one(one(render("de", { nearby: block({ needs: [], junctions: [] }, ["osm"]) }), "#station-around"), ".stpage__lead"))).toBe(fill(W.around.none, { m: 300 }));
    expect(text(one(one(render("de", { nearby: null }), "#station-around"), ".stpage__lead"))).toBe(W.around.error);
  });

  it("names the town, the junctions near (a numbered motorway's, nearest first) and the stations near, each a link; none, no card; not come, said under its head", () => {
    const location = block({ gemeinde: { name: "Köln", slug: "koeln", sourceFamily: "bkg_vg250" } }, ["bkg_vg250"]);
    const j = (road: string | null, name: string, distanceM: number, number: string | null = null) => ({ id: name, name, road, number, location: { lat: 50.9, lon: 6.9 }, distanceM, sourceFamily: "osm" });
    const nearbyB = block({ needs: [], junctions: [j("A57", "Beispiel-Nord", 3227), j("A559/A4", "Kreuz Beispiel", 4628), j("A4", "Beispiel-Süd", 2100, "12"), j(null, "Ohne Straße", 900)] }, ["osm"]);
    const st = (slug: string | null, name: string, distanceM: number) => ({ id: `x:${name}`, name, slug, location: { lat: 50.9, lon: 6.9 }, distanceM, sourceFamily: "delfi_static" });
    const stations = block([st("koeln-hbf", "Köln Hbf", 0), st("beispiel-west", "Beispiel West", 2400), st(null, "Ohne Seite", 900), st("beispiel-ost", "Beispiel Ost", 1800)], ["delfi_static"]);
    const card = one(render("de", { location, nearby: nearbyB, stations }), "#station-connections");
    expect(text(one(card, ".stpage__block"))).toBe(`${W.connections.place}: Köln`);
    expect(all(card, "a").filter((x) => x.attrs["translate"] === "no").map((x) => text(x))).toEqual(["Köln", "A4 · Beispiel-Süd (12)", "A57 · Beispiel-Nord", "Beispiel Ost", "Beispiel West"]);
    expect(all(card, ".stpage__h3").map((x) => text(x))).toEqual([W.connections.motorways, W.connections.stations]);
    const none = { location: null, nearby: block({ needs: [], junctions: [] }, ["osm"]), stations: block([], ["delfi_static"]) };
    expect(render("de", none)).not.toContain('id="station-connections"');
    const unread = one(render("de", { location: null, nearby: null, stations: null }), "#station-connections");
    expect(all(unread, ".stpage__h3").map((x) => text(x))).toEqual([W.connections.motorways, W.connections.stations]);
    expect(all(unread, ".motorway__error").length).toBe(2);
  });
});

describe("the station page's words", () => {
  const holes = (x: string): string[] => [...x.matchAll(/\{(\w+)\}/gu)].map((m) => m[1] ?? "").sort();
  const flat = (v: unknown, p = ""): [string, string][] =>
    typeof v === "string" ? [[p, v]] : typeof v === "object" && v !== null ? Object.entries(v).flatMap(([k, x]) => flat(x, `${p}.${k}`)) : [];
  it.each([...LANGS])("%s holds every German key of the station section, with its placeholders, none empty", (lang: Lang) => {
    const de = new Map(flat(BLOCKS_COPY.de.station));
    const own = new Map(flat(BLOCKS_COPY[lang].station));
    expect([...own.keys()].sort(), lang).toEqual([...de.keys()].sort());
    for (const [k, v] of de) {
      expect(holes(own.get(k) ?? ""), `${lang} station${k}`).toEqual(holes(v));
      expect(own.get(k), `${lang} station${k}`).toMatch(/\S/u);
    }
  });

  it("matches the golden of the German and English station page from the recorded and proposed answers", async () => {
    const lines: string[] = [];
    for (const lang of ["de", "en"] as const) {
      // the arrivals tab with its origins under From, as the API answers direction=arrivals
      const { a } = await page(lang, { listStationDepartures: arrivalsOf });
      lines.push(`${lang}\t${a.html.replace(/\n/gu, "\\n")}`);
    }
    await expect(`${lines.join("\n")}\n`).toMatchFileSnapshot("./__golden__/station-page-13.tsv");
  });
});

describe("the station page's readers of malformed answers (SYNTHETIC rows)", () => {
  it("a page answer without its sections, or without the register's name, is no page", () => {
    expect(renderStationPage("de", reads({ page: blockOf({ ...snap("getStationPage"), data: { sections: null } }) }), NOW)).toBeNull();
    expect(renderStationPage("de", reads({ page: blockOf(pageOf((s) => s.splice(0, s.length, { id: "header", header: { name: " " } }))) }), NOW)).toBeNull();
  });

  it("the disruptions section without its list is the section's failure line", () => {
    const h = render("en", { page: blockOf(pageOf((s) => (s.find((x) => x.id === "service_alerts")!["alerts"] = null))) });
    expect(h).toContain(BLOCKS_COPY.en.station.live.alertsError);
  });

  it("around the station: an answer without its needs is none", () => {
    expect(aroundItemsOf(null, new Date(0))).toBeNull();
    expect(aroundItemsOf({ needs: {} }, new Date(0))).toBeNull();
    expect(aroundItemsOf({ needs: [] }, new Date(0))).toEqual([]);
  });
});

describe("the station page's quieter states (SYNTHETIC rows)", () => {
  const W = BLOCKS_COPY.de.station;
  it("an empty arrivals answer says no train arrives; a board with every match shown counts no more; a platform without a height leaves its cell empty", () => {
    const s = snap("listStationDepartures");
    const d = s.data as { departures: Record<string, unknown>[] } & Record<string, unknown>;
    const arrivals = blockOf({ ...s, data: { ...d, departures: [] } });
    const board = blockOf({ ...s, data: { ...d, window: { ...(d["window"] as object), matched: d.departures.length } } });
    const platforms = { releasedOn: "2026-11-30", stations: [{ name: "Köln Hbf", station: null, stepFreeCounts: { yes: 0, partial: 0, no: 0, unknown: 1 }, total: 1, list: [{ name: "Gleis 9", tracks: ["9"], stated: true, facts: {}, heightCm: null }] }] };
    const html = render("de", { arrivals, board, page: blockOf(pageOf((x) => Object.assign(x.find((y) => y.id === "platforms")!, { asOf: "2026-11-30T01:46:39Z", sources: ["db_openstation"], platforms }))) });
    const arr = one(html, "#pcard-station-board-arr");
    expect(text(one(arr, ".stpage__lead")).startsWith(W.live.arrivalsNone.split("{m}")[0] ?? "?")).toBe(true);
    expect(all(one(html, "#pcard-station-board-dep"), ".pcard__note").map(text).filter((x) => x.startsWith(W.live.boardMore.split("{n}")[0] ?? "?"))).toEqual([]);
    expect(all(one(html, "#pcard-station-platforms"), "tr").slice(1).map((r) => all(r, "td").map(text)[0])).toEqual([""]);
  });
  it("a board's fold summary never counts more rows than the fold holds, and the board asks the hour whole", () => {
    const s = snap("listStationDepartures");
    const d = s.data as { departures: Record<string, unknown>[] } & Record<string, unknown>;
    const word = W.live.boardMore.split("{n}")[0] ?? "?";
    const countIn = (t: string): number => Number(/(\d+)/u.exec(t.slice(word.length))?.[1] ?? "NaN");
    const check = (data: unknown, label: string): { readonly folded: number; readonly summary: number } => {
      const dep = one(render("de", { board: blockOf({ ...s, data }) }), "#pcard-station-board-dep");
      const folded = all(one(dep, "tbody.pcard__rest"), "tr.pcard__dep").length;
      const summary = countIn(text(one(dep, ".pcard__moresum")));
      expect(summary, label).toBeLessThanOrEqual(folded);
      return { folded, summary };
    };
    // the setting's default and most are the contract's most for the board (`listStationDepartures` limit)
    const spec = JSON.parse(readFileSync(new URL("./fixtures/api-openapi.json", import.meta.url), "utf8")) as { components: { parameters: Record<string, { name: string; schema: { maximum: number } }> }; paths: Record<string, { get: { parameters: ({ $ref?: string } & Partial<{ name: string; schema: { maximum: number } }>)[] } }> };
    const limit = spec.paths["/v1/stations/{stationId}/departures"]!.get.parameters.map((x) => (x.$ref === undefined ? x : spec.components.parameters[x.$ref.split("/").pop()!]!)).find((x) => x.name === "limit");
    expect([SETTING_SPECS.stationBoardRows.def, SETTING_SPECS.stationBoardRows.max, STATION_LIMITS.board]).toEqual([limit?.schema?.maximum, limit?.schema?.maximum, limit?.schema?.maximum]);
    // the stand-in world's Köln Hbf hour (21 departures) read at the board's setting: the fold holds the eleven past ten
    const world = stationDepartures("koeln-hbf", new URLSearchParams(`limit=${String(STATION_LIMITS.board)}&choices=true`), { windowed: true }) as { departures: unknown[]; window: { matched: number } };
    expect(world.departures.length, "the hour whole").toBe(world.window.matched);
    expect(check(world, "world")).toEqual({ folded: 11, summary: 11 });
    // an answer shorter than its window (a window longer than the API's most): the summary counts the fold alone
    const rows = Array.from({ length: 15 }, (_, i) => ({ ...d.departures[i % d.departures.length]!, tripId: `t${String(i)}` }));
    expect(check({ ...d, departures: rows, window: { ...(d["window"] as object), matched: 21 } }, "15 of 21")).toEqual({ folded: 5, summary: 5 });
  });
  it("a board whose answer holds the whole window folds every row its summary counts", () => {
    const s = snap("listStationDepartures");
    const d = s.data as { departures: Record<string, unknown>[] } & Record<string, unknown>;
    for (const n of [11, 21, 38]) {
      const rows = Array.from({ length: n }, (_, i) => ({ ...d.departures[i % d.departures.length]!, tripId: `t${String(i)}` }));
      const board = blockOf({ ...s, data: { ...d, departures: rows, window: { ...(d["window"] as object), matched: n } } });
      const dep = one(render("de", { board }), "#pcard-station-board-dep");
      const folded = all(one(dep, "tbody.pcard__rest"), "tr.pcard__dep").length;
      expect(folded, String(n)).toBe(n - BOARD_SHOWN);
      expect(text(one(dep, ".pcard__moresum")), String(n)).toBe(fill(W.live.boardMore, { n: folded }));
    }
  });
});

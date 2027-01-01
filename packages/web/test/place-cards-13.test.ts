/**
 * The shared place cards from viafrei-api (viafrei-web#13): written from the RECORDED production answers at Köln
 * (`api-snapshots/`), the released document's example of `listNearby`'s needs, and the proposed
 * `listNeighbouringPlaces`'s and `StopBoard.slug`'s SYNTHETIC examples; every outcome of every card (ok, empty, stale, unavailable, error,
 * withheld), the place page's and the exit page's switches, no fuel datum anywhere, the 22 languages' words, one golden.
 */
import { nearTownsHtml } from "../src/features/place/neighbours.js";
import { SECTION_ROWS } from "@viafrei/design";
import { PAGE_ROWS } from "../src/lib/card-rows.js";
import { afterEach, describe, expect, it, vi } from "vitest";
import { expectFrames } from "./object-cards-check.js";
import { all, first, text } from "@viafrei/design/testing";
import { createApiCache } from "../src/api/cache.js";
import type { BlockRead } from "../src/blocks/common.js";
import { BLOCKS_COPY, fill } from "../src/blocks/copy.js";
import { placeCardsArea, placeCardsNow, renderPlaceCards } from "../src/features/place/set.js";
import { NEEDS, PLACE_LIMITS, PLACE_RINGS_M, PLACE_SHOWN } from "../src/features/place/rules.js";
import { readPlaceCards, type PlaceCardReads, STOP_BOARD_INCLUDE } from "../src/features/place/reads.js";
import { distanceText } from "../src/blocks/place-fuel.js";
import { parkingChargingCard } from "../src/features/station/parking-charging.js";
import { t } from "../src/i18n/index.js";
import { cardSourcesRewriter } from "../src/lib/card-sources.js";
import { placeFuelScript } from "../src/lib/place-fuel.js";
import { resolveMotorwayPage } from "../src/lib/motorway-page.js";
import { resolvePlacePageFromApi } from "./place-page-api.js";
import { LIVE_LANGS as LANGS, type Lang } from "../src/site/pages.js";
import { API_BASE, RELEASED, createApiMock, exampleOf, problem, snapshotOf, type ApiMock, type MockReply } from "./api-mock.js";
import { placeCards } from "../src/features/place/register.js";

const PLACE_CARD_ORDER = placeCards().map((card) => card.id);

/** An around block's shape: the place cards' section. */
const AREA_SHAPE = /^<section class="place" id="place-cards"/;

type Env = { data: unknown; meta: Record<string, unknown> & { generatedAt: string } };
const snap = (id: string): Env => {
  const s = snapshotOf<Env>(id);
  if (s === undefined) throw new Error(`no recorded ${id}`);
  return structuredClone(s);
};
const ok = (body: unknown): MockReply => ({ status: 200, body });
const AT = "50.94132,6.95795";
const NOW = new Date(snap("listRoadConditions").meta.generatedAt);
/**
 * The recorded `listNearby` cut to the categories the cards ask (junctions and the needs; the stops are
 * `listStopBoards`'), with the released document's example of the needs. The recording asked the default categories
 * (fuel, charging, parking, stations among them); the API credits and notes only the families that contribute to an
 * answer, so the answer to the cards' categories names none of the dropped parts'.
 */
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

/** The recorded `listParkingOptions`, its rows of the asked `kind` only (the API's filter; the recording asked none). */
const parkingOf = (url: URL): MockReply => {
  const s = snap("listParkingOptions");
  const kind = url.searchParams.get("kind");
  return ok(kind === null ? s : { ...s, data: (s.data as { kind: string }[]).filter((x) => x.kind === kind) });
};

let mocks: ApiMock[] = [];
afterEach(() => {
  for (const m of mocks) m.assertClean();
  mocks = [];
});
const cacheOf = (o: Parameters<typeof createApiMock>[0] = {}) => {
  const m = createApiMock({ fields: SLUG, ...o, respond: { listNearby: () => ok(nearby()), listParkingOptions: parkingOf, ...o.respond } });
  mocks.push(m);
  return { m, cache: createApiCache({ baseUrl: API_BASE, fetchImpl: m.fetch, env: {} }) };
};
/** The proposed stop field the public transport card links with (`StopBoard.slug`, its SYNTHETIC example). */
const SLUG = ["StopBoard.slug"];
const cards = async (lang: Lang, o: Parameters<typeof createApiMock>[0] = {}, placeId: string | null = "koeln") => {
  const { m, cache } = cacheOf(o);
  const reads = await readPlaceCards(cache, lang, AT, placeId === null ? {} : { placeId });
  return { m, reads, html: renderPlaceCards(lang, reads, { label: "Köln", slug: "koeln", now: NOW, stations: HELD_STATIONS }) };
};
/** A held station catalogue that decides none of the stops' pages: each stop's page is linked, no notice. */
const HELD_STATIONS: BlockRead = { data: { items: [] }, meta: { ...(snap("listStopBoards") as unknown as { meta: BlockRead["meta"] }).meta, attribution: [], notesByFamily: {} }, heldMs: 0, stale: false };
/** A recorded parking answer listing no OpenStreetMap car park: a test of its own rows (the recording lists five around the Dom). */
const noOsm = (e: Env): Env => ({ ...e, meta: { ...e.meta, around: { ...(e.meta["around"] as Record<string, unknown>), osmCarParks: [] } } });
const blockOf = (body: unknown, stale = false): BlockRead => {
  const e = body as { data: unknown; meta: BlockRead["meta"] };
  return { data: e.data, meta: { ...e.meta, notesByFamily: {} }, heldMs: 0, stale };
};
/** The sentences a card says when its read failed (the main app's: the lead alone, no rows, no credit). */
const ERRORS = (lang: Lang): ReadonlySet<string> => new Set([BLOCKS_COPY[lang].place.error, BLOCKS_COPY[lang].place.stations.error, BLOCKS_COPY[lang].place.neighbours.unread]);
const failed = (lang: Lang, e: ReturnType<typeof card>): boolean => all(e, ".pcard__list").length === 0 && all(e, ".pcard__lead").some((p) => ERRORS(lang).has(text(p)));
const card = (html: string, id: string) => {
  const e = first(html, `#pcard-${id}`);
  if (e === null) throw new Error(`no card ${id}`);
  return e;
};
const one = (html: string | ReturnType<typeof card>, sel: string) => {
  const e = first(html, sel);
  if (e === null) throw new Error(`no ${sel}`);
  return e;
};
/** Every Tankerkönig marker a page could carry: the name, the domain, the credit, and the price card's own classes. */
const FUEL = /tankerk(?:ö|oe)nig|MTS-K|creativecommons\.tankerkoenig|fuel-price|fuelst|place-fuel--|\be10\b|diesel|super e5/iu;

describe("the place cards from the API", () => {
  it("write the digest's root, the Ampel, then every card in the main app's order", async () => {
    const { m, html } = await cards("de", {});
    expect(html).toMatch(AREA_SHAPE);
    expect(text(one(html, "#place-title"))).toBe("Für Köln");
    expect(one(html, "a.place__page").attrs["href"]).toBe("/de/place/koeln");
    const ids = all(html, "article.pcard").map((e) => e.attrs["id"]);
    // no DWD warning in force at the recording, but the DWD road forecast: today's warnings card with its all-clear, no quiet block
    expect(ids).toEqual(PLACE_CARD_ORDER.map((id) => `pcard-${id}`));
    expect(text(one(html, "#pcard-warnings .pcard__lead"))).toBe(BLOCKS_COPY.de.place.warnings.clear);
    expect(all(html, ".place__clearlist")).toHaveLength(0);
    // every card read at the place's point, each in its own ring
    const q = (op: string) => m.calls.filter((c) => c.operationId === op).map((c) => Object.fromEntries(c.url.searchParams));
    expect(q("listRoadConditions")).toEqual([{ at: AT, radius_m: String(PLACE_RINGS_M.roads), limit: String(PLACE_LIMITS.roads), horizon_days: "1", lang: "de" }]);
    expect(q("listParkingOptions").map((x) => x["kind"] ?? "")).toEqual(["", "truck", "rest_area"]);
    expect(q("listNearby")[0]?.["categories"], "the junctions, the nearest motorways with their lamps, the needs").toBe(["junction", "motorways", ...NEEDS].join(","));
    // #1147: with each stop's lifts and escalators, for its "Ausstattung" disclosure
    expect(q("listStopBoards")).toEqual([{ at: AT, radius_m: String(PLACE_RINGS_M.stops), include: STOP_BOARD_INCLUDE, lang: "de" }]);
    expect(m.calls.map((c) => c.url.pathname)).toContain("/v1/places/koeln/neighbours");
  });

  it("derive the Ampel from the roads' and the weather's lamps, each reason linked to its card", async () => {
    const { html } = await cards("de");
    const a = one(html, "#place-ampel");
    expect(a.attrs["class"]).toContain("ampel--red");
    expect(text(one(html, "#pampel-h"))).toBe("Ampel für Köln");
    const reasons = all(html, "#pampel-why li");
    expect(reasons.map((r) => r.attrs["class"])).toEqual(["ampel__reason ampel__reason--red ampel__reason--in-roads", "ampel__reason ampel__reason--yellow ampel__reason--in-roads"]);
    expect(text(reasons[0] ?? a)).toBe("Vollsperrung · 2 ×");
    expect(one(html, "#pampel-why a").attrs["href"]).toBe("#pcard-roads");
  });

  it("are green only when both answers say so, and a failed read is a yellow reason of its own", () => {
    const green = { ...snap("listRoadConditions"), data: { ...(snap("listRoadConditions").data as object), lamp: "green", lampReasons: [] } };
    const reads: PlaceCardReads = { roads: blockOf(green), weather: blockOf(snap("getWeatherRisk")), parking: null, lorry: null, charging: null, nearby: null, stops: null, speed: null };
    expect(one(renderPlaceCards("de", reads, { label: "Köln", slug: "koeln", now: NOW }), "#place-ampel").attrs["class"]).toContain("ampel--green");
    const noWeather = renderPlaceCards("de", { ...reads, weather: null }, { label: "Köln", slug: "koeln", now: NOW });
    expect(one(noWeather, "#place-ampel").attrs["class"]).toContain("ampel--yellow");
    const noRoads = renderPlaceCards("de", { ...reads, roads: null }, { label: "Köln", slug: "koeln", now: NOW });
    expect(all(noRoads, "#pampel-why li").map(text)).toEqual([BLOCKS_COPY.de.place.ampel.sightRoads]);
  });

  it("say each card's error when the API fails, credit nothing, and never show a neighbour not asked", async () => {
    const fail = () => problem(500, "internal");
    const respond = Object.fromEntries(["listRoadConditions", "getWeatherRisk", "listParkingOptions", "listChargingOptions", "listNearby", "listStopBoards", "listSpeedCameras"].map((k) => [k, fail]));
    const { html } = await cards("en", { respond }, null);
    for (const id of PLACE_CARD_ORDER.filter((x) => x !== "fuel" && x !== "neighbours")) {
      expect(failed("en", card(html, id)), id).toBe(true);
      expect(all(card(html, id), ".pcard__foot").length, id).toBe(0);
    }
    expect(all(html, "#pcard-neighbours")).toEqual([]);
    expect(one(html, "#place-ampel").attrs["class"]).toContain("ampel--yellow");
  });

  it("the lead says where the place lies: its nearest neighbours, linked, each with its distance; no line without one", () => {
    const row = (name: string, distanceM: number | null, slug: string | null) => ({ name, slug, distanceM });
    const rows = [row("Stadtlohn", 8200, "stadtlohn"), row("Ohne Weg", null, "ohne-weg"), row("Ahaus & Alstätte", 11_400, "ahaus"), ...["d", "e", "f"].map((n, i) => row(n, 20_000 + i, null)), row("Südlohn", 7900, "suedlohn")];
    const html = nearTownsHtml("de", { data: rows } as unknown as BlockRead);
    expect(text(one(`<p>${html}</p>`, "p"))).toBe("Nachbarorte: unter anderem Südlohn (7,9 km), Stadtlohn (8,2 km), Ahaus & Alstätte (11 km), d (20 km) und e (20 km).");
    // a list that names them all is not said to be cut
    expect(text(one(`<p>${nearTownsHtml("de", { data: rows.slice(0, 3) } as unknown as BlockRead)}</p>`, "p"))).toBe("Nachbarorte: Stadtlohn (8,2 km) und Ahaus & Alstätte (11 km).");
    expect(all(html, "a").map((a) => a.attrs["href"])).toEqual(["/de/place/suedlohn", "/de/place/stadtlohn", "/de/place/ahaus"]);
    for (const none of [null, { data: [] }, { data: {} }, { data: [row("x", null, null)] }]) expect(nearTownsHtml("de", none as BlockRead | null)).toBe("");
  });

  it("say the neighbours could not be read when their read fails", async () => {
    const { html } = await cards("de", { respond: { listNeighbouringPlaces: () => problem(503, "unavailable") } });
    expect(text(one(card(html, "neighbours"), ".pcard__lead"))).toBe(BLOCKS_COPY.de.place.neighbours.unread);
  });

  it("say each card's none sentence for an empty answer, with its ring", () => {
    const empty = (id: string, data: unknown): BlockRead => blockOf({ ...(id === "listParkingOptions" ? noOsm(snap(id)) : snap(id)), data });
    const reads: PlaceCardReads = {
      roads: empty("listRoadConditions", { ...(snap("listRoadConditions").data as object), situations: [] }),
      weather: empty("getWeatherRisk", { lamp: "green", warnings: [] }),
      parking: empty("listParkingOptions", []),
      lorry: empty("listParkingOptions", []),
      charging: empty("listChargingOptions", []),
      nearby: blockOf({ ...nearby(), data: { stations: [], junctions: [], needs: NEEDS.map((need) => ({ need, radiusM: 5000, widened: true, places: [], total: 0 })) } }),
      stops: empty("listStopBoards", { ...(snap("listStopBoards").data as object), stops: [] }),
      speed: empty("listSpeedCameras", { official: [], osm: [], officialTotal: 0, osmTotal: 0 }),
      neighbours: blockOf({ ...exampleOf<Env>("listNeighbouringPlaces"), data: [] }),
    };
    const html = renderPlaceCards("de", reads, { label: "Köln", slug: "koeln", now: NOW });
    const c = BLOCKS_COPY.de.place;
    const lead = (id: string) => text(one(card(html, id), ".pcard__lead"));
    expect(lead("roads")).toBe(fill(c.roads.clear, { d: distanceText("de", PLACE_RINGS_M.roads) }));
    expect(all(html, "#pcard-warnings")).toEqual([]);
    expect(all(html, ".place__clearsrc .credit").length).toBeGreaterThan(0);
    expect(lead("stations")).toBe(fill(c.stations.none, { d: distanceText("de", PLACE_RINGS_M.stops) }));
    expect(lead("parking")).toBe(fill(c.none, { d: distanceText("de", PLACE_RINGS_M.parking), list: c.title.parking }));
    expect(lead("groceries")).toBe(fill(c.needs.none.groceries, { d: "5,0 km" }));
    expect(lead("neighbours")).toBe(fill(c.neighbours.none, { d: "60 km" }));
    // no speed site in the ring: no speed card, as prod 0.11.7's digest wrote none (never "no checks here")
    expect(all(html, "#pcard-speed")).toEqual([]);
    for (const id of PLACE_CARD_ORDER.filter((x) => x !== "fuel" && x !== "warnings" && x !== "speed")) expect(failed("de", card(html, id)), id).toBe(false);
  });

  it("mark a kept answer past its life as stale on its card, with the time it was read", () => {
    const r = snap("listChargingOptions");
    const reads: PlaceCardReads = { roads: null, weather: null, parking: null, lorry: null, charging: blockOf(r, true), nearby: null, stops: null, speed: null };
    const html = renderPlaceCards("de", reads, { label: "Köln", slug: "koeln", now: NOW });
    const stale = all(card(html, "charging"), ".fresh--stale");
    // the copy's own line, and, for the inside of its line of sources, the register the recorded answer itself calls old, by its name
    expect(stale.map((x) => text(x))).toEqual([expect.stringMatching(/^Stand .+, möglicherweise veraltet$/u)]);
    expect(all(card(html, "charging"), ".credit__old").map((x) => text(x))).toEqual([expect.stringMatching(/^Bundesnetzagentur\.de · Stand .+, möglicherweise veraltet$/u)]);
    expect(all(card(html, "parking"), ".fresh--stale")).toEqual([]);
  });

  it("withhold the occupancy the terms gate and say where to ask, the row standing without it", () => {
    const r = noOsm(snap("listParkingOptions"));
    const rows = (r.data as Record<string, unknown>[]).slice(0, 2).map((x) => ({ ...x, termsRequired: true, occupancy: null }));
    const reads: PlaceCardReads = { roads: null, weather: null, parking: blockOf({ ...r, data: rows }), lorry: null, charging: null, nearby: null, stops: null, speed: null };
    const html = card(renderPlaceCards("en", reads, { label: "Köln", slug: "koeln", now: NOW }), "parking");
    // the two say the same without a figure: one line, a place for each
    expect(all(html, ".pcard__list ol li").length).toBe(2);
    expect(all(html, ".pcard__state")).toEqual([]);
    expect(all(html, ".pcard__note").map(text)).toContain(BLOCKS_COPY.en.place.parking.noLive);
  });

  // viafrei-api#111: the parking and lorry rows (the place page, an exit's "In der Nähe" and the station page's parking half
  // write them with one parkingRow) show no figure of a site behind the terms, whatever the answer carries
  it.each([...LANGS])("%s: a site behind the terms writes no figure on the parking, lorry and station cards, even when the answer carries one", (lang: Lang) => {
    const r = noOsm(snap("listParkingOptions"));
    const rows = r.data as Record<string, unknown>[];
    const reading = { state: "open", free: 987, total: 1000, observedAt: r.meta.generatedAt };
    const sid = { ...rows[0], id: "sid:4711", kind: "truck", sourceFamily: "toll_collect_sid" };
    const write = (x: Record<string, unknown>): string => {
      const b = blockOf({ ...r, data: [x, ...rows.slice(1)] });
      const reads: PlaceCardReads = { roads: null, weather: null, parking: b, lorry: b, charging: null, nearby: null, stops: null, speed: null, at: { lat: 50.94, lon: 6.9575 } };
      return renderPlaceCards(lang, reads, { label: "Köln", slug: "koeln", now: NOW }) + parkingChargingCard(lang, b, null, NOW);
    };
    expect(write({ ...sid, occupancy: reading, termsRequired: true }), lang).toBe(write({ ...sid, occupancy: null, termsRequired: true }));
    // the same reading on a site no terms gate is written, so the comparison above is about a figure the cards would show
    expect(write({ ...sid, occupancy: reading, termsRequired: false }), lang).not.toBe(write({ ...sid, occupancy: null, termsRequired: false }));
  });

  it("row #32: the lorry card's withheld SID figures stand behind the click's gate (#707), with the point and the sites, no figure", () => {
    const r = snap("listParkingOptions");
    const rows = (r.data as Record<string, unknown>[]).slice(0, 2).map((x, i) => ({ ...x, id: `sid:${String(4711 + i)}`, kind: "truck", termsRequired: true, occupancy: null }));
    const reads: PlaceCardReads = { roads: null, weather: null, parking: null, lorry: blockOf({ ...r, data: rows }), charging: null, nearby: null, stops: null, speed: null, at: { lat: 50.94, lon: 6.9575 } };
    const page = renderPlaceCards("de", reads, { label: "Köln", slug: "koeln", now: NOW });
    const html = card(page, "lorry");
    expect(page).toContain('<div class="sid-gate" data-sid-at="50.940000,6.957500" data-sid-ids="sid:4711,sid:4712" data-sid-lang="de" data-sid-accept="sid-terms-1">');
    expect(all(html, ".pcard__state")).toEqual([]);
    expect(all(html, ".pcard__note").map(text)).not.toContain(BLOCKS_COPY.de.place.parking.noLive);
  });

  it("charging: a row says when its data was published; a row without that has no line", () => {
    const r = snap("listChargingOptions");
    const rows = (r.data as Record<string, unknown>[]).slice(0, 2).map((x, i) => ({ ...x, sourceFamily: "afir_beispiel", sourceVersion: i === 0 ? "2026-11-30T13:00:43Z" : null }));
    const reads: PlaceCardReads = { roads: null, weather: null, parking: null, lorry: null, charging: blockOf({ ...r, data: rows }), nearby: null, stops: null, speed: null };
    const html = card(renderPlaceCards("en", reads, { label: "Köln", slug: "koeln", now: NOW }), "charging");
    expect(all(html, ".evst__data").map((x) => text(x))).toEqual(["Site data published on 30 November 2026 at 14:00"]);
  });

  it("charging: a site key's rows link by their slug; a row whose slug is null stands without a link", () => {
    const r = snap("listChargingOptions");
    const rows = (r.data as Record<string, unknown>[]).slice(0, 2).map((x, i) => ({ ...x, slug: i === 0 ? "beispiel-koeln-beispielweg-1-abcdefghij" : null }));
    const reads: PlaceCardReads = { roads: null, weather: null, parking: null, lorry: null, charging: blockOf({ ...r, data: rows }), nearby: null, stops: null, speed: null };
    const html = card(renderPlaceCards("en", reads, { label: "Köln", slug: "koeln", now: NOW }), "charging");
    const lis = all(html, ".pcard__list li");
    expect(lis).toHaveLength(2);
    const charging = (li: (typeof lis)[number]) => all(li, "a").map((a) => a.attrs["href"] ?? "").filter((h) => h.includes("/charging/"));
    expect(lis.map(charging)).toEqual([["/en/charging/beispiel-koeln-beispielweg-1-abcdefghij"], []]);
  });

  it("say each occupancy as itself: full, closed, the free count with its share, the free count of an unknown total, no count", () => {
    const r = noOsm(snap("listParkingOptions"));
    const base = (r.data as Record<string, unknown>[])[0] ?? {};
    const P = BLOCKS_COPY.en.place.parking;
    const row = (name: string, occupancy: Record<string, unknown> | null) => ({ ...base, name, termsRequired: false, occupancy });
    const rows = [
      row("Beispielhaus A", { state: "full", free: 0, total: 100 }),
      row("Beispielhaus B", { state: "closed", free: null, total: 80 }),
      row("Beispielhaus C", { state: "open", free: 25, total: 100 }),
      row("Beispielhaus D", { state: "open", free: 7, total: 0 }),
      row("Beispielhaus E", { state: "open", free: null, total: 40 }),
    ];
    // the card shows three rows (the main app's CARD_ROWS): the five states in two cards
    const states = (part: typeof rows) => {
      const reads: PlaceCardReads = { roads: null, weather: null, parking: blockOf({ ...r, data: part }), lorry: null, charging: null, nearby: null, stops: null, speed: null };
      const html = card(renderPlaceCards("en", reads, { label: "Köln", slug: "koeln", now: NOW }), "parking");
      return all(html, ".pcard__list li").map((li) => { const st = first(li, ".pcard__state"); return st === null ? null : text(st); });
    };
    expect([...states(rows.slice(0, 3)), ...states(rows.slice(3))]).toEqual([P.full, P.closed, `${fill(P.free, { n: 25 })}, ${fill(P.pct, { p: 75 })}`, fill(P.free, { n: 7 }), null]);
  });

  it("list lorry parks and rest areas together, nearest first, inside the nearest one's ring, and say the card is unread when either read fails", async () => {
    const s = snap("listParkingOptions");
    // each row lies due north of the page's point by its distance (the card measures from a row's location: `readLorry`)
    const [aLat, aLon] = AT.split(",").map(Number);
    const row = (kind: string, name: string, distanceM: number) => ({ ...(s.data as Record<string, unknown>[])[0], kind, name, distanceM, location: { lat: aLat! + distanceM / 111_250, lon: aLon! }, occupancy: null });
    const byKind = (url: URL): MockReply => ok({ ...s, data: url.searchParams.get("kind") === "truck" ? [row("truck", "Autohof Nord", 9000)] : url.searchParams.get("kind") === "rest_area" ? [row("rest_area", "Rastplatz Süd", 4000)] : [] });
    const { html } = await cards("de", { respond: { listParkingOptions: byKind } });
    // the nearest (4 km) falls in the 5 km ring, so the lorry park 9 km away is not listed (the main app's `withinRing`)
    expect(all(card(html, "lorry"), ".pcard__list li").map((li) => text(li).split(" · ")[1])).toEqual(["Rastplatz Süd"]);
    const far = (url: URL): MockReply => ok({ ...s, data: url.searchParams.get("kind") === "truck" ? [row("truck", "Autohof Nord", 9000)] : url.searchParams.get("kind") === "rest_area" ? [row("rest_area", "Rastplatz Süd", 14000)] : [] });
    const both = await cards("de", { respond: { listParkingOptions: far } });
    expect(all(card(both.html, "lorry"), ".pcard__list li").map((li) => text(li).split(" · ")[1])).toEqual(["Autohof Nord", "Rastplatz Süd"]);
    const half = (url: URL): MockReply => (url.searchParams.get("kind") === "rest_area" ? problem(500, "internal") : byKind(url));
    const broken = await cards("de", { respond: { listParkingOptions: half } });
    expect(failed("de", card(broken.html, "lorry"))).toBe(true);
  });

  it("cut each card to the rows it asked for, nearest first, and link each motorway to its page", async () => {
    const { html } = await cards("de");
    // the operators' sites: the main app's three; OpenStreetMap's car parks follow in a list of their own
    const main = first(card(html, "parking"), ".pcard__list");
    expect(main === null ? 0 : all(main, "li").length).toBe(PLACE_SHOWN);
    const shields = all(card(html, "motorways"), "a.shield");
    expect(shields.length).toBeGreaterThan(0);
    expect(shields.every((a) => /^\/de\/autobahn\/a\d+$/u.test(a.attrs["href"] ?? ""))).toBe(true);
    expect(all(card(html, "stations"), ".pcard__stop").map(text)[0]).toBe("Köln Hbf");
  });

  it("frame the fuel card only: its prices are the person-gated fragment, and no Tankerkönig datum is written", async () => {
    for (const lang of ["de", "en"] as const) {
      const { m, html } = await cards(lang, {});
      expect(all(card(html, "fuel"), ".pcard__fuelslot .pcard__fuelout").length).toBe(1);
      expect(m.calls.some((c) => /fuel/u.test(c.url.pathname))).toBe(false);
      expect(html).not.toMatch(FUEL);
    }
  });

  it("print the German publishers' headlines on the German page; on another one behind the fold, said to be German", () => {
    const w = snap("getWeatherRisk");
    const warn = { headline: "Amtliche WARNUNG vor GLÄTTE", level: 2, validity: { from: NOW.toISOString(), until: new Date(NOW.getTime() + 3_600_000).toISOString() } };
    const reads = (): PlaceCardReads => ({ roads: null, weather: blockOf({ ...w, data: { lamp: "amber", warnings: [warn] } }), parking: null, lorry: null, charging: null, nearby: null, stops: null, speed: null });
    expect(text(card(renderPlaceCards("de", reads(), { label: "Köln", slug: "koeln", now: NOW }), "warnings"))).toContain("GLÄTTE");
    const en = card(renderPlaceCards("en", reads(), { label: "Köln", slug: "koeln", now: NOW }), "warnings");
    expect(text(first(en, ".pcard__list details summary")!)).toContain(`(${BLOCKS_COPY.en.entries.inGerman})`);
    expect(text(en).split("GLÄTTE")).toHaveLength(2);
    expect(text(first(en, ".pcard__list details")!)).toContain("GLÄTTE");
  });

  it("a note no source of the weather answer carries stands on the warnings card alone, never on the Ampel above the map", () => {
    const w = snap("getWeatherRisk");
    const family = "dwd_warnings";
    const own = { family, text: "Datenbasis: Deutscher Wetterdienst", licence: "CC BY 4.0", licenceUrl: null, sourceUrl: null, shareAlike: false };
    const loose = "A note of the whole answer";
    const warn = { headline: "Amtliche WARNUNG vor GLÄTTE", level: 2, validity: { from: NOW.toISOString(), until: new Date(NOW.getTime() + 3_600_000).toISOString() } };
    const meta = { ...w.meta, attribution: [own], notes: { condition: [loose, "The source's own note"], purpose: [] }, notesByFamily: { [family]: { condition: ["The source's own note"], purpose: [] } } };
    const weather: BlockRead = { ...blockOf({ data: { lamp: "amber", warnings: [warn] }, meta }), meta: meta as unknown as BlockRead["meta"] };
    const html = renderPlaceCards("en", { roads: null, weather, parking: null, lorry: null, charging: null, nearby: null, stops: null, speed: null }, { label: "Köln", slug: "koeln", now: NOW });
    const lamp = text(one(html, "#place-ampel"));
    expect(lamp).toContain(own.text);
    expect(lamp).toContain("The source's own note");
    expect(lamp).not.toContain(loose);
    expect(text(card(html, "warnings"))).toContain(loose);
  });

  it("list the motorways nearest first, each once at its nearest junction; a row that is no motorway's is left out (SYNTHETIC rows)", () => {
    const j = (road: string, name: string, distanceM: number) => ({ ...(nearby().data as { junctions: Record<string, unknown>[] }).junctions[0], road, name, distanceM });
    const junctions = [j("A3", "Beispiel-Ost", 5_200), j("A57", "Beispiel-Nord", 3_100), j("A57", "Beispiel-Mitte", 2_400), j("B55", "Keine", 100), j("A559/A4", "Kreuz", 900)];
    const reads: PlaceCardReads = { roads: null, weather: null, parking: null, lorry: null, charging: null, nearby: blockOf({ ...nearby(), data: { ...(nearby().data as object), junctions } }), stops: null, speed: null };
    const rows = all(card(renderPlaceCards("de", reads, { label: "Köln", slug: "koeln", now: NOW }), "motorways"), "li").map((e) => text(e));
    // each junction with its map link (owner 2026-12-18: every row with a point)
    expect(rows).toEqual([`A57 · Beispiel-Mitte · ${distanceText("de", 2_400)} · Karte`, `A3 · Beispiel-Ost · ${distanceText("de", 5_200)} · Karte`]);
  });

  it("list the nearest stops with their departures as the station board writes them, each stop at a station linked", async () => {
    const { html } = await cards("de");
    const c = card(html, "stations");
    const rec = snap("listStopBoards").data as { stops: { name: string; departures: unknown[] }[] };
    expect(text(one(c, ".pcard__lead"))).toBe(fill(BLOCKS_COPY.de.place.stations.lead, { d: "5,0 km", m: 60 }));
    expect(all(c, ".pcard__stop").map(text)).toEqual(rec.stops.map((x) => x.name));
    expect(all(c, ".pcard__stop a").map((a) => a.attrs["href"])).toEqual(["/de/station/koeln-hbf", "/de/station/koeln-hbf", "/de/station/koeln-rathaus", "/de/station/koeln-hansaring", "/de/station/koeln-messe-deutz", "/de/station/koeln-west"]);
    expect(all(c, "table.pcard__board").length).toBe(rec.stops.length);
    expect(all(c, "tr.pcard__dep").length).toBe(rec.stops.reduce((n, x) => n + x.departures.length, 0));
    expect(all(first(c, "table.pcard__board") ?? c, "th").map(text)).toEqual(["Zeit", "Linie", "Nach", "Gleis", "Hinweis"]);
    // Köln Hbf's first rows (their live state synthetic): RB24 on time from Gl. 5, RE9 six minutes late (strong), "Hauptbahnhof" written "Hbf" as a board writes it
    const rows = all(first(c, "table.pcard__board") ?? c, "tr.pcard__dep");
    expect(rows.map((r) => r.attrs["data-mode"])).toEqual(["regional", "regional", "sbahn", "regional"]);
    expect(rows.map((r) => text(one(r, ".pcard__lc")))).toEqual(["RB24", "RE9", "S11", "RE1"]);
    expect(rows.map((r) => text(one(r, ".pcard__dest")))).toEqual(["Kall Bf", "Aachen, Hbf", "Bergisch Gladbach (S)", "Hamm (Westf) Hbf"]);
    expect(text(one(rows[0] ?? c, ".pcard__pf"))).toBe("Gl. 5");
    expect(one(rows[0] ?? c, ".pcard__state").attrs["class"]).toBe("pcard__state pcard__state--ontime");
    expect(one(rows[1] ?? c, ".pcard__state").attrs["class"]).toBe("pcard__state pcard__state--late pcard__state--strong");
    expect(all(rows[1] ?? c, ".pcard__clock del").length).toBe(1);
    // a tram stop's platform is a Steig; the stop's modes are the badges of its departures' modes
    const dom = all(c, ".pcard__list li")[1] ?? c;
    expect(text(one(dom, ".pcard__pf"))).toMatch(/^Steig /u);
    expect(all(dom, ".pcard__mode").map((e) => e.attrs["class"])).toEqual(["pcard__mode pcard__mode--tram"]);
    expect(all(c, ".tmchips input").map((e) => e.attrs["value"])).toEqual(["", "regional", "sbahn", "tram", "bus"]);
  });

  it("stand the first three stops open and the rest behind \"alle N anzeigen\", as 0.11.7's card pager wrote them (#1176)", async () => {
    const { html } = await cards("de");
    const c = card(html, "stations");
    const rec = snap("listStopBoards").data as { stops: { name: string }[] };
    expect(rec.stops.length).toBeGreaterThan(3);
    const open = first(c, "ul.pcard__list") ?? c;
    expect(all(open, ".pcard__stop").map(text)).toEqual(rec.stops.slice(0, 3).map((x) => x.name));
    const rest = one(c, "details.pcard__more.pcard__rest");
    expect(text(one(rest, "summary.pcard__moresum"))).toBe(`alle ${String(rec.stops.length)} anzeigen`);
    expect(all(one(rest, ".pcard__morebody"), ".pcard__stop").map(text)).toEqual(rec.stops.slice(3).map((x) => x.name));
    // a list that fits the open rows stands whole, with no fold
    const three = snap("listStopBoards");
    const d = three.data as { stops: unknown[] };
    const reads: PlaceCardReads = { roads: null, weather: null, parking: null, lorry: null, charging: null, nearby: null, stops: blockOf({ ...three, data: { ...d, stops: d.stops.slice(0, 3) } }), speed: null };
    const small = card(renderPlaceCards("de", reads, { label: "Köln", slug: "koeln", now: NOW }), "stations");
    expect(all(small, ".pcard__stop").length).toBe(3);
    expect(all(small, "details.pcard__rest")).toEqual([]);
  });

  it("fold every card's own list after its first three rows on a Gemeinde's cards, and on no point's, as 0.11.7 paged them (#1176)", async () => {
    const { reads, html } = await cards("de");
    let folded = 0;
    for (const id of PLACE_CARD_ORDER) {
      const e = first(html, `#pcard-${id}`);
      if (e === null) continue;
      for (const rest of all(e, "details.pcard__rest")) {
        folded += 1;
        // the open list right before the fold holds three rows (a card's second list one page); the summary counts the whole list
        const inside = all(one(rest, ".pcard__morebody"), "li").filter((x) => x.parent?.parent?.attrs["class"] === "pcard__morebody").length;
        expect([SECTION_ROWS + inside, PAGE_ROWS + inside].map((n) => `alle ${String(n)} anzeigen`), id).toContain(text(one(rest, "summary.pcard__moresum")));
      }
    }
    // the recorded Köln: the stops and the roads card's four messages split (the roads stay under the whole fold's rows)
    for (const id of ["roads", "stations"]) expect(all(card(html, id), "details.pcard__rest").length, id).toBe(1);
    expect(folded).toBeGreaterThanOrEqual(2);
    // the jump chip counts the whole list, the rows behind the fold too (0.11.7's `countOf`)
    const chip = all(html, "a.jumps__chip").find((x) => x.attrs["href"] === "#pcard-roads");
    expect(text(one(chip ?? html, ".jumps__n"))).toBe(String(all(card(html, "roads"), ".pcard__list li").length));
    // a point's cards (0.11.7: no pager links) stand whole, but a list longer than a page: its first `PAGE_ROWS` rows
    const point = renderPlaceCards("de", reads, { label: "Köln", slug: null, now: NOW, stations: HELD_STATIONS });
    // (owner 2026-12-22), the stops, the parking and the charging sites as well
    let paged = 0;
    for (const l of all(point, "ul.pcard__list")) {
      if (l.parent?.attrs["class"] === "pcard__morebody") continue;
      expect(l.children.length).toBeLessThanOrEqual(PAGE_ROWS);
      if (l.children.length === PAGE_ROWS) paged += 1;
    }
    expect(paged).toBeGreaterThan(0);
    // its twenty sites without a street are four lines: those of one limit are one
    expect(all(card(point, "speed"), "details.pcard__rest").length).toBe(0);
    expect(all(card(point, "speed"), "details.samerows").length).toBeGreaterThan(0);
    expect(all(card(point, "roads"), ".pcard__list li").length).toBe(all(card(html, "roads"), ".pcard__list li").length);
  });

  it("a card with rows shows its first ones at every width: no fold around them, on a place's cards and on a point's (owner 2026-12-22)", async () => {
    const { html, reads } = await cards("de");
    const point = renderPlaceCards("de", reads, { label: "Köln", slug: null, now: NOW, stations: HELD_STATIONS });
    let withRows = 0;
    for (const page of [html, point])
      for (const e of all(page, "article.pcard")) {
        const rows = [...all(e, "li"), ...all(e, "tr")];
        if (rows.length === 0) continue;
        withRows += 1;
        expect(all(e, "details.pcard__fold"), e.attrs["id"]).toEqual([]);
        const inFold = (r: (typeof rows)[number]): boolean => {
          for (let p = r.parent; p !== null; p = p.parent) if (p.tag === "details") return true;
          return false;
        };
        expect(rows.some((r) => !inFold(r)), e.attrs["id"]).toBe(true);
      }
    expect(withRows).toBeGreaterThan(15);
    // nothing of the split's marks is left in the page
    expect(html).not.toMatch(/pcard-rest/u);
  });

  it("credit the timetable and each live feed a shown departure names, and say the stops unread when the read fails", async () => {
    const { html } = await cards("en");
    const foot = text(one(card(html, "stations"), ".pcard__foot"));
    const rec = snap("listStopBoards") as unknown as { data: { stops: { departures: { sourceFamily: string; realtimeSource: string | null }[] }[] }; meta: { attribution: { family: string; text: string }[] } };
    const shown = new Set(rec.data.stops.flatMap((x) => x.departures.flatMap((d) => [d.sourceFamily, d.realtimeSource])));
    for (const a of rec.meta.attribution) if (shown.has(a.family)) expect(foot, a.family).toContain(a.text.slice(0, 20));
    const down = await cards("en", { respond: { listStopBoards: () => problem(503, "unavailable") } });
    const c = card(down.html, "stations");
    expect(text(one(c, ".pcard__lead"))).toBe(BLOCKS_COPY.en.place.stations.error);
    expect(all(c, "table")).toEqual([]);
    // today's API carries no slug: every stop is named, none linked
    const today = await cards("de", { fields: [] });
    expect(all(card(today.html, "stations"), ".pcard__stop a")).toEqual([]);
  });

  it("say each departure's state by a symbol and a word: cancelled, timetable only, no forecast, early", () => {
    const s = snap("listStopBoards") as { data: { stops: Record<string, unknown>[] } } & Env;
    const base = (s.data.stops[0]?.["departures"] as Record<string, unknown>[])[0] ?? {};
    const deps = [
      { ...base, cancelled: true },
      { ...base, realtime: false, delayMin: null },
      { ...base, noForecast: true },
      { ...base, delayMin: -2 },
      { ...base, routeType: 714, line: "SEV RE9", platform: null, destination: "Ersatz 621 1" },
    ];
    const stops = { ...s, data: { ...s.data, stops: [{ ...s.data.stops[0], departures: deps }] } };
    const reads: PlaceCardReads = { roads: null, weather: null, parking: null, lorry: null, charging: null, nearby: null, stops: blockOf(stops, true), speed: null };
    const c = card(renderPlaceCards("en", reads, { label: "Köln", slug: "koeln", now: NOW }), "stations");
    const st = BLOCKS_COPY.en.place.stations;
    expect(all(c, ".pcard__state").map((e) => (e.attrs["class"] ?? "").split(" ")[1])).toEqual(["pcard__state--cancelled", "pcard__state--timetable", "pcard__state--noforecast", "pcard__state--early", "pcard__state--ontime"]);
    expect(all(c, ".pcard__state").map(text).slice(0, 3)).toEqual([`✕ ${st.cancelled}`, `○ ${st.timetable}`, `? ${st.board.noForecast}${st.noForecast}`]);
    expect(all(c, "tr.pcard__dep--cancelled").length).toBe(1);
    const sev = all(c, "tr.pcard__dep")[4] ?? c;
    expect(sev.attrs["data-mode"]).toBe("sev");
    expect(text(one(sev, ".pcard__sevline"))).toBe(`🚌 ${st.replacementBus} ${st.replacementStop}`);
    expect(text(one(sev, ".pcard__dest"))).toBe(fill(st.toReplacement, { d: "Ersatz 621 1" }));
    expect(all(c, ".fresh--stale").length).toBe(1);
    expect(c.attrs["id"]).toBe("pcard-stations");
  });

  it("date the set at its newest answer", () => {
    const r = blockOf(snap("listChargingOptions"));
    expect(placeCardsNow({ roads: null, weather: null, parking: null, lorry: null, charging: r, nearby: null, stops: null, speed: null }, new Date(0)).getTime()).toBe(Date.parse(r.meta.generatedAt));
    expect(placeCardsNow({ roads: null, weather: null, parking: null, lorry: null, charging: null, nearby: null, stops: null, speed: null }, new Date(0)).getTime()).toBe(0);
  });
});

describe("the place page from the API", () => {
  it("names the place by its slug's overview and writes its cards and its Land", async () => {
    const { cache, m } = cacheOf({});
    const a = await resolvePlacePageFromApi("de", "koeln", { cache, now: () => NOW });
    if (a?.state !== "current") throw new Error(`no page: ${String(a?.state)}`);
    expect(a.place.label).toBe("Köln");
    // the page's key is its slug's: no whereabouts read for a Gemeinde key (the fuel slot asks its point itself)
    expect(a.place.at).toBe("slug:koeln");
    expect(a.place.html).toMatch(AREA_SHAPE);
    // the page a crawler reads: no fuel operation asked, no Tankerkönig datum written
    expect(a.place.html).not.toMatch(FUEL);
    expect(m.calls.some((c) => /fuel/u.test(c.url.pathname))).toBe(false);
  });

  it("is the 404 for a slug the API does not know, a 503 when the overview fails, and leaves a typed name to the digest", async () => {
    // getPlaceOverview takes the slug (the contract at ecee25e5): its 404 is "no such place"
    const nf = cacheOf({ respond: { getPlaceOverview: () => problem(404, "not_found") } });
    expect(await resolvePlacePageFromApi("de", "nirgendwo", { cache: nf.cache })).toEqual({ state: "unknown" });
    const down = cacheOf({ respond: { getPlaceOverview: () => problem(500, "internal") } });
    expect(await resolvePlacePageFromApi("de", "koeln", { cache: down.cache })).toEqual({ state: "untold" });
    // an overview without the place's point or name is not a page
    const overview = snapshotOf<{ data: { place: Record<string, unknown> } }>("getPlaceOverview");
    if (overview === undefined) throw new Error("no recorded getPlaceOverview");
    for (const place of [{ ...overview.data.place, location: null }, { ...overview.data.place, name: " " }]) {
      const odd = cacheOf({ respond: { getPlaceOverview: () => ok({ ...overview, data: { ...overview.data, place } }) } });
      expect(await resolvePlacePageFromApi("de", "koeln", { cache: odd.cache })).toEqual({ state: "untold" });
    }
    const { cache, m } = cacheOf();
    expect(await resolvePlacePageFromApi("de", "Köln", { cache })).toBeNull();
    expect(m.calls).toEqual([]);
  });
});

describe("the exit page's place cards", () => {
  it("are read at the exit's junction from the API when the exit group is on", async () => {
    const s = snap("listMotorways") as { data: Record<string, unknown>[]; meta: unknown };
    const exits = [{ id: "lcl:115", number: "115", name: "AS Passau-Nord", kind: "junction", state: "09", lat: 48.6, lon: 13.4 }];
    const { cache, m } = cacheOf({ respond: { listMotorways: () => ok({ ...s, data: [{ ...s.data[0], road: "A3", name: "A3", exits }] }) } });
    const r = await resolveMotorwayPage("de", "a3", "exit-115-passau-nord", new URLSearchParams(), { cache, catalogue: cache });
    if (r.state !== "current" || r.area?.kind !== "ok") throw new Error(`no area: ${r.state}`);
    expect(r.area.html).toMatch(AREA_SHAPE);
    expect(text(one(r.area.html, "#place-title"))).toBe("In der Nähe von A3 AS Passau-Nord");
    expect(all(r.area.html, "a.place__page")).toEqual([]);
    expect(`${r.html}${r.area.html}`).not.toMatch(FUEL);
    expect(m.calls.some((c) => /fuel/u.test(c.url.pathname))).toBe(false);
    // the point described once, then its cards in one read at the junction's point
    expect(m.calls.filter((c) => c.operationId === "describeLocation").map((c) => c.url.searchParams.get("at"))).toEqual(["48.60000,13.40000"]);
    expect(m.calls.filter((c) => c.operationId === "listPlaceCards").map((c) => c.url.searchParams.get("at"))).toEqual(["48.60000,13.40000"]);
    expect(m.calls.some((c) => c.operationId === "listRoadConditions")).toBe(false);
  });

  // The fuel card is a slot the page's one script fills (lib/place-fuel.ts placeFuelScript): it reads the prices for
  // the place the cards link as their page (`a.place__page`), and with no such link it can only show the failed line.
  // The digest's cards around a point link the page of the point's Gemeinde; the API's read it by describeLocation.
  it("link the page of the exit's Gemeinde, by which the page's script fills the fuel card", async () => {
    const s = snap("listMotorways") as { data: Record<string, unknown>[]; meta: unknown };
    const exits = [{ id: "lcl:115", number: "115", name: "AS Passau-Nord", kind: "junction", state: "09", lat: 48.6, lon: 13.4 }];
    const loc = snap("describeLocation") as { data: Record<string, unknown>; meta: unknown };
    const gemeinde = { name: "Passau", code: "09262000", inside: true, kreis: "Passau", bezirk: "Niederbayern", sourceFamily: "bkg_gvisys", slug: "passau" };
    const { cache, m } = cacheOf({ respond: { listMotorways: () => ok({ ...s, data: [{ ...s.data[0], road: "A3", name: "A3", exits }] }), describeLocation: () => ok({ ...loc, data: { ...loc.data, gemeinde } }) } });
    const r = await resolveMotorwayPage("de", "a3", "exit-115-passau-nord", new URLSearchParams(), { cache, catalogue: cache });
    if (r.state !== "current" || r.area?.kind !== "ok") throw new Error(`no area: ${r.state}`);
    expect(all(r.area.html, "#pcard-fuel .pcard__fuelslot")).toHaveLength(1);
    // the script's own pattern for the link, as shipped
    const link = /a\?\(a\.getAttribute\("href"\)\|\|""\)\.match\((\/.+?\/)\):null/u.exec(placeFuelScript())?.[1];
    if (link === undefined) throw new Error("the script reads no place link");
    // eslint-disable-next-line @typescript-eslint/no-implied-eval -- running the shipped pattern is the point
    const pattern = new Function(`return ${link}`)() as RegExp;
    const hrefs = all(r.area.html, "a.place__page").map((a) => a.attrs["href"] ?? "");
    expect(hrefs).toEqual(["/de/place/passau"]);
    expect(pattern.exec(hrefs[0] ?? "")?.[2]).toBe("passau");
    expect(m.calls.find((c) => c.operationId === "describeLocation")?.url.searchParams.get("at")).toBe("48.60000,13.40000");
    // the bundle is asked for the Gemeinde the one description named: its neighbouring towns and its zone in it
    expect(m.calls.filter((c) => c.operationId === "listPlaceCards").map((c) => [c.url.searchParams.get("place"), c.url.searchParams.get("city")])).toEqual([["passau", "Passau"]]);
    // only the nearest Gemeinde (inside false): still linked, as the digest links a point's NEAREST Gemeinde
    const near = cacheOf({ respond: { listMotorways: () => ok({ ...s, data: [{ ...s.data[0], road: "A3", name: "A3", exits }] }), describeLocation: () => ok({ ...loc, data: { ...loc.data, gemeinde: { ...gemeinde, inside: false } } }) } });
    const r1 = await resolveMotorwayPage("de", "a3", "exit-115-passau-nord", new URLSearchParams(), { cache: near.cache, catalogue: near.cache });
    if (r1.state !== "current" || r1.area?.kind !== "ok") throw new Error(`no area: ${r1.state}`);
    expect(all(r1.area.html, "a.place__page").map((a) => a.attrs["href"])).toEqual(["/de/place/passau"]);
    // no Gemeinde (the point may lie outside Germany, or none near): no link, as the digest's point without an ags
    const none = cacheOf({ respond: { listMotorways: () => ok({ ...s, data: [{ ...s.data[0], road: "A3", name: "A3", exits }] }), describeLocation: () => ok({ ...loc, data: { ...loc.data, gemeinde: null } }) } });
    const r2 = await resolveMotorwayPage("de", "a3", "exit-115-passau-nord", new URLSearchParams(), { cache: none.cache, catalogue: none.cache });
    if (r2.state !== "current" || r2.area?.kind !== "ok") throw new Error(`no area: ${r2.state}`);
    expect(all(r2.area.html, "a.place__page")).toEqual([]);
  });

  it("are the area's loading state when no card's read answered — the error sentence without script, asked again with it (2.4.6)", async () => {
    const fail = () => problem(503, "unavailable");
    const respond = Object.fromEntries(["listRoadConditions", "getWeatherRisk", "listParkingOptions", "listChargingOptions", "listNearby", "listStopBoards", "listSpeedCameras", "listParkingBays", "listNeighbouringPlaces", "getDrivingRules"].map((k) => [k, fail]));
    const { cache } = cacheOf({ respond });
    const area = await placeCardsArea(cache, "de", AT, "A3 AS Passau-Nord");
    expect(area.kind).toBe("loading");
    if (area.kind !== "loading") return;
    expect(first(area.html, "section#place-cards")!.attrs["class"]).toBe("place stpart--loading");
    expect(all(area.html, "p.place__none").map((p) => text(p))).toEqual([t("de", "tile.errorNote"), t("de", "tile.loading")]);
    expect(all(area.html, "article.pcard")).toEqual([]);
  });
});

describe("the place cards' words", () => {
  const holes = (x: string): string[] => [...x.matchAll(/\{(\w+)\}/gu)].map((m) => m[1] ?? "").sort();
  const flat = (v: unknown, p = ""): [string, string][] =>
    typeof v === "string" ? [[p, v]] : typeof v === "object" && v !== null ? Object.entries(v).flatMap(([k, x]) => flat(x, `${p}.${k}`)) : [];
  it.each([...LANGS])("%s holds every German key of the section, with its placeholders", (lang: Lang) => {
    const de = new Map(flat(BLOCKS_COPY.de.place));
    const own = new Map(flat(BLOCKS_COPY[lang].place));
    for (const [k, v] of de) {
      if (/\.(?:one|few|many|zero|two|other)$/u.test(k)) continue;
      expect(own.has(k), `${lang} place${k}`).toBe(true);
      expect(holes(own.get(k) ?? ""), `${lang} place${k}`).toEqual(holes(v));
    }
  });

  it.each([...LANGS])("%s holds every German key of the board's section, with its placeholders", (lang: Lang) => {
    const de = new Map(flat(BLOCKS_COPY.de.board));
    const own = new Map(flat(BLOCKS_COPY[lang].board));
    expect([...own.keys()].sort(), lang).toEqual([...de.keys()].sort());
    for (const [k, v] of de) expect(holes(own.get(k) ?? ""), `${lang} board${k}`).toEqual(holes(v));
  });

  it("asks no radius or limit above what the released document allows", async () => {
    type P = { name?: string; $ref?: string; schema?: { maximum?: number } };
    const params = (path: string): P[] => {
      const doc = RELEASED as unknown as { paths: Record<string, { get: { parameters: P[] } }>; components: { parameters: Record<string, P> } };
      return (doc.paths[path]?.get.parameters ?? []).map((p) => (p.$ref === undefined ? p : (doc.components.parameters[p.$ref.split("/").pop() ?? ""] ?? p)));
    };
    const { m } = await cards("de");
    for (const c of m.calls) {
      for (const p of params(c.url.pathname)) {
        const v = c.url.searchParams.get(p.name ?? "");
        if (v !== null && p.schema?.maximum !== undefined) expect(Number(v), `${c.operationId}.${String(p.name)}`).toBeLessThanOrEqual(p.schema.maximum);
      }
    }
    expect(m.calls.length).toBeGreaterThanOrEqual(7);
  });

  it("matches the golden of the German and English cards from the recorded and proposed answers", async () => {
    const lines: string[] = [];
    for (const lang of ["de", "en"] as const) {
      const { html } = await cards(lang, {});
      lines.push(`${lang}\t${html.replace(/\n/gu, "\\n")}`);
    }
    await expect(`${lines.join("\n")}\n`).toMatchFileSnapshot("./__golden__/place-cards-13.tsv");
  });
});

describe("a point's low-emission zone block, today's rules", () => {
  // SYNTHETIC answers of getDrivingRules (topic lez), each a case of today's `rulesHintFor` and `rulesHtml`
  const KEY = "uba_umweltzonen/de:zone:DE_NW_23";
  const ROW = { key: KEY, role: "zone", name: "DE_NW_23", city: "Köln", publisher: "Umweltbundesamt", inside: true, distanceM: 0, sameZone: [], sourceFamily: "uba_umweltzonen" };
  const VERDICT = { kind: "inside", zone: KEY, transfer: null, exemptRoad: null, distanceM: null, plaque: null, liftedOn: null, dataDate: null, boundaryReadAt: null };
  const zoneRead = (data: Record<string, unknown>): BlockRead => {
    const e = exampleOf<{ data: Record<string, unknown>; meta: BlockRead["meta"] }>("getDrivingRules");
    return blockOf({ ...e, data: { ...e.data, topic: "lez", ...data } });
  };
  const none: PlaceCardReads = { roads: null, weather: null, parking: null, lorry: null, charging: null, nearby: null, stops: null, speed: null };
  const zoneOf = (lang: Lang, zone: BlockRead | null, { town = "Köln", ...o }: { town?: string | null; pageSlug?: string } = {}): string =>
    /<aside class="place__rules"[\s\S]*?<\/aside>/u.exec(renderPlaceCards(lang, { ...none, zone }, { label: "TankE GmbH, Ludwigstr., Köln", slug: null, now: NOW, ...(town === null ? {} : { town }), ...o }))?.[0] ?? "";
  const notes = (h: string): string[] => all(h, "p.pcard__note").map((p) => text(p));
  const z = BLOCKS_COPY.de.place.zone;

  it("without the point's Gemeinde its own entry was not asked: outside a neighbour's zone is not told, inside a zone is", () => {
    const outside = { zones: [{ ...ROW, inside: false, distanceM: 1250 }], zoneVerdict: { ...VERDICT, kind: "outside", distanceM: 1250 } };
    const noTown = (data: Record<string, unknown>): string => zoneOf("de", zoneRead(data), { town: null });
    expect(noTown(outside)).toBe("");
    // with the Gemeinde the town's own entry (its data not to be passed on) stands beside the neighbour's boundary
    const entry = { name: "Musterstadt", zone: null, plakette: null, covered: false, excluded: true };
    expect(notes(zoneOf("de", zoneRead({ ...outside, zoneCity: entry }), { town: "Musterstadt" })).slice(0, 2)).toEqual([fill(z.zoneOut, { where: z.wherePoint, zone: "Umweltzone Köln", d: "1,3 km" }), fill(z.excluded, { name: "Musterstadt" })]);
    expect(notes(noTown({ zones: [ROW], zoneVerdict: VERDICT }))[0]).toBe(fill(z.zoneIn, { where: z.wherePoint, zone: "Umweltzone Köln" }));
  });

  it("inside a zone no entry speaks for: the zone named by its city, the national plaque fact, the boundary's read day; no entry sentence", () => {
    const h = zoneOf("de", zoneRead({ zones: [ROW], zoneVerdict: { ...VERDICT, plaque: { from: "national_fact", entry: null, plakette: "green", covered: null }, boundaryReadAt: "2026-11-17T23:26:40Z" } }));
    expect(notes(h).slice(0, 3)).toEqual([`${fill(z.zoneIn, { where: z.wherePoint, zone: "Umweltzone Köln" })} ${z.zoneGreenFact} ${fill(z.zoneRead, { d: "18. November 2026" })}`, z.plaque, fill(z.reviewed, { d: "1. Januar 2027" })]);
    // the mutant: the plaque fact said beside an entry, which says the plaque itself
    const withEntry = zoneOf("de", zoneRead({ zones: [ROW], zoneVerdict: { ...VERDICT, plaque: { from: "national_fact", entry: null, plakette: "green", covered: null } }, zoneCity: { name: "Köln", zone: null, plakette: "green", covered: true } }));
    expect(notes(withEntry)[0]).not.toContain(z.zoneGreenFact);
  });

  it("outside: the nearest zone and its distance; released: the released area by its name", () => {
    expect(notes(zoneOf("de", zoneRead({ zones: [{ ...ROW, inside: false, distanceM: 1250 }], zoneVerdict: { ...VERDICT, kind: "outside", distanceM: 1250 } })))[0]).toBe(fill(z.zoneOut, { where: z.wherePoint, zone: "Umweltzone Köln", d: "1,3 km" }));
    const area = { ...ROW, key: "koeln/t1", role: "transfer", name: "Transferfläche Nord", sourceFamily: "koeln_umweltzone" };
    expect(notes(zoneOf("de", zoneRead({ zones: [ROW, area], zoneVerdict: { ...VERDICT, kind: "transfer", transfer: "koeln/t1" } })))[0]).toBe(fill(z.zoneReleased, { where: z.wherePoint, zone: "Transferfläche Nord" }));
  });

  it("the entry's sentence: green, its data not to be passed on, lifted", () => {
    const city = (c: Record<string, unknown>, v: Record<string, unknown> = { ...VERDICT, kind: "unknown", zone: null }) => zoneRead({ zones: [], zoneVerdict: v, zoneCity: { name: "Köln", zone: null, ...c } });
    expect(notes(zoneOf("de", city({ plakette: "green", covered: true })))[0]).toBe(`${fill(z.named, { name: "Köln" })} ${z.sign}`);
    const excluded = zoneRead({ zones: [ROW], zoneVerdict: { ...VERDICT, plaque: { from: "curated_entry", entry: "Köln", plakette: null, covered: false } } });
    expect(notes(zoneOf("de", excluded))[1]).toBe(fill(z.excluded, { name: "Köln" }));
    // a lifted zone: its boundary is not shown, the entry says it was lifted and when
    const lifted = zoneOf("de", city({ plakette: null, covered: true }, { ...VERDICT, liftedOn: "2024-01-01" }));
    expect(notes(lifted).slice(0, 1)).toEqual([fill(z.lifted, { name: "Köln", d: "1. Januar 2024" })]);
  });

  it("an entry without a plaque and no lifted day says nothing — never 'has no zone', which a lifted entry must not read", () => {
    const entryOnly = zoneRead({ zones: [], zoneVerdict: { ...VERDICT, kind: "unknown", zone: null }, zoneCity: { name: "Köln", zone: null, plakette: null, covered: true } });
    const withBoundary = zoneRead({ zones: [ROW], zoneVerdict: VERDICT, zoneCity: { name: "Köln", zone: null, plakette: null, covered: true } });
    // no boundary: no block at all; a boundary: its sentence alone, the entry silent
    expect(zoneOf("de", entryOnly)).toBe("");
    const h = zoneOf("de", withBoundary);
    // and no review date: no rule is shown that the topic's date would be of
    expect(notes(h).slice(1)).toEqual([]);
  });

  it("the boundary's distance in every language: metres to 10, from a kilometre on kilometres to one decimal in the page's notation", () => {
    const at = (lang: Lang, m: number): string => notes(zoneOf(lang, zoneRead({ zones: [{ ...ROW, inside: false, distanceM: m }], zoneVerdict: { ...VERDICT, kind: "outside", distanceM: m } })))[0] ?? "";
    const want = { de: ["10 m", "340 m", "990 m", "1,0 km", "12,3 km"], en: ["10 m", "340 m", "990 m", "1.0 km", "12.3 km"], fr: ["10 m", "340 m", "990 m", "1,0 km", "12,3 km"] } as const;
    for (const lang of ["de", "en", "fr"] as const) {
      const zz = BLOCKS_COPY[lang].place.zone;
      expect([3, 340, 994, 996, 12_300].map((m) => at(lang, m))).toEqual(want[lang].map((d) => fill(zz.zoneOut, { where: zz.wherePoint, zone: "Umweltzone Köln", d })));
    }
  });

  it("nothing when no boundary is near and no entry speaks, or when the list holds no entry for the town; a read that failed is said", () => {
    const unknown = { ...VERDICT, kind: "unknown", zone: null };
    expect(zoneOf("de", zoneRead({ zones: [], zoneVerdict: unknown }))).toBe("");
    // no entry: the asked town comes back uncovered, which is not that it has no zone
    expect(zoneOf("de", zoneRead({ zones: [], zoneVerdict: unknown, zoneCity: { name: "Köln", zone: null, plakette: null, covered: false } }))).toBe("");
    expect(zoneOf("de", null)).toContain(BLOCKS_COPY.de.mw.cards.unread);
    // our own warning that comes with it changes nothing: the page says nothing of a zone, so there is nothing to warn of
    const caveat = "Achtung: Für Köln liegt uns keine Umweltzonen-Grenze vor. Daraus folgt NICHT, dass Sie dort ohne Plakette fahren dürfen — es kann dort eine Umweltzone geben; maßgeblich ist die Beschilderung (Zeichen 270.1), die vollständige Liste der Zonen führt das Umweltbundesamt.";
    const warned = (r: BlockRead): BlockRead => ({ ...r, meta: { ...r.meta, notes: { condition: [caveat], purpose: [] } } });
    for (const lang of LANGS) expect(zoneOf(lang, warned(zoneRead({ zones: [], zoneVerdict: unknown }))), lang).toBe("");
    // where the block stands, its few words stand in it, and the whole of it with the sources
    for (const lang of LANGS) {
      const said = BLOCKS_COPY[lang].sources.caution.zone_unknown;
      const h = zoneOf(lang, warned(zoneRead({ zones: [ROW], zoneVerdict: VERDICT })));
      expect(all(h, "[data-said]").map((x) => text(x).toLocaleLowerCase(lang)), lang).toEqual([`${said}.`.toLocaleLowerCase(lang)]);
      const line = cardSourcesRewriter();
      const left = line.piece(h) + line.rest();
      expect([all(left, ".sources__view").some((x) => text(x).includes(said)), all(left, ".sources__list").some((x) => text(x).includes(caveat))], lang).toEqual([false, true]);
    }
    // the mutant: an unknown verdict shown is caught by the same render with a zone near
    expect(zoneOf("de", zoneRead({ zones: [ROW], zoneVerdict: VERDICT }))).not.toBe("");
  });

  it("the question names the point's Gemeinde, and the credits are the answer's", () => {
    const h = zoneOf("de", zoneRead({ zones: [ROW], zoneVerdict: VERDICT }), { town: "Köln" });
    expect(all(h, "q").map((q) => text(q))).toEqual([fill(z.ask, { place: "Köln" })]);
    expect(all(h, "footer").map((f) => text(f)).join(" ")).toContain("Verkehrsregeln: ViaFrei");
  });
});

describe("owner 2026-12-21: the exit page's cards", () => {
  const exitOf = () => {
    const s = snap("listMotorways") as { data: Record<string, unknown>[]; meta: unknown };
    const exits = [{ id: "lcl:115", number: "115", name: "AS Passau-Nord", kind: "junction", state: "09", lat: 48.6, lon: 13.4 }];
    const loc = snap("describeLocation") as { data: Record<string, unknown>; meta: unknown };
    const gemeinde = { name: "Passau", code: "09262000", inside: true, kreis: "Passau", bezirk: "Niederbayern", sourceFamily: "bkg_gvisys", slug: "passau" };
    const { cache, m } = cacheOf({ respond: { listMotorways: () => ok({ ...s, data: [{ ...s.data[0], road: "A3", name: "A3", exits }] }), describeLocation: () => ok({ ...loc, data: { ...loc.data, gemeinde } }) } });
    return { m, page: () => resolveMotorwayPage("de", "a3", "exit-115-passau-nord", new URLSearchParams(), { cache, catalogue: cache }) };
  };

  it("anyone but a verified crawler gets the frames, and the page asks no card read", async () => {
    // the key the frames' query is signed with (viafrei-web#287): without one the document reads its cards
    vi.stubEnv("WEB_FRAGMENT_KEY", "7e57".repeat(16));
    try {
      const { m, page } = exitOf();
      const r = await page();
      if (r.state !== "current" || r.area?.kind !== "ok") throw new Error(r.state);
      expectFrames(m.calls, r.area.html);
      expect(r.area.html).toContain('href="/de/place/passau"');
    } finally {
      vi.unstubAllEnvs();
    }
  });
});

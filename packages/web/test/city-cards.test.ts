/**
 * The surroundings blocks of a place's cards (viafrei-web#306, #307, #308, #309): the city's measured traffic and the
 * road context in the roads card, the coaches in the public transport card, the publisher's forecast on a parking row.
 * Read through the API mock's bundle with the new cards put in (`test/city-answers.ts`, held to the API's schemas here).
 *  - absent and silent while the API does not offer an operation (no card in the bundle, or 404, 403), its own error line
 *    when the card failed, nothing at all when a place has no data;
 *  - the first page of rows in view; each block with its credit and its age; every language;
 *  - never said: free traffic a source does not list, a comparison without a usual count, a detour in force, a forecast as a measurement.
 */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { all, first, text, wellFormed } from "@viafrei/design/testing";
import { createApiCache, SITE_CACHE_RULES } from "../src/api/cache.js";
import type { ApiFetch } from "../src/api/client.js";
import { NEW_PLACE_CARDS, PLACE_CARD_PATHS } from "../src/api/place-cards.js";
import { trimSiteAnswer } from "../src/api/trim.js";
import { BLOCKS_COPY, fill, pluralWith } from "../src/blocks/copy.js";
import { renderPlaceCards } from "../src/features/place/set.js";
import { readPlaceCardsBundle, type PlaceCardReads } from "../src/features/place/reads.js";
import { PAGE_ROWS } from "../src/lib/card-rows.js";
import { LIVE_LANGS, type Lang } from "../src/site/pages.js";
import { API_BASE, createApiMock, problem, snapshotOf } from "./api-mock.js";
import { answer, CITY_NOW, coaches, frankfurtContext, hamburgContext, hamburgTraffic, karlsruheContext, type Answer } from "./city-answers.js";
import { violationsOf, type Schema } from "./schema-violations.js";

const contract = JSON.parse(readFileSync(new URL("./fixtures/api-openapi.json", import.meta.url), "utf8")) as { readonly components: { readonly schemas: Readonly<Record<string, Schema>> } };
const schemas = contract.components.schemas;

type Card = { readonly status: number; readonly answer: unknown };
const ok = (a: Answer): Card => ({ status: 200, answer: a });
const failed = (status: number, code: string): Card => ({ status, answer: problem(status, code).body });

/** The mock's bundle with `cards` put into it, as the API that offers them answers. */
const bundleWith = (cards: () => Readonly<Record<string, Card>>): ApiFetch => {
  const m = createApiMock();
  return async (url, init) => {
    const r = await m.fetch(url, init);
    if (!url.includes("/v1/place-cards")) return r;
    const body = (await r.json()) as { data: Record<string, unknown> };
    return { ...r, json: () => Promise.resolve({ ...body, data: { ...body.data, ...cards() } }) };
  };
};
const cacheOf = (cards: () => Readonly<Record<string, Card>>) => createApiCache({ baseUrl: API_BASE, fetchImpl: bundleWith(cards), env: {}, rules: SITE_CACHE_RULES });
const read = (cards: Readonly<Record<string, Card>>, lang: Lang = "de") => readPlaceCardsBundle(cacheOf(() => cards), lang, "53.55,9.99");
const render = (lang: Lang, reads: PlaceCardReads, now = CITY_NOW): string => renderPlaceCards(lang, reads, { label: "Musterstadt", slug: "musterstadt", now });
const pageOf = async (cards: Readonly<Record<string, Card>>, lang: Lang = "de"): Promise<string> => render(lang, await read(cards, lang));
const words = (html: string, sel: string): string => {
  const e = first(html, sel);
  if (e === null) throw new Error(`no ${sel}`);
  return text(e).replace(/\s+/gu, " ").trim();
};
/** The block whose head is `id`: the head's own box, as HTML. */
const blockOf = (html: string, id: string): string => {
  const at = html.indexOf(` id="${id}"`);
  if (at < 0) throw new Error(`no block ${id}`);
  const from = html.lastIndexOf("<div>", at);
  let depth = 0;
  for (const m of html.slice(from).matchAll(/<div\b|<\/div>/gu)) {
    depth += m[0] === "</div>" ? -1 : 1;
    if (depth === 0) return html.slice(from, from + m.index + 6);
  }
  throw new Error(`block ${id} is not closed`);
};
const said = (html: string, id: string): string => words(blockOf(html, id), "div");
/** The block's rows, those in view and those behind its fold. */
const rowsOf = (html: string, id: string): { readonly total: number; readonly open: number } => {
  const b = blockOf(html, id);
  const count = (h: string): number => all(h, ".pcard__list li").length;
  return { total: count(b), open: count(b.replace(/<details[\s\S]*?<\/details>/gu, "")) };
};
const HEADS = ["pcard-city-traffic", "pcard-city-counts", "pcard-context", "pcard-coaches"];
const none = (html: string): void => {
  for (const h of HEADS) expect(html, h).not.toContain(` id="${h}`);
};

describe("the answers hold to the API's schemas", () => {
  it.each([["CityTrafficEnvelope", hamburgTraffic()], ["RoadContextEnvelope", karlsruheContext()], ["RoadContextEnvelope", hamburgContext()], ["RoadContextEnvelope", frankfurtContext()], ["CoachesEnvelope", coaches()]] as const)("%s", (name, a) => {
    expect(violationsOf(a, schemas[name]!, schemas)).toEqual([]);
  });
  it("the site reads the cards the API's bundle names", () => {
    // `cardTexts` is no card: the cards' texts in the language asked
    expect([...Object.keys(PLACE_CARD_PATHS), ...NEW_PLACE_CARDS, "cardTexts"].sort()).toEqual(Object.keys((schemas["PlaceCardsData"] as { readonly properties: object }).properties).sort());
  });
});

describe("an API that does not offer the operations", () => {
  it("a bundle without the cards, or with them switched off or not the key's: the page as it was", async () => {
    const today = await pageOf({});
    none(today);
    for (const c of [failed(404, "feature-disabled"), failed(403, "scope-missing")]) expect(await pageOf({ cityTraffic: c, roadContext: c, coaches: c })).toBe(today);
  });
  it("a place with no data: one sentence why the city traffic is empty, no other block, no claim", async () => {
    const today = await pageOf({});
    const at = { lat: 53.55, lon: 9.99 };
    const empty = {
      cityTraffic: ok(answer({ location: at, radiusM: 2000, states: [], counts: [], countsTotal: 0 }, [])),
      roadContext: ok(answer({ location: at, kinds: [], cameras: { radiusM: 2000, total: 0, items: [] } }, [])),
      coaches: ok(answer({ location: at, radiusM: 5000, window: { from: "2026-12-23T09:00:00Z", until: "2026-12-23T13:00:00Z" }, departures: [] }, [])),
    };
    const html = await pageOf(empty);
    const why = blockOf(html, "pcard-city-traffic");
    expect(text(first(why, ".pcard__note")!)).toBe(fill(BLOCKS_COPY.de.place.city.traffic.noMeasure, { d: "2 km" }));
    expect(html.replace(why, "")).toBe(today);
    // a source left out for its licence: that not every source is included, never that none measures here, nor that one did not answer
    const cut = await pageOf({ cityTraffic: ok({ ...empty.cityTraffic.answer as Answer, meta: { ...(empty.cityTraffic.answer as Answer).meta, warnings: [{ code: "partial", detail: "A source family that could answer was withheld under the key's licence terms." }] } }) });
    expect(text(first(blockOf(cut, "pcard-city-traffic"), ".pcard__note")!)).toBe(BLOCKS_COPY.de.gap.partial);
  });
});

describe("a read that failed", () => {
  it("each block says so itself, and the card's own rows stay", async () => {
    const c = failed(503, "database-unavailable");
    const html = await pageOf({ cityTraffic: c, roadContext: c, coaches: c });
    for (const [card, id] of [["roads", "pcard-city-traffic"], ["roads", "pcard-context"], ["stations", "pcard-coaches"]] as const) {
      expect(said(html, id)).toContain(BLOCKS_COPY.de.place.error);
      expect(first(html, `#pcard-${card} #${id}`), `${id} in ${card}`).not.toBeNull();
    }
    expect(words(html, "#pcard-roads .pcard__lead")).toBe(words(await pageOf({}), "#pcard-roads .pcard__lead"));
  });
  it("the last good answer stands in for it, marked old", async () => {
    let card: Card = ok(hamburgTraffic());
    let ms = CITY_NOW.getTime();
    const cache = createApiCache({ baseUrl: API_BASE, fetchImpl: bundleWith(() => ({ cityTraffic: card })), env: {}, rules: SITE_CACHE_RULES, now: () => ms });
    await readPlaceCardsBundle(cache, "de", "53.55,9.99");
    card = failed(503, "database-unavailable");
    ms += 10 * 60_000;
    // the kept bundle may answer once while it is read again; the read after it has the failed card
    await readPlaceCardsBundle(cache, "de", "53.55,9.99");
    await new Promise((done) => setTimeout(done, 20));
    const again = await readPlaceCardsBundle(cache, "de", "53.55,9.99");
    expect(again.cityTraffic?.stale).toBe(true);
    expect(said(render("de", again), "pcard-city-traffic")).toContain("zäher Verkehr");
  });
  it("the card's own read failed: its error, and the block that did answer", () => {
    const reads = { roads: null, weather: null, parking: null, lorry: null, charging: null, nearby: null, stops: null, speed: null, cityTraffic: blockRead(hamburgTraffic()), coaches: blockRead(coaches()) } as unknown as PlaceCardReads;
    const html = render("de", reads);
    expect(first(html, "#pcard-roads #pcard-city-traffic")).not.toBeNull();
    expect(first(html, "#pcard-stations #pcard-coaches")).not.toBeNull();
  });
});

const blockRead = (a: Answer) => ({ data: a.data, meta: a.meta, heldMs: 0, stale: false });

describe("the city's measured traffic (#306), Hamburg", () => {
  it("the state: counts per state, the class and distance of a street without a name, no speed where none is published", async () => {
    const html = await pageOf({ cityTraffic: ok(hamburgTraffic()) });
    const b = said(html, "pcard-city-traffic");
    expect(b).toContain("Gemessene Verkehrslage im Umkreis von 2 km");
    expect(b).toContain("Abschnitte: 4 × dichter Verkehr · 2 × zäher Verkehr · 3 × ohne Messung");
    expect(b).toContain("Hauptverkehrsstraße · zäher Verkehr · seit 09:20 · 100 m");
    expect(b).not.toContain("km/h");
    // it lists only what does not flow: no free count, and the block says what a missing segment means
    expect(b).not.toMatch(/\d × fließender/u);
    expect(b).toContain(BLOCKS_COPY.de.place.city.traffic.noFree);
    expect(b).toContain("Stand 09:56");
    expect(b).toContain("Quelle city_state");
    expect(first(html, "#pcard-roads #pcard-city-traffic")).not.toBeNull();
  });
  it("a speed and a street name where the source gives them", async () => {
    const a = hamburgTraffic();
    const s = (a.data["states"] as { segments: Record<string, unknown>[] }[])[0]!.segments[0]!;
    s["street"] = "Musterdamm";
    s["speed"] = 18;
    expect(said(await pageOf({ cityTraffic: ok(a) }), "pcard-city-traffic")).toContain("Musterdamm · zäher Verkehr · 18 km/h");
  });
  it("the counts: the newest beside the usual; too little history says so and compares nothing", async () => {
    const html = await pageOf({ cityTraffic: ok(hamburgTraffic()) });
    const [one, two] = all(blockOf(html, "pcard-city-counts"), ".pcard__list li").map((e) => text(e).replace(/\s+/gu, " "));
    expect(one).toContain("64 Fahrzeuge in 15 Minuten, davon 5 schwere (09:30–09:45) 71 % des Üblichen (90)");
    expect(one).toMatch(/^Zählstelle Musterbrücke · /u);
    expect(one).toContain("Je Richtung: Nord nach Süd 29 (üblicherweise 45), stadteinwärts 35");
    expect(two).toContain("12 Fahrzeuge in 15 Minuten (09:30–09:45) Zu wenige Vergleichstage für einen üblichen Wert");
    expect(two).not.toMatch(/%|üblicherweise/u);
    const b = said(html, "pcard-city-counts");
    expect(b).toContain("weitere Querschnitte im Umkreis: 5");
    expect(b).toContain("Quelle city_sites");
    expect(b).toContain("Quelle city_counts");
  });
  it("two sources of one publisher with one credit line are credited once", async () => {
    const a = hamburgTraffic();
    a.meta["attribution"] = (a.meta["attribution"] as Record<string, unknown>[]).map((x) => (x["family"] === "city_counts" ? { ...x, text: "Quelle city_sites", sourceUrl: "https://example.org/city_sites" } : x));
    expect(all(blockOf(await pageOf({ cityTraffic: ok(a) }), "pcard-city-counts"), ".credit")).toHaveLength(1);
    expect(all(blockOf(await pageOf({ cityTraffic: ok(hamburgTraffic()) }), "pcard-city-counts"), ".credit")).toHaveLength(2);
  });
  it("a site not counted now shows its profile with the month it is from, and no share", async () => {
    const a = hamburgTraffic();
    const c = (a.data["counts"] as Record<string, unknown>[])[0]!;
    Object.assign(c, { vehicles: null, heavyVehicles: null, countedFrom: null, countedTo: null, directions: [], percentOfUsual: null, usual: { ...(c["usual"] as object), basis: "monthly_profile", month: "2026-06", firstDay: null, lastDay: null } });
    const row = text(all(blockOf(await pageOf({ cityTraffic: ok(a) }), "pcard-city-counts"), ".pcard__list li")[0]!);
    expect(row).toContain("Keine aktuelle Zählung");
    expect(row).toContain("Üblicherweise 90 (Werktag, 09:30–09:45, 06/2026)");
    expect(row).not.toContain("%");
  });
  it("a source the answer does not credit is left out", async () => {
    const a = hamburgTraffic();
    a.meta["attribution"] = (a.meta["attribution"] as { family: string }[]).filter((x) => x.family === "city_sites");
    const html = await pageOf({ cityTraffic: ok(a) });
    expect(html).not.toContain(' id="pcard-city-traffic"');
    expect(rowsOf(html, "pcard-city-counts").total).toBe(1);
  });
});

describe("a publisher's German word on another page", () => {
  it("is its code's word, and left out without a code", async () => {
    const html = await pageOf({ cityTraffic: ok(hamburgTraffic()) }, "en");
    const segments = all(blockOf(html, "pcard-city-traffic"), ".pcard__list li").map(text);
    expect(segments[0]).toContain("main road · slow traffic");
    expect(segments[4]).toMatch(/^slow traffic/u);
    const counted = text(all(blockOf(html, "pcard-city-counts"), ".pcard__list li")[0]!);
    expect(counted).toContain("By direction: → south 29 (usually 45)");
    expect(counted).not.toMatch(/ 35 |stadteinwärts|Nord/u);
  });
  it("every code of the contract has its word in every language", () => {
    const codes = (schema: string, field: string): string[] => ((schemas[schema]?.["properties"] as Record<string, { enum: (string | null)[] }>)[field]?.enum ?? []).filter((x) => x !== null).sort();
    for (const l of LIVE_LANGS) {
      const w = BLOCKS_COPY[l].place.city;
      expect(Object.keys(w.traffic.streetClass).sort(), l).toEqual(codes("CityTrafficSegment", "streetClassCode"));
      expect(Object.keys(w.counts.compass).sort(), l).toEqual(codes("CityCountDirection", "directionCode"));
    }
  });
});

describe("the API's recorded examples", () => {
  const recorded = JSON.parse(readFileSync(new URL("./fixtures/api-city-examples.json", import.meta.url), "utf8")) as { readonly cards: Readonly<Record<string, Card>> } & Readonly<Record<string, Answer>>;
  const at = new Date("2026-03-30T00:00:00Z");
  it.each([["listCityTraffic", "CityTrafficEnvelope"], ["listRoadContext", "RoadContextEnvelope"], ["listCoachDepartures", "CoachesEnvelope"]] as const)("%s holds to its schema", (op, name) => {
    expect(violationsOf(recorded[op], schemas[name]!, schemas)).toEqual([]);
  });
  it("each renders its block, with its credit", async () => {
    const reads = await read({ cityTraffic: ok(recorded["listCityTraffic"]!), roadContext: ok(recorded["listRoadContext"]!), coaches: ok(recorded["listCoachDepartures"]!) });
    const html = render("de", reads, at);
    expect(wellFormed(html)).toEqual([]);
    expect(said(html, "pcard-city-traffic")).toContain("Hauptverkehrsstraße · dichter Verkehr");
    expect(said(html, "pcard-city-counts")).toContain("67 % des Üblichen (95)");
    expect(said(html, "pcard-context-detour")).toContain("B 5, Ortsdurchfahrt");
    expect(said(html, "pcard-context-winter_service")).toContain("Brückenweg (Priorität 2)");
    expect(said(html, "pcard-context-cameras")).toContain("Hauptstraße / Brückenweg");
    expect(rowsOf(html, "pcard-coaches")).toEqual({ total: 3, open: 3 });
    for (const id of ["pcard-city-traffic", "pcard-city-counts", "pcard-context-detour", "pcard-context-cameras", "pcard-coaches"]) expect(first(blockOf(html, id), ".credit"), id).not.toBeNull();
  });
  it("the bundle's own new cards, near a place with nothing, add nothing but why the city traffic is empty", async () => {
    const html = await pageOf(recorded.cards);
    expect(html.replace(blockOf(html, "pcard-city-traffic"), "")).toBe(await pageOf({}));
  });
});

describe("the road context (#307)", () => {
  it("Karlsruhe: each kind as what it is; a planned detour is never one in force", async () => {
    const html = await pageOf({ roadContext: ok(karlsruheContext()) });
    const winter = said(html, "pcard-context-winter_service");
    expect(winter).toContain("Hauptstraße (Priorität 1)");
    expect(winter).toContain("Brückenweg (Priorität 2)");
    // the streets by name, each once
    expect(winter).toContain("5 Straßen mit Winterdienst im Umkreis von 500 m");
    expect(winter).toContain("Liste gelesen am 23. Dezember 2026");
    const detour = said(html, "pcard-context-detour");
    expect(detour).toContain("Ortsdurchfahrt Musterdorf (für Pkw und Lkw; 9,1 km länger; etwa 9 min mehr; Durchfahrtshöhe 3,8 m; 1. Dezember 2026 – 31. Januar 2027)");
    expect(detour).toContain(BLOCKS_COPY.de.place.city.context.planned);
    const standby = said(html, "pcard-context-motorway_detour");
    expect(standby).toContain("U 21 Musterstraße");
    expect(standby).toContain(BLOCKS_COPY.de.place.city.context.standby);
    expect(`${detour} ${standby}`).not.toMatch(/umgeleitet|in Kraft|aktiv|gilt jetzt/iu);
    expect(first(html, "#pcard-roads #pcard-context-detour")).not.toBeNull();
  });
  it.each(LIVE_LANGS)("%s: under a roads card whose own read failed, the detour block speaks of itself alone", (lang) => {
    const reads = { roads: null, weather: null, parking: null, lorry: null, charging: null, nearby: null, stops: null, speed: null, roadContext: blockRead(karlsruheContext()) } as unknown as PlaceCardReads;
    const html = render(lang, reads);
    const c = BLOCKS_COPY[lang].place;
    expect(words(html, "#pcard-roads .pcard__lead")).toBe(c.error);
    const note = c.city.context.planned;
    expect(said(html, "pcard-context-detour")).toContain(note);
    // one statement about the route: nothing about what else the card shows
    expect(note).toMatch(/^[^:.]+\.$/u);
  });
  it("Hamburg: loading bays, traffic lights, installations and cameras", async () => {
    const html = await pageOf({ roadContext: ok(hamburgContext()) });
    const bays = all(blockOf(html, "pcard-context-loading_zone"), ".pcard__list li").map(text);
    expect(bays[0]).toContain("Laden und Liefern (Regel laut Herausgeber: „Mo-Fr 7-18 h“; mit Belegungssensor");
    expect(bays[1]).toContain("Sensor meldete frei (09:40)");
    expect(said(html, "pcard-context-traffic_signal")).toContain("Musterstraße / Beispielallee (mit akustischem Signal)");
    expect(said(html, "pcard-context-signal_installation")).toContain("3 an Kreuzungen, 2 an Fußgängerüberwegen.");
    const cameras = said(html, "pcard-context-cameras");
    expect(cameras).toContain("9 Verkehrskameras im Umkreis von 2 km");
    expect(cameras).toContain("Kamera Musterplatz 1");
    expect(cameras).toContain("Quelle city_cameras");
    expect(cameras).toContain("Liste gelesen am 23. Dezember 2026");
  });
  it("a loading bay: its street and the publisher's rule on every page, two bays of one street both, the API's translation after the original", async () => {
    const a = hamburgContext();
    const k = (a.data["kinds"] as { kind: string; items: Record<string, unknown>[] }[]).find((x) => x.kind === "loading_zone")!;
    const bay = { ...k.items[0]!, name: "Hafenweg", facts: null };
    const done = { state: "done", language: "ro", text: "zile lucrătoare 8-14", terms: [], leftOut: false, machine: true };
    k.items = [{ ...bay, detail: "werktags 8-14 h" }, { ...bay, id: "i9", detail: "Sa <8-12 h>" }];
    const rows = async (lang: Lang): Promise<string[]> => all(blockOf(await pageOf({ roadContext: ok(a) }, lang), "pcard-context-loading_zone"), ".pcard__list li").map(text);
    const de = await rows("de");
    expect(de).toHaveLength(2);
    expect(de[0]).toContain("Hafenweg · Laden und Liefern (Regel laut Herausgeber: „werktags 8-14 h“)");
    expect(de[1]).toContain("Hafenweg · Laden und Liefern (Regel laut Herausgeber: „Sa <8-12 h>“)");
    expect((await rows("en"))[0]).toContain("Hafenweg · loading and deliveries (rule according to the publisher, in German: werktags 8-14 h)");
    const en = blockOf(await pageOf({ roadContext: ok(a) }, "en"), "pcard-context-loading_zone");
    const quotes = (html: string): (string | undefined)[][] => all(html, "q").map((q) => [q.attrs["lang"], text(q)]);
    expect(quotes(en)).toEqual([["de", "werktags 8-14 h"], ["de", "Sa <8-12 h>"]]);
    expect(en).not.toContain("Opus-MT");
    k.items[0]!["detailTranslation"] = done;
    const ro = blockOf(await pageOf({ roadContext: ok(a) }, "ro"), "pcard-context-loading_zone");
    expect(quotes(ro)).toEqual([["de", "werktags 8-14 h"], ["ro", "zile lucrătoare 8-14"], ["de", "Sa <8-12 h>"]]);
    expect(ro).toContain("Opus-MT");
    // a translation into another language than the page's is none
    expect(await pageOf({ roadContext: ok(a) }, "en")).not.toContain("zile lucr");
  });
  it("Frankfurt: pedestrian zone entrances and a border crossing; a kind not known stands under the block's own title while the API names none", async () => {
    const a = frankfurtContext();
    const kinds = a.data["kinds"] as Record<string, unknown>[];
    kinds.push({ ...kinds[0]!, kind: "constructor" });
    const html = await pageOf({ roadContext: ok(a) });
    expect(said(html, "pcard-context-pedestrian_zone_access")).toContain("Kapellenstraße (Zeichen 242 Fußgängerzone; Lieferverkehr werktags 06:00–12:00 und 18:30–21:00; laut Herausgeber: „Ladezeiten werktags 6-12“)");
    expect(said(html, "pcard-context-border_crossing")).toContain("B 10 Musterstadt – Exempleville (FR)");
    expect(said(html, "pcard-context-constructor")).toContain(BLOCKS_COPY.de.place.city.context.title);
    // the publisher's German words stand on every page, marked German
    for (const lang of ["en", "tr"] as const) {
      const b = blockOf(await pageOf({ roadContext: ok(frankfurtContext()) }, lang), "pcard-context-pedestrian_zone_access");
      expect(all(b, "q").map((q) => [q.attrs["lang"], text(q)]), lang).toEqual([["de", "Ladezeiten werktags 6-12"]]);
      expect(b, lang).toContain(BLOCKS_COPY[lang].entries.inGerman);
    }
  });
});

describe("the coaches and private trains (#308)", () => {
  it("apart from the local stops, with line, destination, stop, delay and age, and the offer of the database", async () => {
    const html = await pageOf({ coaches: ok(coaches()) });
    const rows = all(blockOf(html, "pcard-coaches"), ".pcard__list li").map((e) => text(e).replace(/\s+/gu, " "));
    expect(rows).toHaveLength(5);
    expect(rows[0]).toContain("10:20 · Fernbus N05 nach Musterhafen · +5 min, erwartet 10:25 · ab Musterstadt ZOB · Reisebetrieb Muster · 400 m");
    expect(rows[1]).toContain(BLOCKS_COPY.de.place.stations.cancelled);
    expect(rows[2]).toContain("Fahrplan");
    expect(rows[3]).toContain("Privater Fernzug XY10");
    expect(rows[3]).toContain("pünktlich");
    const b = said(html, "pcard-coaches");
    expect(b).toContain("Fernbusse und private Fernzüge im Umkreis von 5 km");
    expect(b).toContain("Stand 09:58");
    expect(b).toContain("Quelle coach_times");
    expect(b).toContain("unter der ODbL 1.0");
    // as small as the same notice on the parking card
    expect(words(html, "#pcard-stations .pcard__nearsrc .tile__licence")).toContain("unter der ODbL 1.0");
    expect(blockOf(html, "pcard-coaches")).toContain('href="https://example.org/offer"');
    expect(first(html, "#pcard-stations #pcard-coaches")).not.toBeNull();
  });
  it("the timetable alone: its own time is the age", async () => {
    const a = coaches();
    a.data["departures"] = (a.data["departures"] as unknown[]).slice(2, 3);
    expect(said(await pageOf({ coaches: ok(a) }), "pcard-coaches")).toContain("Stand 09:30");
  });
  it("a train the stops list too stands once, at its stop; a coach of the same line and time stays", async () => {
    const reads = await read({ coaches: ok(coaches()) });
    const stops = structuredClone(reads.stops!) as unknown as { data: { stops: { departures: Record<string, unknown>[] }[] } };
    const own = stops.data.stops[0]!.departures;
    const like = { ...own[0]!, mode: "rail" };
    own.push({ ...like, line: "XY 10", plannedAt: "2026-12-23T10:20:00Z" }, { ...like, line: "XY 20", plannedAt: "2026-12-23T10:45:00Z" }, { ...like, line: "N05", plannedAt: "2026-12-23T09:20:00Z" });
    const b = said(render("de", { ...reads, stops } as unknown as PlaceCardReads), "pcard-coaches");
    expect(b).not.toContain("XY10");
    expect(b).toContain("Privater Fernzug XY20");
    expect(b).toContain("Fernbus N05");
  });
  it("a departure that has left is not listed from a kept answer", async () => {
    const reads = await read({ coaches: ok(coaches()) });
    const b = said(render("de", reads, new Date("2026-12-23T10:00:00Z")), "pcard-coaches");
    expect(b).not.toContain("N05");
    expect(b).toContain("N09");
  });
});

describe("the park-and-ride forecast (#309)", () => {
  type Row = Record<string, unknown>;
  const forecast = { class: "red", dayType: "weekday", validFrom: "2026-11-01", sourceFamily: "parking_forecast", bands: [{ class: "red", fromTime: "10:00", toTime: "11:00" }, { class: "red", fromTime: "11:00", toTime: "12:00" }, { class: "green", fromTime: "12:00", toTime: "13:00" }] };
  const parking = (occupancy: unknown, own: unknown = forecast, credited = true): PlaceCardReads => {
    const recorded = snapshotOf<{ data: Row[]; meta: Row }>("listParkingOptions")!;
    const row = { ...recorded.data[0]!, kind: "park_and_ride", name: "P+R Musterdorf", distanceM: 300, occupancy, termsRequired: false, sourceFamily: "parking_sites", forecast: own };
    const meta = { ...answer({}, credited ? ["parking_sites", "parking_forecast"] : ["parking_sites"]).meta };
    return { roads: null, weather: null, parking: { data: [row], meta, heldMs: 0, stale: false }, lorry: null, charging: null, nearby: null, stops: null, speed: null } as unknown as PlaceCardReads;
  };
  const row = (r: PlaceCardReads, lang: Lang = "de", now = CITY_NOW): string => text(first(render(lang, r, now), "#parking-r0")!).replace(/\s+/gu, " ");
  const measured = { free: 12, total: 100, percent: 88, state: "open", observedAt: "2026-12-23T08:58:00Z", asOf: "2026-12-23T08:58:00Z", stale: false };

  it("the schema of the forecast", () => {
    expect(violationsOf(forecast, schemas["ParkingForecast"]!, schemas)).toEqual([]);
  });
  it("named the publisher's forecast with its hours and edition, never a measurement; its source credited", () => {
    const html = render("de", parking(null));
    expect(text(first(html, "#parking-r0")!)).toContain("Prognose des Herausgebers für 10:00–12:00: meist voll; 12:00–13:00: meist frei – keine Messung, Ausgabe vom 1. November 2026");
    expect(words(html, "#pcard-parking-sources")).toContain("Quelle parking_forecast");
  });
  it("the measured value comes first", () => {
    const t = row(parking(measured));
    expect(t).toMatch(/12.*Prognose des Herausgebers/u);
    expect(t.indexOf("Prognose")).toBeGreaterThan(t.indexOf("12"));
  });
  it("no forecast, one for another hour, or one without its credit: no line and no claim", () => {
    for (const r of [parking(null, null), parking(null, {}), parking(null, forecast, false)]) expect(row(r)).not.toContain("Prognose");
    expect(row(parking(null), "de", new Date("2026-12-23T18:00:00Z"))).not.toContain("Prognose");
    expect(words(render("de", parking(null, forecast, false)), "#pcard-parking-sources")).not.toContain("parking_forecast");
  });
  it("a band over midnight holds the hours on both its sides", () => {
    const night = { ...forecast, bands: [{ class: "green", fromTime: "22:00", toTime: "06:00" }] };
    for (const now of ["2026-12-23T22:30:00Z", "2026-12-24T02:00:00Z"]) expect(row(parking(null, night), "de", new Date(now))).toContain("22:00–06:00: meist frei");
  });
  it.each(LIVE_LANGS)("%s: the class in the page's words, the hours, and no measured wording", (lang) => {
    const w = BLOCKS_COPY[lang].place.city.forecast;
    const t = row(parking(null), lang);
    expect(t).toContain(w.cls.red);
    expect(t).toContain("10:00–12:00");
    expect(new Set(LIVE_LANGS.map((l) => BLOCKS_COPY[l].place.city.forecast.line)).size).toBe(LIVE_LANGS.length);
  });
});

describe("where a block stands", () => {
  const order = (html: string, ids: readonly string[]): void => {
    const at = ids.map((x) => html.indexOf(x));
    expect(at.every((x) => x >= 0), String(at)).toBe(true);
    expect([...at].sort((a, b) => a - b)).toEqual(at);
  };
  it("after the card's own rows, before its question lines and its sources", async () => {
    const html = await pageOf({ cityTraffic: ok(hamburgTraffic()), roadContext: ok(hamburgContext()), coaches: ok(coaches()) });
    const card = (id: string): string => html.slice(html.indexOf(` id="pcard-${id}"`)).split("</article>")[0]!;
    order(card("roads"), ["pcard__lead", "pcard__list", ' id="pcard-city-traffic"', ' id="pcard-city-counts"', ' id="pcard-context-loading_zone"', ' id="pcard-context-cameras"', "pcard__ask", ' id="pcard-roads-sources"']);
    order(card("stations"), ["pcard__lead", "pcard__stop", ' id="pcard-coaches"', "pcard__ask", ' id="pcard-stations-sources"']);
  });
});

describe("a list's head in words", () => {
  it.each([
    ["de", 1, "1 Straße mit Winterdienst im Umkreis von 1,5 km"],
    ["de", 2, "2 Straßen mit Winterdienst im Umkreis von 1,5 km"],
    ["ru", 3, "3 улицы с зимней уборкой в радиусе 1,5 km"],
    ["ru", 5, "5 улиц с зимней уборкой в радиусе 1,5 km"],
    ["pl", 22, "22 ulice z zimowym utrzymaniem w promieniu 1,5 km"],
    ["ro", 20, "20 de străzi cu deszăpezire de iarnă pe o rază de 1,5 km"],
    ["lv", 10, "10 ielu ar ziemas uzturēšanu 1,5 km rādiusā"],
  ] as const)("%s, %i", async (lang, total, head) => {
    const a = karlsruheContext();
    const winter = (a.data["kinds"] as Record<string, unknown>[]).find((k) => k["kind"] === "winter_service")!;
    Object.assign(winter, { total, radiusM: 1500 });
    expect(words(await pageOf({ roadContext: ok(a) }, lang), "#pcard-context-winter_service")).toBe(head);
  });
  it.each([
    ["de", 1, "in 1 Minute,"], ["ru", 1, "за 1 минуту,"], ["ru", 5, "за 5 минут,"], ["ru", 21, "за 21 минуту,"], ["uk", 1, "за 1 хвилину,"], ["uk", 3, "за 3 хвилини,"], ["pl", 1, "w 1 minutę,"], ["pl", 60, "w 60 minut,"],
    ["cs", 1, "za 1 minutu,"], ["sk", 1, "za 1 minútu,"], ["lt", 5, "per 5 minutes,"], ["lv", 1, "1 minūtes laikā,"], ["hr", 1, "u 1 minuti,"], ["ro", 60, "în 60 de minute,"],
  ] as const)("the time counted: %s, %i", async (lang, minutes, during) => {
    const a = hamburgTraffic();
    const c = (a.data["counts"] as Record<string, unknown>[])[0]!;
    c["countedTo"] = new Date(Date.parse(String(c["countedFrom"])) + minutes * 60_000).toISOString();
    expect(said(await pageOf({ cityTraffic: ok(a) }, lang), "pcard-city-counts")).toContain(during);
  });
  it("one vehicle, one of them heavy", async () => {
    const a = hamburgTraffic();
    Object.assign((a.data["counts"] as Record<string, unknown>[])[0]!, { vehicles: 1, heavyVehicles: 1 });
    expect(said(await pageOf({ cityTraffic: ok(a) }), "pcard-city-counts")).toContain("1 Fahrzeug in 15 Minuten, davon 1 schweres (09:30–09:45)");
  });
});

describe("every block in every language", () => {
  it.each(LIVE_LANGS)("%s: well formed, the first page open, heads in the page's words, no hole left", async (lang) => {
    const cards = { cityTraffic: ok(hamburgTraffic()), roadContext: ok(hamburgContext()), coaches: ok(coaches()) };
    const html = await pageOf(cards, lang);
    expect(wellFormed(html)).toEqual([]);
    const w = BLOCKS_COPY[lang].place.city;
    expect(said(html, "pcard-city-counts").toLocaleLowerCase(lang)).toContain(w.counts.little.toLocaleLowerCase(lang));
    expect(said(html, "pcard-context-traffic_signal")).toContain(pluralWith(lang, w.context.near.traffic_signal, 4, { n: 4, d: "500 m" }));
    expect(said(html, "pcard-coaches")).toContain(w.coaches.train);
    for (const id of ["pcard-city-traffic", "pcard-city-counts", "pcard-context-loading_zone", "pcard-context-traffic_signal", "pcard-context-signal_installation", "pcard-context-cameras", "pcard-coaches"]) {
      const b = said(html, id);
      expect(b, id).not.toMatch(/\{\w+\}|undefined|null|NaN/u);
      if (lang !== "de") expect(b, id).not.toMatch(/Verkehr\b|Hauptverkehrsstraße|stadteinwärts|Sammelstraße|laut Herausgeber/u);
      const n = rowsOf(html, id);
      expect(n.open, id).toBeGreaterThan(0);
      expect(n.open, id).toBe(Math.min(n.total, PAGE_ROWS));
    }
  });
});

describe("the site cache keeps the blocks' answers", () => {
  it("whole, less what every answer is trimmed of; a failed card as it came", () => {
    const bad = failed(503, "database-unavailable");
    const a = hamburgTraffic();
    a.meta["terms"] = "x";
    const kept = trimSiteAnswer("/v1/place-cards", { data: { cityTraffic: ok(a), coaches: bad, later: { status: 200, answer: { data: 1, links: {} } } }, meta: {} }).data as Record<string, { answer: Record<string, unknown> }>;
    expect(kept["cityTraffic"]?.answer["data"]).toEqual(a.data);
    expect(Object.keys(kept["cityTraffic"]?.answer ?? {}).sort()).toEqual(["data", "meta"]);
    expect(kept["cityTraffic"]?.answer["meta"]).not.toHaveProperty("terms");
    expect(kept["coaches"]).toEqual(bad);
    expect(kept["later"]?.answer).toHaveProperty("links");
  });
});

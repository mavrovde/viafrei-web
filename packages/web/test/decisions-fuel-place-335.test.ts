/** A place's fuel card: which stations and prices stand and in what order, what is called the cheapest, when no price may be shown, and what is asked for it. */
import { describe, expect, it } from "vitest";
import { addressText, distanceText, FUEL_CARD_NEAREST, FUEL_NONE, FUEL_STATIONS_READ, fuelFootHtml, fuelHereFromApi, fuelNoteHtml, gemeindeOf, gemeindeOfPoint, MTSK_NOTE, placeFuelError, placePointOf, priceText, readPlaceFuel, renderPlaceFuel, rulingLinesOf, stationOf, TANKERKOENIG_CREDIT, TANKERKOENIG_URL } from "../src/blocks/place-fuel.js";
import { placeFuelApiRoute } from "../src/blocks/place-fuel-route.js";
import { BLOCKS_COPY } from "../src/blocks/copy.js";
import { contextOf } from "../src/blocks/common.js";
import { FUEL_FILL_MIN_MS } from "../src/lib/fuel-refresh.js";
import type { GeoIp } from "../src/location/geoip.js";
import { cacheOf, fuelRead, NOTES, PERSON, price, refill, station, TK, type Row, type Said } from "./fixtures/fuel-decisions.js";
import { answer, credit, each, hours, links, NOON, words } from "./fixtures/motorway-decisions.js";
import { API, apiAnswer, type RefreshOutcome } from "./refresh-api.js";

/** The last digit of a price is raised, and read with the others. */
const card = (stations: readonly unknown[], o: { readonly grade?: string; readonly osm?: unknown; readonly meta?: Row; readonly stale?: boolean; readonly gradeSwitch?: boolean; readonly radiusM?: number } = {}): string =>
  renderPlaceFuel("de", { read: { ...fuelRead(stations, o.meta), stale: o.stale ?? false, osm: o.osm }, radiusM: o.radiusM ?? 5_000 }, o.grade ?? null, NOON, o.gradeSwitch === undefined ? {} : { gradeSwitch: o.gradeSwitch }).replace(/<\/?sup>/gu, "");
/** The stations of a card, each by its first word. */
const names = (html: string): string[] => each(html.slice(0, html.indexOf("<footer")), "li").map((x) => x.split(" ")[0]!);
/** The one station's line. */
const line = (o: Row): string => words(each(card([station("Aral", o)]), "li")[0]!);

/** The hours the coming API states of a station. SYNTHETIC. */
const HOURS = { openingHours: { alwaysOpen: false, times: [{ weekdays: ["monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday"], publicHolidays: true, from: "06:00", to: "22:00" }], publicHolidays: "stated", exceptions: [], text: null } };
const HOURS_SAID = "Alle Angaben Öffnungszeiten täglich, Feiertage 06:00–22:00";

describe("what an answer's row says", () => {
  it("a station of another shape, or with one price that does not hold, is none", () => {
    expect(stationOf(station("s"))).not.toBeNull();
    for (const v of [null, station("s", { id: 5 }), station("s", { distanceM: "1" }), station("s", { prices: null })]) expect(stationOf(v)).toBeNull();
    for (const p of [null, price("e95", 1), price("e5", "1"), price("e5", Infinity), price("e5", 1, { reportedAt: 5 }), price("e5", 1, { reportedAt: "x" })]) expect(stationOf(station("s", { prices: [price("e10", 1), p] }))).toBeNull();
  });
  it("only a yes is current; an unknown state; an address needs a street or a place; a page's address must be one", () => {
    const s = (o: Row) => stationOf(station("s", o));
    expect([true, "true", undefined].map((current) => s({ prices: [price("e5", 1, { current })] })?.prices[0]?.current)).toEqual([true, false, false]);
    expect([s({ openingState: 5 })?.openingState, s({})?.openingState]).toEqual(["unknown", "open"]);
    expect(s({ address: { street: "Weg" } })?.address).toEqual({ street: "Weg", number: null, postcode: null, place: null });
    expect(s({ address: { place: "Köln" } })?.address?.place).toBe("Köln");
    expect([s({ address: { number: "1", postcode: "50667" } })?.address, s({ address: "Weg" })?.address]).toEqual([null, null]);
    expect(["aral-koeln-ost", "Kein Slug!", null].map((slug) => s({ slug })?.slug)).toEqual(["aral-koeln-ost", null, null]);
  });
  it("a distance: steps of 50 m, then tenths, then whole kilometres", () => {
    expect([0, 74, 75, 949, 950, 9_949, 9_950, 25_400].map((m) => distanceText("de", m))).toEqual(["50 m", "50 m", "100 m", "950 m", "1,0 km", "9,9 km", "10 km", "25 km"]);
    expect(priceText("de", 1.8)).toBe("1,800");
  });
  it("an address by the parts it has", () => {
    const a = { street: null, number: null, postcode: null, place: null };
    expect([addressText({ street: "Weg", number: "1", postcode: "50667", place: "Köln" }), addressText({ ...a, street: "Weg" }), addressText({ ...a, place: "Köln" })]).toEqual(["Weg 1, 50667 Köln", "Weg", "Köln"]);
  });
});

describe("the ruling's line and note", () => {
  const of = (tk: unknown, meta: Row = { notes: NOTES }) => rulingLinesOf(answer(null, [credit("osm"), tk as typeof TK], { meta }).meta);
  it("the line as it is written, linked to its source", () => {
    expect(of(TK)).toBe(TK);
    expect(of({ ...TK, sourceUrl: null, termsUrl: TANKERKOENIG_URL })).not.toBeNull();
    for (const x of [{ ...TK, text: "Tankerkönig" }, { ...TK, sourceUrl: "https://example.org" }, { ...TK, sourceUrl: null }, { ...TK, family: "x" }]) expect(of(x)).toBeNull();
  });
  it("the note, among the source's own notes when it has some, else among the answer's", () => {
    const none = { condition: [], purpose: [] };
    const inPurpose = { condition: [], purpose: [MTSK_NOTE] };
    expect([of(TK, { notes: inPurpose }), of(TK, { notes: none, notesByFamily: { tankerkoenig: NOTES } }), of(TK, { notes: none, notesByFamily: { tankerkoenig: inPurpose } })]).toEqual([TK, TK, TK]);
    expect([of(TK, { notes: none }), of(TK, { notes: NOTES, notesByFamily: { tankerkoenig: none } })]).toEqual([null, null]);
  });
  it("the foot says the source's own notes, and the answer's when it names none for a source", () => {
    const foot = (meta: Row): string => fuelFootHtml("de", contextOf("de", answer(null, [TK], { meta })), TK);
    // in the source's own line, not beside it
    expect(each(foot({ notes: NOTES }), "p").filter((x) => x.includes(TANKERKOENIG_CREDIT) && x.includes(MTSK_NOTE))).toHaveLength(1);
    expect(foot({ notes: { condition: ["Anderes"], purpose: [] }, notesByFamily: { tankerkoenig: NOTES } })).toContain(MTSK_NOTE);
  });
});

describe("the card", () => {
  it("a priced station says its hours under its prices", () => {
    expect(line({ ...HOURS, openUntil: hours(4), opensAt: null })).toMatch(new RegExp(`Offen bis 16:00 ${HOURS_SAID}$`, "u"));
    expect(line({})).not.toContain("Offen");
  });
  it("no station: nothing; an answer that does not hold: its sentence and no price", () => {
    expect(card([])).toBe(FUEL_NONE);
    expect(card([station("A"), null])).toBe(placeFuelError("de"));
    expect(card([station("A")], { meta: { notes: { condition: [], purpose: [] } } })).toBe(placeFuelError("de"));
    expect(renderPlaceFuel("de", { read: fuelRead({}), radiusM: 5_000 }, null, NOON)).toBe(placeFuelError("de"));
  });
  it("older prices may have changed: said once, for a shown price, never for a closed station's", () => {
    const said = (...stations: readonly Row[]): number => card(stations).split(BLOCKS_COPY.de.refreshed.older).length - 1;
    const old = (id: string, o: Row = {}): Row => station(id, { prices: [price("e5", 1.799, { current: false })], ...o });
    expect([said(station("A")), said(old("A")), said(station("A"), old("B"), old("C")), said(station("A"), old("B", { openingState: "closed" }))]).toEqual([0, 1, 1, 0]);
  });
  it("the nearest three, then those holding a grade's lowest price, by distance", () => {
    const far = (n: number, o: Row = {}): Row => station(`S${String(n)}`, { distanceM: n * 100, ...o });
    const cheap = { prices: [price("e10", 1.5)] };
    expect(FUEL_CARD_NEAREST).toBe(3);
    expect(names(card([far(6, cheap), far(5), far(4), far(3), far(2), far(1)]))).toEqual(["S1", "S2", "S3", "S6"]);
    // a price that is no longer current, or a closed station's, is no lowest one
    expect(names(card([far(1), far(2), far(3), far(4, { prices: [price("e10", 1.5, { current: false })] }), far(5, { ...cheap, openingState: "closed" })]))).toEqual(["S1", "S2", "S3"]);
    // of two as cheap, the nearer one
    expect(names(card([far(1), far(2), far(3), far(4, cheap), far(5, cheap)]))).toEqual(["S1", "S2", "S3", "S4"]);
    // no more stations are looked at than the ruling allows
    const many = Array.from({ length: FUEL_STATIONS_READ + 1 }, (_, i) => far(i + 1, i === FUEL_STATIONS_READ ? cheap : {}));
    expect(names(card(many))).toEqual(["S1", "S2", "S3"]);
  });
  it("the cheapest is said of those compared, two at least", () => {
    const [a, b] = [station("A", { prices: [price("e5", 1.8), price("diesel", 1.5)] }), station("B", { prices: [price("e5", 1.7), price("diesel", 1.6)] })];
    const note = "Je Sorte die günstigste geöffnete Tankstelle";
    const two = card([a, b]);
    expect(each(two, "td")).toEqual(["1,800 1,800 €/l", "1,500 1,500 €/l günstigste der 2 nächsten", "1,700 1,700 €/l günstigste der 2 nächsten", "1,600 1,600 €/l"]);
    expect(two).toContain(note);
    expect(each(two, "td", "fuelst__cheapest")).toHaveLength(2);
    expect(card([a])).not.toMatch(new RegExp(`günstigste der|${note}`, "u"));
  });
  it("a grade chosen: its column first, its stations first, cheapest first; closed or without it, after them", () => {
    const [e5, e10] = [(eur: number) => price("e5", eur), (eur: number) => price("e10", eur)];
    const rows = [station("Zu", { prices: [e10(1.1)], openingState: "closed" }), station("Ohne", { prices: [e5(1.8)] }), station("Teuer", { prices: [e5(1.2), e10(1.9)] }), station("Billig", { prices: [e5(1.9), e10(1.7)] })];
    const heads = (html: string): string[] => each(html, "th").slice(0, 2);
    const chosen = card(rows, { grade: "e10" });
    expect([names(chosen), heads(chosen)]).toEqual([["Billig", "Teuer", "Zu", "Ohne"], ["Super E10", "Super E5"]]);
    expect(each(chosen, "button", 'aria-pressed="true"')).toEqual(["Super E10"]);
    // one nobody here sells, or none of ours, changes nothing
    for (const grade of ["diesel", "x"]) expect([names(card(rows, { grade })), heads(card(rows, { grade }))]).toEqual([["Zu", "Ohne", "Teuer", "Billig"], ["Super E5", "Super E10"]]);
  });
  it("the grades to choose: those an open station sells, two at least, and only where the page can sort", () => {
    const both = station("A", { prices: [price("diesel", 1.5), price("e5", 1.8)] });
    expect(each(card([both]), "button")).toEqual(["Super E5", "Diesel"]);
    expect(each(card([both], { gradeSwitch: true }), "button")).toHaveLength(2);
    expect(each(card([both], { gradeSwitch: false }), "button")).toEqual([]);
    expect(each(card([station("A"), station("B", { openingState: "closed", prices: [price("e10", 1)] })]), "button")).toEqual([]);
  });
  it("the ring, and a copy kept past its life, are said", () => {
    expect(words(card([station("A")], { radiusM: 10_000 }))).toContain("im Umkreis von 10 km");
    const old = "Hier steht der zuletzt bekannte Stand mit Uhrzeit.";
    expect([words(card([station("A")], { stale: true })).includes(old), words(card([station("A")])).includes(old)]).toEqual([true, false]);
  });
});

describe("a station of the card", () => {
  const PRICES = "Preise in €/l Super E5 1,799 1,799 €/l";
  it.each<[string, Row, string]>([
    ["its brand", {}, `Aral 1,0 km aktualisiert am 27. Dezember, 11:00 Uhr ${PRICES}`],
    ["none: an independent one, by its name", { brand: null, name: "Ost" }, `Freie Tankstelle Ost 1,0 km aktualisiert am 27. Dezember, 11:00 Uhr ${PRICES}`],
    ["a name that is the brand is said once", { name: "ARAL" }, `Aral 1,0 km aktualisiert am 27. Dezember, 11:00 Uhr ${PRICES}`],
    ["closed: no price", { openingState: "closed" }, "Aral 1,0 km geschlossen"],
    ["closed until a time", { ...HOURS, openingState: "closed", openUntil: null, opensAt: hours(4) }, `Aral 1,0 km geschlossen, öffnet 16:00 ${HOURS_SAID}`],
    ["no price, and its hours", { ...HOURS, prices: [], openUntil: hours(4), opensAt: null }, `Aral 1,0 km kein aktueller Preis Offen bis 16:00 ${HOURS_SAID}`],
    ["none known", { prices: [] }, "Aral 1,0 km kein aktueller Preis"],
    ["prices of one time: said once", { prices: [price("e5", 1.799), price("e10", 1.7)] }, "Aral 1,0 km aktualisiert am 27. Dezember, 11:00 Uhr Preise in €/l Super E5 Super E10 1,799 1,799 €/l 1,700 1,700 €/l"],
    ["of two times: each its own", { prices: [price("e5", 1.799), price("e10", 1.7, { reportedAt: hours(-2) })] }, "Aral 1,0 km Preise in €/l Super E5 Super E10 1,799 1,799 €/l aktualisiert am 27. Dezember, 11:00 Uhr 1,700 1,700 €/l aktualisiert am 27. Dezember, 10:00 Uhr"],
  ])("%s", (_, o, text) => expect(line(o)).toBe(text));
  it("its address, with a search on the map; without one no map", () => {
    const html = card([station("Aral", { address: { street: "Weg", number: "1", place: "Köln" } })]);
    expect(words(html)).toContain("Aral Weg 1, Köln 1,0 km · Karte");
    expect(links(html).some((x) => x.includes("Weg%201"))).toBe(true);
    const bare = card([station("Aral")]);
    expect(bare).not.toMatch(/pcard__addr|vf-map/u);
  });
  it("a name of ours is not translated; the word for an independent one is", () => {
    const kept = (o: Row): string[] => each(card([station("Aral", o)]), "span", 'translate="no"');
    expect(kept({})).toContain("Aral");
    expect(kept({ brand: null })).not.toContain("Freie Tankstelle");
  });
  it("leads to its page when it has one", () => {
    expect(links(card([station("Aral", { slug: "aral-koeln-ost", name: "Ost" })]))[0]).toMatch(/^Aral Ost -> \/.*aral-koeln-ost$/u);
    expect(links(card([station("Aral")])).filter((x) => x.startsWith("Aral"))).toEqual([]);
  });
  it("a grade it does not sell is said to have no price", () => {
    const html = card([station("A", { prices: [price("e5", 1.8)] }), station("B", { prices: [price("e10", 1.7)] })]);
    expect(each(html, "td")).toEqual(["1,800 1,800 €/l günstigste der 2 nächsten", "– kein Preis für diese Sorte", "– kein Preis für diese Sorte", "1,700 1,700 €/l günstigste der 2 nächsten"]);
  });
});

describe("OpenStreetMap's stations", () => {
  const withOsm = (osm: unknown, credited = true): string => {
    const read = { ...answer([station("A")], credited ? [TK, credit("osm", "© OpenStreetMap, ODbL")] : [TK], { meta: { notes: NOTES } }), osm };
    const html = renderPlaceFuel("de", { read, radiusM: 5_000 }, null, NOON);
    return html.includes("pcard__osm") ? html.slice(html.indexOf('<div class="pcard__osm">')) : "";
  };
  const place = { lat: 50.9, lon: 6.9 };
  it("by name, else by its kind with its brand, or that nobody states more; its address and its point on the map, without a price", () => {
    const html = withOsm([{ name: "Frei", brand: "X", address: { street: "Weg", number: "2" }, distanceM: 400, location: place }, { brand: "Jet", distanceM: 500 }, { distanceM: 600, location: { lat: 50.9, lon: "6" } }, { distanceM: 700, location: { lat: "5", lon: 6 } }, null, { name: "ohne Weg" }]);
    expect(each(html, "li")).toEqual(["Frei Weg 2 · 400 m — Preis liegt uns noch nicht vor · Karte Alle Angaben: Frei Marke X", "Tankstelle, Jet · 500 m — Preis liegt uns noch nicht vor", "Tankstelle, nähere Angaben unbekannt · 600 m — Preis liegt uns noch nicht vor", "Tankstelle, nähere Angaben unbekannt · 700 m — Preis liegt uns noch nicht vor"]);
    expect(html).toContain("© OpenStreetMap, ODbL");
    // the prices' note is not said of them
    expect(html).not.toContain(MTSK_NOTE);
  });
  it("none without a row, a list or their credit line", () => {
    for (const x of [[], null, [{}]]) expect(withOsm(x)).toBe("");
    expect(withOsm([{ distanceM: 1 }], false)).toBe("");
  });
});

describe("what is read", () => {
  it("the inner ring; the outer one only when that holds no station", async () => {
    const at = async (near: Said, outer: Said = "error") => {
      const { cache, asked } = cacheOf((_, p) => (p["radius_m"] === 5_000 ? near : outer));
      const r = await readPlaceFuel(cache, "de", "1,2", { timeoutMs: 7 });
      return { radii: asked.map((a) => a.params["radius_m"]), opt: asked[0]?.opt, of: r?.radiusM ?? null, data: r?.read.data, stale: r?.read.stale };
    };
    const [none, one] = [fuelRead([]), fuelRead([station("A")])];
    expect(await at(one)).toEqual({ radii: [5_000], opt: { apiLang: "de", timeoutMs: 7 }, of: 5_000, data: one.data, stale: false });
    expect(await at(none, { ...one, stale: true })).toMatchObject({ radii: [5_000, 10_000], of: 10_000, data: one.data, stale: true });
    // an answer of another shape is not asked again
    expect(await at(fuelRead({}))).toMatchObject({ radii: [5_000], of: 5_000 });
    expect(await at("error")).toMatchObject({ radii: [5_000], of: null });
    expect(await at(none)).toMatchObject({ radii: [5_000, 10_000], of: null });
    expect(await at({ ...one, meta: null } as never)).toMatchObject({ of: null });
  });
  it("a place's point; no place, or none that could be read", async () => {
    const at = (said: Said, slug = "koeln") => placePointOf(cacheOf(() => said).cache, "de", slug);
    const of = (location: unknown): Said => answer({ place: { location } });
    expect(await at(of({ lat: 50.9333333, lon: 6.95 }))).toBe("50.93333,6.95000");
    expect(await at({ ...of({ lat: 1, lon: 2 }) as object, stale: true } as Said)).toBe("1.00000,2.00000");
    expect([await at("not-found"), await at(of({ lat: 1, lon: 2 }), "Kein Slug!")]).toEqual([null, null]);
    for (const x of ["error" as const, answer(null), answer({ place: null }), of(null), of({ lat: 1 }), of({ lat: "1", lon: 2 })]) expect(await at(x)).toBeUndefined();
  });
  it("the town of a point: only one it lies in, unless the nearest will do; as a visitor's or a first read when it is", async () => {
    const town = (o: Row = {}): Row => ({ gemeinde: { name: "Köln", slug: "koeln", ...o } });
    const koeln = { label: "Köln", slug: "koeln" };
    expect([gemeindeOf(town()), gemeindeOf(town({ inside: false })), gemeindeOf(town({ inside: false }), { nearest: true })]).toEqual([koeln, null, koeln]);
    for (const x of [null, {}, town({ name: null }), town({ slug: null }), town({ slug: "Kein Slug!" })]) expect(gemeindeOf(x)).toBeNull();
    const ask = async (said: Said, o: Parameters<typeof gemeindeOfPoint>[3]) => {
      const { cache, asked } = cacheOf(() => said);
      return [await gemeindeOfPoint(cache, "de", "1,2", o), asked[0]?.opt];
    };
    const near = answer(town({ inside: false }));
    expect(await ask(near, { nearest: true })).toStrictEqual([koeln, { apiLang: "de" }]);
    expect(await ask({ ...near, stale: true }, { nearest: true })).toStrictEqual([koeln, { apiLang: "de" }]);
    expect(await ask(near, { timeoutMs: 5, visitor: true, first: true })).toStrictEqual([null, { apiLang: "de", timeoutMs: 5, visitor: true, first: true }]);
    expect((await ask("error", {}))[0]).toBeNull();
  });
  it("a visitor nobody can place is in no town; another is in the town of their cell", async () => {
    const { cache, asked } = cacheOf(() => answer({ gemeinde: { name: "Köln", slug: "koeln" } }));
    expect(await fuelHereFromApi(new Headers(), "de", { cache, timeoutMs: 1, geoipFile: undefined, geo: null })).toBeNull();
    expect(asked).toEqual([]);
    const geo = { lookup: () => ({ country: "DE", lat: 50.94, lon: 6.96 }) } as unknown as GeoIp;
    const headers = new Headers({ ...PERSON, "x-forwarded-for": "203.0.113.7" });
    expect(await fuelHereFromApi(headers, "de", { cache, timeoutMs: 1, geoipFile: undefined, geo })).toEqual({ label: "Köln", slug: "koeln" });
    // a visitor's own point is nobody else's
    expect(asked.map((a) => a.opt)).toStrictEqual([{ apiLang: "de", timeoutMs: 1, visitor: true }]);
  });
});

describe("the line about newer prices", () => {
  const said = (n: Parameters<typeof fuelNoteHtml>[1]): string => words(fuelNoteHtml("de", n));
  it("none asked: none; else what became of it", () => {
    expect(fuelNoteHtml("de", null)).toBe("");
    expect(said({ state: "refreshed", at: null, queue: { position: 1 } })).toBe("Die Preise wurden eben neu abgefragt.");
    expect([said({ state: "pending", at: null }), said({ state: "pending", at: null, queue: { position: 0 } })]).toEqual(Array(2).fill("Die aktuellen Preise werden gerade abgefragt."));
  });
  it("its place in the queue and the whole minutes until it is asked, one at least", () => {
    const wait = (etaMs?: number): string => /Position (\d+) .* etwa (.*) gestellt/u.exec(said({ state: "pending", at: null, queue: { position: 1, ...(etaMs === undefined ? {} : { etaMs }) } }))?.slice(1).join(": ") ?? "";
    expect([wait(), wait(1), wait(61_000), wait(120_000)]).toEqual(["1: 60 s", "1: 60 s", "1: 2 min", "1: 2 min"]);
  });
});

describe("the fragment", () => {
  const PLACE = answer({ place: { location: { lat: 50.9, lon: 6.9 } } });
  const KEPT = [station("A", { slug: "aral-koeln-ost", prices: [price("e5", 1.8), price("e10", 1.7)] }), station("B", { prices: [price("e5", 1.9), price("e10", 1.6)] })];
  async function ask(q: string, o: { readonly fuel?: Said; readonly place?: Said; readonly refresh?: RefreshOutcome; readonly headers?: Record<string, string> } = {}) {
    const { cache, asked } = cacheOf((path) => (path.endsWith("fuel-options") ? (o.fuel ?? fuelRead(KEPT)) : (o.place ?? PLACE)));
    const refreshed: unknown[] = [];
    const { refresh } = o;
    const r = await placeFuelApiRoute(new Request(`http://site.test/fragment/place-fuel?place=koeln&lang=de${q}`, { headers: o.headers ?? PERSON }), {
      cache,
      timeoutMs: 1_000,
      now: () => NOON,
      ...(refresh === undefined ? {} : {
        refreshUrl: API,
        refreshFetch: (_url, init) => {
          refreshed.push((JSON.parse(init.body) as { readonly subject: unknown }).subject);
          return Promise.resolve(apiAnswer(init, refresh));
        },
      }),
    });
    return { status: r.status, html: await r.text(), reads: asked.length, opt: asked.map((a) => a.opt["timeoutMs"]), refreshed };
  }
  const PENDING = { state: "pending" };

  it("a person's: the prices; what cannot be read says so by its status; anyone else reads a sentence", async () => {
    expect(await ask("")).toMatchObject({ status: 200, reads: 2, opt: [1_000, 1_000] });
    expect(await ask("", { headers: {} })).toMatchObject({ status: 200, reads: 0, html: expect.stringContaining("Die Preise werden nur einer Person gezeigt") as string });
    expect([(await ask("&from=2")).status, (await ask("&lang=xx&place=")).status, (await ask("", { place: "not-found" })).status, (await ask("", { place: "error" })).status, (await ask("", { fuel: "error" })).status]).toEqual([404, 200, 404, 503, 502]);
    const { cache } = cacheOf(() => PLACE);
    expect((await placeFuelApiRoute(new Request("http://site.test/fragment/place-fuel?place=koeln", { headers: PERSON }), { cache, timeoutMs: 1 })).status).toBe(404);
  });
  it("without a clock given, the times are told against the answer's own", async () => {
    const { cache } = cacheOf((path) => (path.endsWith("fuel-options") ? fuelRead(KEPT) : PLACE));
    const r = await placeFuelApiRoute(new Request("http://site.test/fragment/place-fuel?place=koeln&lang=de", { headers: PERSON }), { cache, timeoutMs: 1 });
    expect(words(await r.text())).toContain("aktualisiert am 27. Dezember, 11:00 Uhr");
  });
  it("the grade chosen comes first", async () => {
    expect([names((await ask("&grade=e10")).html), names((await ask("")).html)]).toEqual([["B", "A"], ["A", "B"]]);
  });
  it("under a station's own page that station is no row", async () => {
    expect(names((await ask("&not=aral-koeln-ost")).html)).toEqual(["B"]);
    expect(names((await ask("&not=jet-koeln-ost")).html)).toEqual(["A", "B"]);
    expect(names((await ask("", { fuel: fuelRead([station("A", { slug: "" })]) })).html)).toEqual(["A"]);
    // rows of another shape are left to the card to judge
    for (const data of [{}, [...KEPT, null]]) expect((await ask("&not=aral-koeln-ost", { fuel: fuelRead(data) })).html).toBe(placeFuelError("de"));
  });
  it("newer prices are asked about the place, not for a page that reloads itself", async () => {
    expect((await ask("", { refresh: PENDING })).refreshed).toEqual([{ at: "pt:50.90000,6.90000", snap: true }]);
    expect(await ask("&held=1", { refresh: PENDING })).toMatchObject({ refreshed: [], html: (await ask("")).html });
  });
  it("pending: the card is asked again, at once the first time, then later and later", async () => {
    const first = (await ask("", { refresh: PENDING })).html;
    expect(refill(first)).toEqual([String(FUEL_FILL_MIN_MS), "1", "1"]);
    expect(first).toMatch(/Die aktuellen Preise werden gerade abgefragt\.<\/p><\/div>$/u);
    const third = refill((await ask("&polls=2&head=1", { refresh: PENDING })).html);
    expect(third.slice(1)).toEqual(["3", "2"]);
    expect(Number(third[0])).toBeGreaterThanOrEqual(2 * FUEL_FILL_MIN_MS);
    expect(refill((await ask("&polls=0&head=1", { refresh: PENDING })).html)).toEqual([String(FUEL_FILL_MIN_MS), "1", "1"]);
  });
  it("done: said, and not asked again; with no station there is nothing to say", async () => {
    const { html } = await ask("", { refresh: { state: "refreshed" } });
    expect([refill(html), html.includes("Die Preise wurden eben neu abgefragt.")]).toEqual([["-", "-", "-"], true]);
    expect((await ask("", { refresh: PENDING, fuel: fuelRead([]) })).html).toBe(FUEL_NONE);
    expect(TANKERKOENIG_CREDIT).toBe(TK.text);
  });
});

/** A fuel station's own page, its price block, and the example cards: what each says of a station, what is read for it, and when no price stands. */
import { afterEach, describe, expect, it, vi } from "vitest";
import { BLOCKS_COPY } from "../src/blocks/copy.js";
import { fuelStationApiRoute, fuelStationOf, renderFuelPage, resolveFuelPageFromApi } from "../src/blocks/fuel-page.js";
import { exampleFuelRoute, pickOf, readExampleFuel, renderExampleFuel } from "../src/blocks/example-fuel.js";
import { stationOf, type FuelStation } from "../src/blocks/place-fuel.js";
import { ENERGY_ALTERNATIVES_SHOWN } from "../src/features/charging/rules.js";
import { FUEL_FILL_MIN_MS } from "../src/lib/fuel-refresh.js";
import { cacheOf, fuelRead, NOTES, PERSON, price, refill, station, TK, type Row, type Said } from "./fixtures/fuel-decisions.js";
import { answer, each, hours, links, NOON, words } from "./fixtures/motorway-decisions.js";
import { API, apiAnswer, type RefreshOutcome } from "./refresh-api.js";

const SLUG = "aral-koeln-ost";
const one = (o: Row = {}): Row => ({ id: "s", slug: SLUG, name: "Aral Ost", brand: "Aral", address: { street: "Weg", number: "1", postcode: "50667", place: "Köln" }, location: { lat: 50.9, lon: 6.9 }, aroundTheClock: false, openingState: "open", prices: [price("e5", 1.799)], sourceFamily: "tankerkoenig", ...o });
const ofOne = (o: Row) => fuelStationOf(one(o));

/** The hours the coming API states of a station. SYNTHETIC. */
const HOURS = { openingHours: { alwaysOpen: false, times: [{ weekdays: ["monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday"], publicHolidays: true, from: "06:00", to: "22:00" }], publicHolidays: "stated", exceptions: [], text: null } };
const HOURS_SAID = "Alle Angaben Öffnungszeiten täglich, Feiertage 06:00–22:00";

describe("what the answer says of the station", () => {
  it("another shape, or neither a name nor a brand, is none; without a name its brand stands", () => {
    for (const v of [null, one({ id: 5 }), one({ prices: null }), one({ name: null, brand: null })]) expect(fuelStationOf(v)).toBeNull();
    expect([ofOne({})?.name, ofOne({ name: null })?.name]).toEqual(["Aral Ost", "Aral"]);
  });
  it("only the prices that hold", () => {
    const bad = [null, price("e95", 1), price("e5", "1"), price("e5", 1, { reportedAt: 5 }), price("e5", 1, { reportedAt: "x" })];
    expect(ofOne({ prices: [...bad, price("e10", 1.7)] })?.prices.map((p) => p.fuel)).toEqual(["e10"]);
  });
  it("its address by the parts that hold, its page, its hours", () => {
    expect(ofOne({})).toMatchObject({ street: "Weg 1", postcode: "50667", city: "Köln", slug: SLUG, lat: 50.9, lon: 6.9, wholeDay: false, closed: false, family: "tankerkoenig" });
    expect(ofOne({ address: { street: "Weg", postcode: "5066" }, location: null })).toMatchObject({ street: "Weg", postcode: null, city: null, lat: null, lon: null });
    expect(ofOne({ address: null, slug: "Kein Slug!" })).toMatchObject({ street: null, slug: null });
    expect([ofOne({ slug: null })?.slug, ofOne({ openingState: "closed" })?.closed]).toEqual([null, true]);
    expect([true, "true"].map((aroundTheClock) => ofOne({ aroundTheClock })?.wholeDay)).toEqual([true, false]);
  });
});

const TOWN = { name: "Köln", slug: "koeln", inside: true, sourceFamily: "town" };
const WHERE = { gemeinde: TOWN, state: { code: "05", sourceFamily: "land" }, junction: { road: "A4", number: "12", name: "Köln-Ost", distanceM: 2_000, sourceFamily: "exit" } };
const located = (o: Row = {}) => answer({ ...WHERE, ...o }, ["town", "land", "exit", "anders"]);
const siteNear = (n: number, o: Row = {}): Row => ({ id: `c${String(n)}`, slug: `laden-${String(n)}`, operator: `Lader ${String(n)}`, distanceM: n * 100, sourceFamily: "alpha", ...o });

describe("the page", () => {
  const page = (o: Row = {}, where: Said | null = null, near: ReturnType<typeof answer> | null = null): string => renderFuelPage("de", SLUG, answer(one(o), [TK, "anders"], { meta: { notes: NOTES } }), fuelStationOf(one(o))!, where === null ? null : (where as ReturnType<typeof answer>), near);
  const lead = (html: string): string => each(html, "p", "lead pagelead").join("|");

  it("its hours and address first, with the map; of a station neither is known of, nothing", () => {
    const html = page({ aroundTheClock: true });
    expect(each(html, "p", "energypage__first")).toEqual(["Karte"]);
    expect(lead(html)).toBe("Rund um die Uhr geöffnet. Adresse: Weg 1, 50667 Köln.");
    expect(each(page(), "p", "energypage__first")).toEqual(["Karte"]);
    expect(lead(page())).toBe("Adresse: Weg 1, 50667 Köln.");
    const bare = page({ address: null });
    expect([lead(bare), bare.includes("page-first")]).toEqual(["", false]);
    // no address, no way there to look up
    const open = page({ address: null, aroundTheClock: true });
    expect([lead(open), each(open, "p", "energypage__first")]).toEqual(["Rund um die Uhr geöffnet.", []]);
  });
  it("where it lies, each fact with its source's line and no other", () => {
    const html = page({}, located());
    expect(lead(html)).toBe("Adresse: Weg 1, 50667 Köln. Lage: Köln, Nordrhein-Westfalen. Nächste Anschlussstelle: A4 12 Köln-Ost (2,0 km).");
    expect(links(html).slice(0, 3)).toEqual(["Köln -> /de/place/koeln", "Nordrhein-Westfalen -> /de/state/nordrhein-westfalen", expect.stringMatching(/^A4 12 Köln-Ost -> \/de\/.*a4.*/u) as string]);
    const credited = (h: string): string[] => ["town", "land", "exit", "anders"].filter((f) => h.includes(`Amt ${f},`));
    expect(credited(html)).toEqual(["town", "land", "exit"]);
    const none = page({}, located({ gemeinde: null, state: null, junction: null }));
    expect([lead(none), credited(none)]).toEqual(["Adresse: Weg 1, 50667 Köln.", []]);
    const some = page({}, located({ gemeinde: { ...TOWN, slug: null }, state: { code: "17" }, junction: { ...WHERE.junction, number: null } }));
    expect(lead(some)).toBe("Adresse: Weg 1, 50667 Köln. Lage: Köln. Nächste Anschlussstelle: A4 Köln-Ost (2,0 km).");
    expect(links(some).some((x) => x.includes("/place/"))).toBe(false);
  });
  it("its point stands in the head when it is known", () => {
    const point = (html: string): string[] => ["lat", "lon"].map((k) => new RegExp(` data-${k}="([^"]*)"`, "u").exec(html)?.[1] ?? "-");
    expect(point(page())).toEqual(["50.90000", "6.90000"]);
    expect(point(page({ location: { lat: 50.9 } }))).toEqual(["50.90000", "-"]);
    expect(point(page({ location: { lon: 6.9 } }))).toEqual(["-", "6.90000"]);
  });
  it("the charging sites nearby, no more than so many, each credited by its own source", () => {
    const rows = [siteNear(1, { sourceFamily: "beta" }), ...Array.from({ length: ENERGY_ALTERNATIVES_SHOWN + 1 }, (_, i) => siteNear(i + 2))];
    const html = page({}, null, answer(rows, ["alpha", "gamma"]));
    expect(each(html, "ul", "energypage__near").map((x) => x.match(/Lader \d/gu))).toEqual([["Lader 2", "Lader 3", "Lader 4"]]);
    expect(["alpha", "beta", "gamma"].filter((f) => html.includes(`Amt ${f},`))).toEqual(["alpha"]);
  });
});

describe("what the page is made of", () => {
  afterEach(() => vi.unstubAllEnvs());
  type World = { readonly fuel?: Said; readonly where?: Said; readonly near?: Said; readonly timeoutMs?: number };
  async function ask(w: World = {}, slug = SLUG) {
    const { cache, asked } = cacheOf((path) => (path.includes("fuel-options") ? (w.fuel ?? fuelRead(one())) : path === "/v1/location" ? (w.where ?? located()) : path === "/v1/charging-options" ? (w.near ?? answer([siteNear(1)], ["alpha"])) : "error"));
    const a = await resolveFuelPageFromApi("de", slug, { cache, ...(w.timeoutMs === undefined ? {} : { timeoutMs: w.timeoutMs }) });
    return { kind: a.state, html: a.state === "current" ? a.head.html : "", area: a.state === "current" ? a.area : null, asked };
  }
  const inBrowser = (): void => void vi.stubEnv("WEB_FRAGMENT_KEY", "7e57".repeat(16));

  it("no station, an older address, one that could not be read", async () => {
    expect([(await ask({}, "Kein Slug!")).kind, (await ask({ fuel: "not-found" })).kind, (await ask({ fuel: fuelRead(one({ slug: "jet-koeln-ost" })) })).kind]).toEqual(["unknown", "unknown", "moved"]);
    for (const fuel of ["error" as const, fuelRead({}), { ...fuelRead(one()), meta: null } as never]) expect((await ask({ fuel })).kind).toBe("untold");
    // an answer that names no page is the page asked for, and a kept copy is one too
    expect((await ask({ fuel: fuelRead(one({ slug: null })) })).kind).toBe("current");
    expect((await ask({ fuel: { ...fuelRead(one()), stale: true } })).kind).toBe("current");
  });
  it("the station's read goes first, and the page's time is every read's", async () => {
    inBrowser();
    const times = async (w: World) => (await ask(w)).asked.map((a) => [a.path, a.opt["timeoutMs"], a.opt["first"]]);
    expect(await times({ timeoutMs: 700 })).toEqual([["/v1/fuel-options/{fuelId}", 700, true], ["/v1/charging-options", 700, undefined], ["/v1/location", 700, undefined]]);
    for (const a of (await ask()).asked) expect(a.opt).not.toHaveProperty("timeoutMs");
  });
  it("with the cards in the browser: the sites nearby are read once, the cards are headed by the station, its street and its town", async () => {
    inBrowser();
    const r = await ask({ where: located({ gemeinde: { ...TOWN, inside: false } }) });
    expect(each(r.html, "ul", "energypage__near")).toEqual(["Lader 1 100 m"]);
    expect(r.area?.kind).toBe("ok");
    const html = r.area?.kind === "ok" ? r.area.html : "";
    expect(html).toContain("Aral, Weg 1, Köln");
    // the nearest town will do for its cards
    expect(html).toContain("/de/place/koeln");
    const failed = await ask({ where: "error", near: "error" });
    expect([failed.kind, each(failed.html, "ul", "energypage__near")]).toEqual(["current", []]);
    expect(failed.area?.kind === "ok" ? failed.area.html : "").not.toContain("Köln");
  });
  it("without: the cards are read for the town in one answer, and the nearby sites come with them", async () => {
    const r = await ask({ where: located({ gemeinde: { ...TOWN, inside: false } }) });
    expect(r.asked.slice(0, 3).map((a) => a.path)).toEqual(["/v1/fuel-options/{fuelId}", "/v1/location", "/v1/place-cards"]);
    expect(r.asked[2]?.params).toMatchObject({ place: "koeln", city: "Köln" });
    // no card is asked for again by itself
    expect(r.asked).toHaveLength(3);
  });
  it("without a whole point nothing around it is read", async () => {
    for (const location of [{ lat: 50.9 }, { lon: 6.9 }]) {
      const r = await ask({ fuel: fuelRead(one({ location })) });
      expect([r.kind, r.asked.length, r.area]).toEqual(["current", 1, { kind: "none" }]);
    }
  });
});

describe("the price block", () => {
  async function ask(o: { readonly bot?: boolean; readonly q?: string; readonly fuel?: Said; readonly refresh?: RefreshOutcome; readonly clock?: boolean } = {}) {
    const { cache, asked } = cacheOf(() => o.fuel ?? fuelRead(one()));
    const refreshed: unknown[] = [];
    const { refresh } = o;
    const r = await fuelStationApiRoute(new Request(`http://site.test/fragment/fuel-station?${o.q ?? `station=${SLUG}&lang=de`}`, { headers: o.bot === true ? {} : PERSON }), {
      cache,
      timeoutMs: 1_000,
      ...(o.clock === false ? {} : { now: () => NOON }),
      ...(refresh === undefined ? {} : {
        refreshUrl: API,
        refreshFetch: (_url, init) => {
          refreshed.push((JSON.parse(init.body) as { readonly subject: unknown }).subject);
          return Promise.resolve(apiAnswer(init, refresh));
        },
      }),
    });
    return { status: r.status, html: await r.text(), asked, refreshed };
  }
  const table = (html: string): string => words(html.slice(0, Math.max(html.indexOf("<footer"), 0) || undefined));

  it("a line for each grade it sells, in the pump's order; closed or without one it says so", async () => {
    expect(table((await ask({ fuel: fuelRead(one({ prices: [price("diesel", 1.6), price("e5", 1.799)] })) })).html)).toBe("Preise in €/l Super E5 1,799 aktualisiert am 27. Dezember, 11:00 Uhr Diesel 1,600 aktualisiert am 27. Dezember, 11:00 Uhr");
    expect(table((await ask({ fuel: fuelRead(one({ prices: [] })) })).html)).toBe("kein aktueller Preis");
    expect(words((await ask({ fuel: fuelRead(one({ openingState: "closed" })) })).html)).toBe("geschlossen");
  });
  it("the hours the answer states, and what holds now", async () => {
    const open = { ...HOURS, openUntil: hours(4), opensAt: null };
    expect(table((await ask({ fuel: fuelRead(one({ ...open, prices: [] })) })).html)).toBe(`kein aktueller Preis Offen bis 16:00 ${HOURS_SAID}`);
    expect(words((await ask({ fuel: fuelRead(one({ ...open, openingState: "closed", openUntil: null, opensAt: hours(4) })) })).html)).toBe(`geschlossen, öffnet 16:00 ${HOURS_SAID}`);
  });
  it("an older price may have changed: said once under the table", async () => {
    const said = async (...current: readonly boolean[]): Promise<number> => (await ask({ fuel: fuelRead(one({ prices: current.map((c, i) => price((["e5", "e10"] as const)[i], 1.7, { current: c })) })) })).html.split(BLOCKS_COPY.de.refreshed.older).length - 1;
    expect([await said(true), await said(false), await said(false, false)]).toEqual([0, 1, 1]);
  });
  it("what is not asked right, not there or not readable says so by its status", async () => {
    // whoever asks: an address that is none has no answer
    expect(await ask({ q: "station=Kein%20Slug&lang=de", bot: true })).toMatchObject({ status: 404, asked: [] });
    expect(await ask({ bot: true })).toMatchObject({ status: 200, asked: [] });
    const status = async (o: Parameters<typeof ask>[0]) => (await ask(o)).status;
    expect([await status({ q: "station=Kein%20Slug&lang=de" }), await status({ q: `station=${SLUG}&lang=xx` }), await status({ q: "lang=de" }), await status({ fuel: "not-found" }), await status({ fuel: fuelRead(one({ slug: "jet-koeln-ost" })) })]).toEqual([404, 404, 404, 404, 404]);
    expect([await status({ fuel: "error" }), await status({ fuel: answer(one(), []) })]).toEqual([502, 502]);
  });
  it("without a clock given it is told by the server's", async () => expect(await ask({ clock: false })).toMatchObject({ status: 200, html: expect.stringContaining("1,799") as string }));
  it("newer prices are asked about its whole point; pending, the block is asked again", async () => {
    const PENDING = { state: "pending" };
    const first = await ask({ refresh: PENDING });
    expect([first.refreshed, refill(first.html)]).toEqual([[{ at: "pt:50.90000,6.90000" }], [String(FUEL_FILL_MIN_MS), "1", "1"]]);
    const third = refill((await ask({ q: `station=${SLUG}&lang=de&polls=2&head=1`, refresh: PENDING })).html);
    expect(third.slice(1)).toEqual(["3", "2"]);
    expect(Number(third[0])).toBeGreaterThanOrEqual(2 * FUEL_FILL_MIN_MS);
    expect(refill((await ask({ q: `station=${SLUG}&lang=de&polls=0&head=1`, refresh: PENDING })).html)).toEqual([String(FUEL_FILL_MIN_MS), "1", "1"]);
    const plain = (await ask()).html;
    expect(refill(plain)).toEqual(["-", "-", "-"]);
    for (const location of [{ lat: 50.9 }, { lon: 6.9 }]) expect(await ask({ fuel: fuelRead(one({ location })), refresh: PENDING })).toMatchObject({ status: 200, html: plain, refreshed: [] });
  });
});

describe("an example's answer", () => {
  const of = (...rows: readonly Row[]): FuelStation[] => rows.map((r) => stationOf(r)!);
  const e10 = (eur: number, o: Row = {}): Row => ({ prices: [price("e10", eur, o)] });
  const picked = (...rows: readonly Row[]): string | undefined => pickOf(of(...rows), "e10")?.s.id;
  it("the lowest price, of two as low the nearer station, of two as near the first", () => {
    expect(picked(station("a", e10(1.6)), station("b", e10(1.7)))).toBe("a");
    expect(picked(station("a", e10(1.7)), station("b", e10(1.6)))).toBe("b");
    expect(picked(station("a", { ...e10(1.6), distanceM: 9 }), station("b", { ...e10(1.6), distanceM: 5 }))).toBe("b");
    expect(picked(station("a", { ...e10(1.6), distanceM: 5 }), station("b", { ...e10(1.6), distanceM: 9 }))).toBe("a");
    expect(picked(station("a", e10(1.6)), station("b", e10(1.6)))).toBe("a");
    // nearer, and dearer
    expect(picked(station("a", { ...e10(1.6), distanceM: 9 }), station("b", { ...e10(1.7), distanceM: 5 }))).toBe("a");
  });
  const said = (o: Row): string => {
    const html = renderExampleFuel("de", "muenchen", fuelRead([station("Aral", { ...e10(1.659), ...o })]), NOON);
    return each(html, "p", "qa-answer__text")[0] ?? "";
  };
  it("names the station by its brand, else its name, and where it is", () => {
    expect(said({ address: { street: "Weg", place: "München" } })).toBe("1,659 €/l bei Aral, Weg, München · aktualisiert am 27. Dezember, 11:00 Uhr");
    expect(said({ brand: null, name: "Ost" })).toBe("1,659 €/l bei Ost, 1,0 km · aktualisiert am 27. Dezember, 11:00 Uhr");
    expect(said({ brand: null })).toBe("1,659 €/l bei, 1,0 km · aktualisiert am 27. Dezember, 11:00 Uhr");
    expect(said(e10(1.659, { current: false }))).toBe("1,659 €/l bei Aral, 1,0 km · aktualisiert am 27. Dezember, 11:00 Uhr. Ältere Preise können sich seitdem geändert haben.");
  });
  it("only the API's own new answer", async () => {
    const read = (s: Said) => readExampleFuel(cacheOf(() => s).cache, "de", "muenchen");
    expect(await read(fuelRead([]))).toMatchObject({ data: [], stale: false });
    for (const s of ["error" as const, { ...fuelRead([]), stale: true }, { ...fuelRead([]), meta: null } as never]) expect(await read(s)).toBeNull();
  });
  it("without the API, or without a clock given, it is an answer all the same", async () => {
    const ask = async (cache: ReturnType<typeof cacheOf>["cache"] | null): Promise<string> => (await exampleFuelRoute(new Request("http://site.test/fragment/example-fuel?ex=muenchen&lang=de", { headers: PERSON }), { cache, timeoutMs: 1 })).text();
    expect(words(await ask(null))).toBe("Gerade nicht lesbar — wir zeigen hier nichts, statt etwas Falsches.");
    expect(await ask(cacheOf(() => fuelRead([station("Aral", { ...e10(1.659), prices: [price("e10", 1.659, { reportedAt: hours(-1) })] })])).cache)).toContain("659");
  });
});

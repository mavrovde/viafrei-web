/** A motorway's fuel prices: which stations and prices stand and how, when no price may be shown at all, and when newer ones are asked for. */
import { wellFormed } from "@viafrei/design/testing";
import { describe, expect, it } from "vitest";
import type { ApiCache } from "../src/api/cache.js";
import { fuelAskAnchorOf, MOTORWAY_FUEL_MAX, motorwayFuelApiRoute, motorwayFuelStationOf, noCurrentPrice } from "../src/blocks/motorway-fuel.js";
import { BLOCKS_COPY } from "../src/blocks/copy.js";
import { MTSK_NOTE, TANKERKOENIG_CREDIT, TANKERKOENIG_URL } from "../src/blocks/place-fuel.js";
import { FUEL_FILL_MIN_MS } from "../src/lib/fuel-refresh.js";
import type { ChoiceJunction, MotorwayChoice } from "../src/lib/motorway-choice.js";
import { answer, credit, each, hours, links, NOON, words } from "./fixtures/motorway-decisions.js";
import { API, apiAnswer, type RefreshOutcome } from "./refresh-api.js";

type Row = Readonly<Record<string, unknown>>;
const price = (fuel: unknown, priceEur: unknown = 1.799, o: Row = {}): Row => ({ fuel, priceEur, reportedAt: hours(-1), current: true, ...o });
const station = (o: Row = {}): Row => ({ id: "s", slug: null, brand: "Aral", name: null, address: null, junction: null, serviceArea: null, openingState: "open", reportedClosed: false, prices: [price("e5")], ...o });
const EXITS = ["Ost", "Mitte", "West"].map((name, i) => ({ id: `x:${String(i)}`, number: String(i + 1), name, lat: 50 + i, lon: 7, km: i, order: i }));

type Reply = Row | "error";
type World = { readonly fuel?: Reply | readonly Reply[]; readonly roads?: unknown; readonly old?: boolean; readonly uncredited?: boolean; readonly meta?: unknown; /** The answer's own time, with no clock given. */ readonly writtenAt?: string; readonly refresh?: RefreshOutcome };
/** The answer to a person's (or, `bot`, another's) request, what was read for it, and what a refresh was asked about. */
async function ask(q: string, w: World = {}, bot = false) {
  const reads: string[] = [];
  const refreshed: string[] = [];
  let n = 0;
  const meta = answer(null, w.uncredited === true ? [] : [{ ...credit("tankerkoenig", TANKERKOENIG_CREDIT), sourceUrl: TANKERKOENIG_URL as never }], { meta: { generatedAt: w.writtenAt ?? hours(0), notes: { condition: [MTSK_NOTE], purpose: [] } } }).meta;
  const get = (path: string, params: Readonly<Record<string, string>>): Promise<unknown> => {
    const fuel = path.endsWith("fuel-options");
    reads.push(fuel ? `fuel ${["from_exit", "to_exit"].filter((k) => k in params).map((k) => String(params[k])).join("-") || "-"}` : "roads");
    const next = (): unknown => (Array.isArray(w.fuel) ? (w.fuel as readonly Reply[])[n++] : (w.fuel ?? { stations: [station()] }));
    const data: unknown = fuel ? next() : w.roads === undefined ? [{ road: "A7", exits: EXITS }] : w.roads;
    return Promise.resolve(data === "error" ? { state: "error" } : { state: w.old === true ? "stale" : "fresh", ageMs: 0, envelope: { data, meta: w.meta === undefined ? meta : w.meta } });
  };
  const headers = bot ? { "user-agent": "Googlebot/2.1" } : { "user-agent": "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 Chrome/130.0 Safari/537.36", "sec-fetch-site": "same-origin", "sec-fetch-dest": "empty", "sec-fetch-mode": "cors" };
  const outcome = w.refresh;
  const r = await motorwayFuelApiRoute(new Request(`http://site.test/fragment/motorway-fuel?${q}`, { headers }), {
    cache: { get } as unknown as ApiCache,
    timeoutMs: 1_000,
    ...(w.writtenAt === undefined ? { now: () => NOON } : {}),
    ...(outcome === undefined ? {} : {
      refreshUrl: API,
      refreshFetch: (_url, init) => {
        const { subject } = JSON.parse(init.body) as { readonly subject: { readonly at: string; readonly anchor?: boolean } };
        refreshed.push(subject.anchor === true ? subject.at : `${subject.at}, not as the road's anchor`);
        return Promise.resolve(apiAnswer(init, outcome));
      },
    }),
  });
  return { status: r.status, html: await r.text(), reads, refreshed };
}
const A7 = "road=A7&lang=de";
const list = async (...stations: readonly Row[]): Promise<string[]> => each((await ask(A7, { fuel: { stations } })).html, "li");

/** The hours the coming API states of a station. SYNTHETIC. */
const HOURS = { openingHours: { alwaysOpen: false, times: [{ weekdays: ["monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday"], publicHolidays: true, from: "06:00", to: "22:00" }], publicHolidays: "stated", exceptions: [], text: null } };
const HOURS_SAID = "Alle Angaben Öffnungszeiten täglich, Feiertage 06:00–22:00";

describe("a station of the layer", () => {
  const PRICE = "Preise in €/l Super E5 1,799 aktualisiert am 27. Dezember, 11:00 Uhr";
  it.each<[string, Row, string]>([
    ["its brand", {}, `Aral ${PRICE}`],
    ["without a brand it is an independent one", { brand: null, name: "Tank Ost" }, `Freie Tankstelle Tank Ost ${PRICE}`],
    ["a name that is the brand is said once", { name: "ARAL" }, `Aral ${PRICE}`],
    ["a name of its own beside it", { name: "Aral Ost" }, `Aral Aral Ost ${PRICE}`],
    ["neither brand nor name", { brand: null }, `Freie Tankstelle ${PRICE}`],
    ["its address", { address: { street: "Weg", number: "1", postcode: "50667", place: "Köln" } }, `Aral Weg 1, 50667 Köln ${PRICE}`],
    ["at a service area, before any junction", { serviceArea: "Rast", junction: { number: "3", name: "Ost" } }, `Aral an der Rastanlage Rast ${PRICE}`],
    ["near a junction with its number", { junction: { number: "3", name: "Ost" } }, `Aral nahe 3 Ost ${PRICE}`],
    ["near one without", { junction: { number: null, name: "Ost" } }, `Aral nahe Ost ${PRICE}`],
    ["a junction without a name is none", { junction: { number: "3", name: null } }, `Aral ${PRICE}`],
    ["closed by its hours: no price", { openingState: "closed" }, "Aral geschlossen"],
    ["closed as it reported itself", { reportedClosed: true }, "Aral geschlossen"],
    ["no price known", { prices: [] }, "Aral kein aktueller Preis"],
    ["open until a time, with its hours", { ...HOURS, openUntil: hours(4), opensAt: null }, `Aral ${PRICE} Offen bis 16:00 ${HOURS_SAID}`],
    ["closed until a time", { ...HOURS, openingState: "closed", openUntil: null, opensAt: hours(4) }, `Aral geschlossen, öffnet 16:00 ${HOURS_SAID}`],
    ["no price, and its hours", { ...HOURS, prices: [], openUntil: hours(4), opensAt: null }, `Aral kein aktueller Preis Offen bis 16:00 ${HOURS_SAID}`],
    ["hours not stated", { openingHours: null, openingState: "unknown", openUntil: null, opensAt: null }, `Aral ${PRICE}`],
    ["its prices in one order, whatever the answer's", { prices: [price("diesel", 1.599), price("e5", 1.799, { reportedAt: hours(-13) })] }, "Aral Preise in €/l Super E5 1,799 aktualisiert am 26. Dezember, 23:00 Uhr Diesel 1,599 aktualisiert am 27. Dezember, 11:00 Uhr"],
  ])("%s", async (_, o, said) => expect(await list(station(o))).toEqual([said]));

  it("older prices may have changed: said once under the list, for a shown price that is not said to be current", async () => {
    const older = BLOCKS_COPY.de.refreshed.older;
    const said = async (...stations: readonly Row[]): Promise<number> => (await ask(A7, { fuel: { stations } })).html.split(older).length - 1;
    const old = (o: Row = {}): Row => station({ prices: [price("e5", 1.799, { current: false })], ...o });
    expect(await said(station())).toBe(0);
    expect([await said(old()), await said(station(), old(), old()), await said(station({ prices: [price("e5", 1.799, { current: "yes" })] }))]).toEqual([1, 1, 1]);
    // the prices of a closed station are not shown, so nothing is said of them
    expect(await said(old({ openingState: "closed" }))).toBe(0);
  });

  it("leads to its page when it has one; a slug that is none leads nowhere", async () => {
    const to = async (slug: unknown): Promise<string[]> => links((await ask(A7, { fuel: { stations: [station({ slug })] } })).html).filter((x) => x.startsWith("Aral"));
    expect((await to("aral-koeln-ost-1"))[0]).toMatch(/^Aral -> \/.*aral-koeln-ost-1$/u);
    expect([await to("Kein Slug!"), await to(null)]).toEqual([[], []]);
  });
  it("has no line for an address or a place nobody states", async () => {
    const { html } = await ask(A7, { fuel: { stations: [station({ address: {} })] } });
    expect(html).not.toMatch(/pcard__addr|fuelst__where/u);
    expect(motorwayFuelStationOf(station({ address: {} }))?.address).toBeNull();
  });
  it("one of another shape, or with one price that does not hold, is none", () => {
    const bad = [null, station({ id: 5 }), station({ prices: null }), ...[null, price("e95"), price("e5", "1,79"), price("e5", 1, { reportedAt: 5 }), price("e5", 1, { reportedAt: "gestern" })].map((p) => station({ prices: [price("e10"), p] }))];
    for (const x of bad) expect(motorwayFuelStationOf(x)).toBeNull();
  });
});

describe("the layer", () => {
  it("at most so many stations, and how they were chosen when the answer states its window", async () => {
    const stations = Array.from({ length: MOTORWAY_FUEL_MAX + 1 }, () => station());
    const { html } = await ask(A7, { fuel: { stations, windowSeconds: 7_200 } });
    expect(each(html, "li")).toHaveLength(MOTORWAY_FUEL_MAX);
    expect(words(html)).toMatch(/^Kraftstoffpreise an der A7 Bis zu 10 Tankstellen .* einer, der älter als 2,0 h ist/u);
    expect(words((await ask(A7)).html)).not.toContain("Bis zu");
    expect(words(html)).toContain("Tankerkönig");
  });
  it("says that no station is known", async () => expect(words((await ask(A7, { fuel: { stations: [] } })).html)).toBe("Kraftstoffpreise an der A7 An diesem Abschnitt kennen wir keine Tankstelle."));
  it.each<[string, World]>([
    ["no answer", { fuel: "error" }],
    ["an answer of another shape", { fuel: {} }],
    ["one station of another shape", { fuel: { stations: [station(), {}] } }],
    ["the source's own line missing", { uncredited: true }],
    ["an answer that says nothing of itself", { meta: null }],
  ])("no price at all: %s", async (_, w) => expect(await ask(A7, w)).toMatchObject({ status: 502, html: "" }));
  it("a price's date names no year where it is the answer's own, whatever the server's clock", async () => {
    const stations = [station({ prices: [price("e5", 1.799, { reportedAt: hours(-8_761) })] })];
    expect(words((await ask(A7, { fuel: { stations }, writtenAt: hours(-8_760) })).html)).toContain("aktualisiert am 27. Dezember, 11:00 Uhr");
  });
  it("a kept copy is shown", async () => expect((await ask(A7, { old: true })).status).toBe(200));
  it("no road or language of ours: nothing; not a person's view: a sentence and no read", async () => {
    for (const q of ["lang=de", "road=X7&lang=de", "road=A7", "road=A7&lang=xx"]) expect(await ask(q)).toMatchObject({ status: 404, reads: [] });
    expect(await ask(A7, {}, true)).toMatchObject({ status: 200, reads: [], html: '<div class="motorway-fuel"><p class="motorway__note">Die Preise werden nur einer Person gezeigt, die diese Seite ansieht.</p></div>' });
  });
});

describe("the stretch it is asked for", () => {
  it.each<[string, string, string[]]>([
    ["the whole road", "", ["fuel -"]],
    ["a stretch, by the road's junctions", "&stretch=mitte-to-west", ["roads", "fuel x:1-x:2"]],
    ["a direction alone chooses no stretch", "&towards=towards-west", ["roads", "fuel -"]],
    ["one the road does not have", "&stretch=a-to-b", ["roads", "fuel -"]],
    ["what is no segment is not looked up", "&stretch=Mitte%20to&towards=-x", ["fuel -"]],
    ["nor one too long to be one", `&stretch=${"a".repeat(81)}`, ["fuel -"]],
    ["one of 80 signs is", `&stretch=${"a".repeat(80)}`, ["roads", "fuel -"]],
  ])("%s", async (_, q, reads) => expect((await ask(A7 + q)).reads).toEqual(reads));
  it("without the road's junctions a stretch has no answer", async () => {
    for (const roads of ["error", {}]) expect(await ask(`${A7}&stretch=mitte-to-west`, { roads })).toMatchObject({ status: 502, reads: ["roads"] });
  });
});

describe("whether a stretch wants newer prices", () => {
  const priced = (...current: readonly unknown[]): Row => ({ prices: current.map((c) => ({ current: c })) });
  it.each<[string, unknown, boolean]>([
    ["no station", { stations: [] }, true],
    ["none with a current price", { stations: [priced(false), priced(), { prices: null }, null, { prices: [null] }] }, true],
    ["one current price of one station is enough", { stations: [priced(), priced(false, true)] }, false],
    ["only a yes counts", { stations: [priced("true")] }, true],
    ["an answer of another shape says nothing", {}, false],
    ["nor none", null, false],
  ])("%s", (_, data, wants) => expect(noCurrentPrice(data)).toBe(wants));

  const j = (order: number): ChoiceJunction => ({ id: "", number: null, name: "", lat: 50 + order / 10, lon: 7, km: null, order });
  const on = (lo: number, hi: number): MotorwayChoice => ({ stretch: { lo, hi }, dir: null, path: "", query: {} });
  it.each<[string, readonly number[], MotorwayChoice | null, string | null]>([
    ["the junction in the road's middle", [1, 2, 6, 9], null, "pt:50.6000,7.0000"],
    ["in the stretch's", [1, 2, 6, 9], on(0, 1), "pt:50.1000,7.0000"],
    ["with the stretch's last junction in it", [1, 2, 3, 9], on(0, 2), "pt:50.2000,7.0000"],
    ["with none chosen, the road's", [1, 2, 6, 9], { stretch: null, dir: "pos", path: "", query: {} }, "pt:50.6000,7.0000"],
    ["the one just short of it", [0, 4, 7, 10], null, "pt:50.4000,7.0000"],
    ["of two as near the first", [1, 2], null, "pt:50.1000,7.0000"],
    ["none on a road without junctions", [], null, null],
  ])("it is asked about %s", (_, orders, choice, at) => expect(fuelAskAnchorOf(orders.map(j), choice)).toBe(at));
});

describe("newer prices asked for", () => {
  const OLD = { stations: [station({ prices: [price("e5", 1.799, { current: false })] })] };
  const NEW = { stations: [station({ prices: [price("e5", 1.555)] })] };
  const PENDING = { state: "pending" };
  const refill = (html: string): string[] => ["refill", "polls", "head"].map((k) => new RegExp(`data-vf-${k}="(\\d+)"`, "u").exec(html)?.[1] ?? "-");

  it("not without a door, nor while a price is current", async () => {
    expect(await ask(A7, { fuel: OLD })).toMatchObject({ status: 200, reads: ["fuel -"], refreshed: [] });
    expect(await ask(A7, { refresh: PENDING })).toMatchObject({ reads: ["fuel -"], refreshed: [] });
  });
  it("about the middle of the road or of the stretch; the prices are read again when there are newer ones", async () => {
    const r = await ask(A7, { fuel: [OLD, NEW], refresh: { state: "refreshed", settledAt: NOON.getTime() } });
    expect(r).toMatchObject({ status: 200, reads: ["fuel -", "roads", "fuel -"], refreshed: ["pt:51.0000,7.0000"] });
    expect(r.html).toMatch(/1,555.*pcard__fresh--refreshed.*<\/div>$/u);
    expect(refill(r.html)).toEqual(["-", "-", "-"]);
    expect([r.html.split("Kraftstoffpreise an der").length, r.html.split("</ul>").length]).toEqual([2, 2]);
    // the note stands inside the layer
    expect(wellFormed(r.html)).toEqual([]);
    expect(r.html).toMatch(/<\/p><\/div>$/u);
    const part = await ask(`${A7}&stretch=mitte-to-west`, { fuel: [OLD, NEW], refresh: { state: "refreshed" } });
    expect(part).toMatchObject({ reads: ["roads", "fuel x:1-x:2", "fuel x:1-x:2"], refreshed: ["pt:51.0000,7.0000"] });
    expect((await ask(`${A7}&stretch=exit-3-west`, { fuel: OLD, refresh: PENDING })).refreshed).toEqual(["pt:52.0000,7.0000"]);
  });
  it.each<[string, Reply]>([["fails", "error"], ["does not hold", {}]])("when the second read %s, the prices known before stand, and what was done is said", async (_, second) => {
    const { status, html } = await ask(A7, { fuel: [OLD, second], refresh: { state: "refreshed" } });
    expect([status, /1,799.*pcard__fresh--refreshed/u.test(html)]).toEqual([200, true]);
  });
  it("still pending: the card is asked again, at once the first time, then later and later", async () => {
    const first = await ask(A7, { fuel: OLD, refresh: PENDING });
    expect([first.reads, refill(first.html)]).toEqual([["fuel -", "roads"], [String(FUEL_FILL_MIN_MS), "1", "1"]]);
    const third = refill((await ask(`${A7}&polls=2&head=1`, { fuel: OLD, refresh: PENDING })).html);
    expect(third.slice(1)).toEqual(["3", "2"]);
    expect(Number(third[0])).toBeGreaterThanOrEqual(2 * FUEL_FILL_MIN_MS);
    expect(refill((await ask(`${A7}&polls=0&head=1`, { fuel: OLD, refresh: PENDING })).html)).toEqual([String(FUEL_FILL_MIN_MS), "1", "1"]);
  });
  it("nothing due, or nowhere to ask about: the card as it was read", async () => {
    const plain = (await ask(A7, { fuel: OLD })).html;
    expect((await ask(A7, { fuel: OLD, refresh: { state: "none_due" } })).html).toBe(plain);
    for (const roads of ["error", [{ road: "A7", exits: [] }]]) expect(await ask(A7, { fuel: OLD, roads, refresh: PENDING })).toMatchObject({ status: 200, html: plain, refreshed: [] });
  });
});

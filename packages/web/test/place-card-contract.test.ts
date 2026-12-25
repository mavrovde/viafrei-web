/**
 * The contract of a place's cards (`features/place/card.ts`): a card that stands in the register is a whole card of the
 * page, and the page, its frames and its first block need to know nothing else of it; and every registered card keeps
 * its side: only the reads it asks for, an error without credits, a "none" with them. SYNTHETIC answers.
 */
import { describe, expect, it, vi } from "vitest";
import { all, first, text } from "@viafrei/design/testing";
import type { BlockRead } from "../src/blocks/common.js";
import { BLOCKS_COPY } from "../src/blocks/copy.js";
import { readPlaceCards, readPlaceCardsBundle, type PlaceCardReads, type ReadSources } from "../src/features/place/reads.js";
import { cardList, failedView, lead, placeCard, type CardContext, type PlaceCard } from "../src/features/place/card.js";
import { placeCards } from "../src/features/place/register.js";
import { placeCardFramesHtml, renderPlaceCards } from "../src/features/place/set.js";
import { CARD_EVENT_IDS } from "../src/analytics/events.js";
import { createApiCache } from "../src/api/cache.js";
import { PLACE_CARD_NAMES, STATION_CARD_NAME } from "../src/features/place/names.js";
import { placeRefreshSeconds } from "../src/lib/card-hooks.js";
import { placePagerCards } from "../src/lib/card-more.js";
import { API_BASE, createApiMock } from "./api-mock.js";
import { setLogSink } from "../src/lib/log.js";
import { PLACE_CARD_IDS } from "../src/lib/topic-filter.js";
import { LIVE_LANGS } from "../src/site/pages.js";

const NOW = new Date("2026-12-25T09:00:00Z");
const FAILED: PlaceCardReads = { roads: null, weather: null, parking: null, lorry: null, charging: null, nearby: null, stops: null, speed: null, bays: null, neighbours: null };
const CREDIT = { family: "town_list", domain: "parking", publisher: "Stadt Musterstadt", text: "Daten: Stadt Musterstadt", licence: "CC0 1.0", licenceUrl: "https://example.org/cc0", shareAlike: false, shareAlikeOffer: null, termsUrl: null, sourceUrl: null };
const read = (data: unknown): BlockRead => ({ data, meta: { attribution: [CREDIT], notesByFamily: {}, notes: { condition: [], purpose: [] }, warnings: [], generatedAt: NOW.toISOString() } as unknown as BlockRead["meta"], heldMs: 0, stale: false });
const context = (own: Partial<CardContext> = {}): CardContext => ({ label: "Musterstadt", slug: "musterstadt", now: NOW, lang: "de", fold: true, ...own });

const FERRIES = placeCard({
  id: "ferries",
  icon: "⛴",
  refresh: "byHand",
  title: () => "Fähren",
  question: () => "Welche Fähre fährt in {place}?",
  watch: () => "Sag mir, wenn in {place} eine Fähre ausfällt.",
  asks: ["parking"],
  view: ({ parking }, c) => (parking === null ? failedView(c.lang) : { state: "rows", body: lead("Zwei Fähren") + cardList(["<li>Fähre Nord</li>", "<li>Fähre Süd</li>"], c.fold), credits: "<p>Daten: Stadt Musterstadt</p>" }),
  fresh: () => `<span class="fresh">jetzt</span>`,
  ringM: 5000,
});
const page = (reads: PlaceCardReads, card: PlaceCard, o: Partial<CardContext> = {}): string => renderPlaceCards("de", reads, context(o), [...placeCards(), card]);
const cardOf = (html: string, id: string) => first(html, `#pcard-${id}`);

describe("a new card: its module and one entry of the register", () => {
  it("stands on the page with its head, its rows, its questions, its credits and its link in the first block", () => {
    const html = page({ ...FAILED, parking: read([]) }, FERRIES);
    const card = cardOf(html, "ferries")!;
    expect(text(first(card, ".pcard__title")!)).toContain("Fähren");
    expect(text(first(card, ".pcard__at")!)).toBe("Musterstadt · 5,0 km");
    expect(first(card, ".pcard__head .fresh")).not.toBeNull();
    expect(all(card, "ul.pcard__list li").map(text)).toEqual(["Fähre Nord", "Fähre Süd"]);
    expect(all(card, ".pcard__q").map(text)).toEqual(["Welche Fähre fährt in Musterstadt?", "Sag mir, wenn in Musterstadt eine Fähre ausfällt."]);
    expect(text(first(card, "#pcard-ferries-sources")!)).toBe("Daten: Stadt Musterstadt");
    expect(text(first(html, '#page-first a[href="#pcard-ferries"]')!)).toMatch(/Fähren.*2/u);
  });
  it("failed: its error under its head, no question, no credit; absent: nothing of it anywhere", () => {
    const card = cardOf(page(FAILED, FERRIES), "ferries")!;
    expect(first(card, ".pcard__lead")).not.toBeNull();
    expect(first(card, ".pcard__ask")).toBeNull();
    expect(first(card, ".pcard__foot")).toBeNull();
    expect(page(FAILED, { ...FERRIES, view: () => null })).not.toContain("pcard-ferries");
  });
  it("what it says of itself holds without the page knowing the card", () => {
    const reads = { ...FAILED, parking: read([]) };
    expect(text(first(cardOf(page(reads, { ...FERRIES, unringed: () => true }), "ferries")!, ".pcard__at")!)).toBe("Musterstadt");
    expect(text(first(page(reads, { ...FERRIES, uncounted: true }), '#page-first a[href="#pcard-ferries"]')!)).not.toContain("2");
    // a card with nothing listed folds on a phone, but not one that says it never does
    const plain: PlaceCard = { ...FERRIES, view: () => ({ state: "none", body: lead("Keine Fähre"), credits: "" }) };
    expect(first(cardOf(page(reads, plain), "ferries")!, "details.pcard__fold")).not.toBeNull();
    expect(first(cardOf(page(reads, { ...plain, neverFolded: true }), "ferries")!, "details.pcard__fold")).toBeNull();
    expect(cardOf(page(reads, { ...plain, view: () => ({ state: "none", body: "", credits: "", attention: true, after: "<p id=\"after\"></p>" }) }), "ferries")!.attrs["class"]).toContain("pcard--attention");
  });
  it("is framed while an object's cards are read in the browser, unless it is a place's own", () => {
    const frames = (card: PlaceCard): string => placeCardFramesHtml("de", "/ask", { label: "Musterstadt" }, [...placeCards(), card]);
    expect(text(first(cardOf(frames(FERRIES), "ferries")!, ".pcard__title")!)).toContain("Fähren");
    expect(frames(FERRIES)).not.toContain("Welche Fähre");
    expect(frames({ ...FERRIES, placeOnly: true })).not.toContain("pcard-ferries");
  });
});

describe("a card that throws", () => {
  const boom = (): never => {
    throw new Error("a broken card");
  };
  const reads = { ...FAILED, parking: read([]) };
  const mark = { kind: "parking", card: "parking", state: "neutral", at: { lat: 50, lon: 7 }, anchor: "ferries-r0", titleHtml: "Fähre Nord", word: "Fähren", family: "town_list", read: read([]) } as const;
  const AT = { lat: 50, lon: 7 };
  /** The page with the broken card on it, and what was logged of it. */
  const broken = (own: Partial<PlaceCard>): { readonly html: string; readonly lines: readonly Record<string, unknown>[] } => {
    const lines: Record<string, unknown>[] = [];
    const back = setLogSink((l) => void lines.push(JSON.parse(l) as Record<string, unknown>));
    try {
      return { html: page({ ...reads, at: AT }, { ...FERRIES, ...own }), lines };
    } finally {
      back();
    }
  };
  const others = (html: string): readonly string[] => all(html, "article.pcard").map((a) => a.attrs["id"]!).filter((id) => id !== "pcard-ferries");
  const whole = page(reads, FERRIES);
  it.each([
    ["view", { view: boom }],
    ["frame", { question: boom }],
  ] as const)("in its %s: shows its error without age, question or mark, is logged by name, and every other card stands", (part, own) => {
    const { html, lines } = broken({ ...own, map: { rank: 0, marks: () => [mark] } });
    const card = cardOf(html, "ferries")!;
    expect(text(first(card, ".pcard__lead")!)).toBe(BLOCKS_COPY.de.place.error);
    for (const s of [".fresh", ".pcard__ask", ".pcard__foot", ".pcard__list"]) expect(first(card, s), s).toBeNull();
    expect(html).not.toContain("ferries-r0");
    expect(others(html)).toEqual(others(whole));
    expect(lines).toHaveLength(1);
    expect(lines[0]).toMatchObject({ level: 50, kind: "place_card_failed", key: `ferries/${part}`, err: { message: "a broken card" } });
  });
  it.each([
    ["marks", { map: { rank: 0, marks: boom } }],
    ["age", { fresh: boom }],
    ["circle", { unringed: boom }],
  ] as const)("in its %s: keeps its rows, goes without that part and is logged by name", (part, own) => {
    const { html, lines } = broken(own);
    const card = cardOf(html, "ferries")!;
    expect(all(card, "ul.pcard__list li").map(text)).toEqual(["Fähre Nord", "Fähre Süd"]);
    expect(first(card, ".fresh") === null).toBe(part === "age");
    expect(text(first(card, ".pcard__at")!), "no circle is named that may not hold").toBe(part === "circle" ? "Musterstadt" : "Musterstadt · 5,0 km");
    expect(others(html)).toEqual(others(whole));
    expect(lines.map((l) => l["key"])).toEqual([`ferries/${part}`]);
  });
  it("in its title: is called by its name wherever its title stands, keeps its rows, is logged once, and is still framed for the browser", () => {
    const { html, lines } = broken({ title: boom });
    const card = cardOf(html, "ferries")!;
    expect(text(first(card, ".pcard__title")!)).toContain("ferries");
    expect(all(card, "ul.pcard__list li")).toHaveLength(2);
    expect(text(first(html, '#page-first a[href="#pcard-ferries"]')!)).toContain("ferries");
    expect(others(html)).toEqual(others(whole));
    expect(lines.map((l) => l["key"])).toEqual(["ferries/title"]);
    // folded on a phone (nothing listed), and with its view broken too
    expect(cardOf(broken({ title: boom, view: () => ({ state: "none", body: lead("Keine Fähre"), credits: "" }) }).html, "ferries")).not.toBeNull();
    expect(broken({ title: boom, view: boom }).lines.map((l) => l["key"])).toEqual(["ferries/title", "ferries/view"]);
    const back = setLogSink(() => undefined);
    try {
      const frames = placeCardFramesHtml("de", "/ask", { label: "Musterstadt" }, [...placeCards(), { ...FERRIES, title: boom }]);
      expect(text(first(cardOf(frames, "ferries")!, ".pcard__title")!)).toContain("ferries");
    } finally {
      back();
    }
  });
  it("a card that does not throw is not logged, and its marks stand on the map", () => {
    const { html, lines } = broken({ map: { rank: 0, marks: () => [mark] } });
    expect(html).toContain("ferries-r0");
    expect(lines).toEqual([]);
  });
});

describe("every registered card", () => {
  const cards = placeCards();
  it("has a name of its own, and its words in every language", () => {
    expect(new Set(cards.map((c) => c.id)).size).toBe(cards.length);
    for (const lang of LIVE_LANGS) {
      for (const c of cards) {
        expect(c.title(lang).trim(), `${lang} ${c.id}`).not.toBe("");
        for (const q of [c.question(lang), ...(c.watch === undefined ? [] : [c.watch(lang)])]) expect(q.trim(), `${lang} ${c.id}`).not.toBe("");
      }
    }
  });
  it("whose rows the map marks has a turn of its own there: what is on the roads first, then where to park, then the stops", () => {
    const turns = cards.flatMap((c) => (c.map === undefined ? [] : [{ id: c.id, rank: c.map.rank }])).sort((a, b) => a.rank - b.rank);
    expect(turns.map((x) => x.id)).toEqual(["roads", "motorways", "parking", "lorry", "charging", "stations"]);
    expect(new Set(turns.map((x) => x.rank)).size).toBe(turns.length);
  });
  it("carries one name of the list, and every name has its card but the station page's", () => {
    expect([...cards.map((c) => c.id), STATION_CARD_NAME].sort()).toEqual([...PLACE_CARD_NAMES].sort());
  });
  it("follows from its entry into the topic filter and the usage events, by its name", () => {
    expect(PLACE_CARD_IDS).toEqual(PLACE_CARD_NAMES);
    expect(PLACE_CARD_NAMES.filter((name) => !(CARD_EVENT_IDS as readonly string[]).includes(name))).toEqual([]);
  });
  it("is refreshed at its own pace, and opened further unless it has no pages: today's cards as before, a new one as it says", () => {
    const byHand = Object.fromEntries(["lorry", "groceries", "health", "money", "food", "lodging", "garage", "police", "toilets", "neighbours", "speed"].map((id) => [id, null]));
    expect(placeRefreshSeconds()).not.toHaveProperty("fuel");
    expect(placeRefreshSeconds()).toMatchObject({ ampel: 120, stations: 60, roads: 120, motorways: 120, charging: 300, parking: 300, warnings: 300, ...byHand });
    for (const id of ["fuel", "speed"]) expect(placePagerCards()).not.toContain(id);
    expect(placePagerCards()).toEqual(expect.arrayContaining(["stations", "parking", "roads", "motorways", "lorry", "charging", "warnings", "groceries", "health", "money", "food", "lodging", "garage", "police", "toilets", "neighbours", "lifts"]));
  });
  const EMPTY: PlaceCardReads = {
    ...FAILED, roads: read({ situations: [], lamp: "green", lampReasons: [] }), parking: read([]), lorry: read([]), charging: read([]), stops: read({ stops: [] }), neighbours: read([]), weather: read({ warnings: [] }), speed: read({ official: [], osm: [] }),
    nearby: read({ junctions: [], motorways: [], needs: ["groceries", "health", "money", "food", "lodging", "garage", "police", "toilets"].map((need) => ({ need, radiusM: 5000, places: [] })) }),
  };
  it.each(cards.map((c) => [c.id, c] as const))("%s: reads only what it asks for", (_id, card) => {
    for (const reads of [FAILED, EMPTY]) {
      const asked = new Set<string>();
      const watched = new Proxy(reads, { get: (o, k) => (asked.add(String(k)), Reflect.get(o, k) as unknown) });
      card.view(watched, context());
      card.fresh?.(watched, context());
      card.unringed?.(watched, context());
      card.map?.marks(watched, context());
      asked.delete("at");
      expect([...asked].filter((k) => !(card.asks as readonly string[]).includes(k))).toEqual([]);
    }
  });
  it.each(cards.filter((c) => c.asks.length > 0).map((c) => [c.id, c] as const))("%s: failed where its read failed; an empty answer is said and credited, or is no card", (_id, card) => {
    expect(card.view(FAILED, context())?.state).toBe("failed");
    const view = card.view(EMPTY, context());
    if (["warnings", "speed"].includes(card.id)) return expect(view).toBeNull();
    expect(view).toMatchObject({ state: "none" });
    expect(view?.state === "none" ? view.credits : "").toContain("Stadt Musterstadt");
    return expect(view?.body).toContain("pcard__lead");
  });
});

describe("what is read is what the registered cards ask for", () => {
  const AT = "50.9413,6.9583";
  /** The reads made for a page of these cards alone: the operations asked one by one, and what is kept of the one request. */
  const readsOf = async (register: readonly PlaceCard[], o: { readonly placeId?: string } = {}) => {
    const m = createApiMock({});
    const cache = () => createApiCache({ baseUrl: API_BASE, fetchImpl: m.fetch, env: {} });
    const alone = await readPlaceCards(cache(), "de", AT, o, register);
    const asked = [...new Set(m.calls.map((c) => c.operationId))].sort();
    m.calls.length = 0;
    const bundled = await readPlaceCardsBundle(cache(), "de", AT, o, register);
    return { asked, alone: Object.keys(alone).sort(), bundled: Object.keys(bundled).sort(), requests: m.calls.map((c) => c.operationId) };
  };
  it("no card: the reads of the lamps and of the live answers, and in the one request the zone", async () => {
    const own = ["at", "charging", "parking", "roads", "weather"];
    expect(await readsOf([])).toEqual({ asked: ["getWeatherRisk", "listChargingOptions", "listParkingOptions", "listRoadConditions"], alone: own, bundled: [...own, "zone"], requests: ["listPlaceCards"] });
  });
  it("a new card brings the read it asks for, and no other", async () => {
    const r = await readsOf([{ ...FERRIES, asks: ["stops"] }]);
    expect(r.asked).toEqual(["getWeatherRisk", "listChargingOptions", "listParkingOptions", "listRoadConditions", "listStopBoards"]);
    expect(r.alone).toEqual(["at", "charging", "parking", "roads", "stops", "weather"]);
    expect(r.bundled).toEqual(["at", "charging", "parking", "roads", "stops", "weather", "zone"]);
  });
  it("a read that is never absent does not compile without both its ways; one that may be, does", () => {
    // @ts-expect-error the roads are always read: a row that asks nothing is none
    const none: ReadSources["roads"] = {};
    // @ts-expect-error nor is one that only the bundle answers
    const half: ReadSources["roads"] = { bundled: () => null };
    const absent: ReadSources["speedTown"] = {};
    expect([none, half, absent]).toHaveLength(3);
  });
  it("the page's cards: every read, the neighbouring towns only of a place that has an id", async () => {
    const own = ["at", "bays", "charging", "lorry", "nearby", "parking", "roads", "speed", "stops", "weather"];
    const point = await readsOf(placeCards());
    expect(point.alone).toEqual(own);
    expect(point.bundled).toEqual(expect.arrayContaining([...own, "zone"]));
    expect(point.bundled).not.toContain("neighbours");
    const place = await readsOf(placeCards(), { placeId: "koeln" });
    expect(place.alone).toEqual([...own, "neighbours"].sort());
    expect(place.bundled).toContain("neighbours");
    expect(place.asked).toContain("listNeighbouringPlaces");
  });
});

describe("the modules a card is built from", () => {
  it.each([
    ["rules", () => import("../src/features/place/rules.js")],
    ["reads", () => import("../src/features/place/reads.js")],
    ["lorry-read", () => import("../src/features/place/lorry-read.js")],
    ["speed-read", () => import("../src/features/place/speed-read.js")],
    ["lib/place-asks", () => import("../src/lib/place-asks.js")],
  ] as const)("%s loads as the first module, whatever imports it in a circle", async (_name, load) => {
    vi.resetModules();
    await expect(load()).resolves.toBeTypeOf("object");
  });
});

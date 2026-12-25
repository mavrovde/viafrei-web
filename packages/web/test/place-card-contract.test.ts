/**
 * The contract of a place's cards (`features/place/card.ts`): a card that stands in the register is a whole card of the
 * page, and the page, its frames and its first block need to know nothing else of it; and every registered card keeps
 * its side: only the reads it asks for, an error without credits, a "none" with them. SYNTHETIC answers.
 */
import { describe, expect, it } from "vitest";
import { all, first, text } from "@viafrei/design/testing";
import type { BlockRead } from "../src/blocks/common.js";
import type { PlaceCardReads } from "../src/blocks/place-cards.js";
import { cardList, failedView, lead, placeCard, type CardContext, type PlaceCard } from "../src/features/place/card.js";
import { placeCards } from "../src/features/place/register.js";
import { placeCardFramesHtml, renderPlaceCards } from "../src/features/place/set.js";
import { LIVE_LANGS } from "../src/site/pages.js";

const NOW = new Date("2026-12-25T09:00:00Z");
const FAILED: PlaceCardReads = { roads: null, weather: null, parking: null, lorry: null, charging: null, nearby: null, stops: null, speed: null, bays: null, neighbours: null };
const CREDIT = { family: "town_list", domain: "parking", publisher: "Stadt Musterstadt", text: "Daten: Stadt Musterstadt", licence: "CC0 1.0", licenceUrl: "https://example.org/cc0", shareAlike: false, shareAlikeOffer: null, termsUrl: null, sourceUrl: null };
const read = (data: unknown): BlockRead => ({ data, meta: { attribution: [CREDIT], notesByFamily: {}, notes: { condition: [], purpose: [] }, warnings: [], generatedAt: NOW.toISOString() } as unknown as BlockRead["meta"], heldMs: 0, stale: false });
const context = (own: Partial<CardContext> = {}): CardContext => ({ label: "Musterstadt", slug: "musterstadt", now: NOW, lang: "de", fold: true, ...own });

const FERRIES = placeCard({
  id: "ferries",
  icon: "⛴",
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
  it("whose rows the map marks has a turn of its own there", () => {
    const ranks = cards.flatMap((c) => c.map?.rank ?? []);
    expect(new Set(ranks).size).toBe(ranks.length);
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

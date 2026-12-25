/**
 * Every card of the around block ("In der Nähe", a place's, a charging site's, a station's, an exit's): a card is on the
 * page with its rows or with a sentence saying why it has none, never as a heading alone. Driven by every read empty
 * (`[]` / `{}`), every read unanswered (null) and every read answered with a row the card cannot use, for each card
 * the block can render (`PLACE_CARD_ORDER`), the point's block (`slug` null, as the charging, station and exit pages
 * render it) and a place's (`slug` set). The fuel card is the deferred frame: its sentences are its body.
 */
import { describe, expect, it } from "vitest";
import { all, first, text, type El } from "@viafrei/design/testing";
import type { BlockRead } from "../src/blocks/common.js";
import { renderPlaceCards } from "../src/features/place/set.js";
import type { PlaceCardReads } from "../src/features/place/reads.js";
import { exampleOf } from "./api-mock.js";
import { placeCards } from "../src/features/place/register.js";

const PLACE_CARD_ORDER = placeCards().map((card) => card.id);

const NOW = new Date("2026-12-01T18:45:00Z");
const meta = exampleOf<{ meta: BlockRead["meta"] }>("listChargingOptions").meta;
const read = (data: unknown): BlockRead => ({ data, meta: { ...meta, notesByFamily: {} }, heldMs: 0, stale: false });
const KEYS = ["roads", "weather", "parking", "lorry", "charging", "nearby", "stops", "speed", "neighbours", "zone"] as const;
const readsOf = (f: (k: (typeof KEYS)[number]) => BlockRead | null): PlaceCardReads => Object.fromEntries(KEYS.map((k) => [k, f(k)])) as unknown as PlaceCardReads;

/** A card's body: anything a person reads under the heading — a row, a sentence, the fuel frame's sentences. */
function bodyOf(card: El): { rows: number; notes: number } {
  const rows = all(card, "li").length;
  const notes = all(card, "p").filter((p) => p.attrs["hidden"] === undefined && !/\bpcard__(ask|asklabel)\b/.test(p.attrs["class"] ?? "") && !/connect-note/.test(p.attrs["class"] ?? "") && text(p).trim() !== "").length;
  return { rows, notes };
}

const CASES: readonly (readonly [string, PlaceCardReads])[] = [
  ["every read empty", readsOf((k) => read(k === "weather" || k === "zone" ? {} : []))],
  ["every read unanswered", readsOf(() => null)],
  ["every read a row the card cannot use", readsOf((k) => read(k === "weather" || k === "zone" ? { items: [{}] } : [{}]))],
];

describe("no card of the around block is a heading alone", () => {
  for (const [name, reads] of CASES) {
    for (const slug of [null, "koeln"] as const) {
      it(`${name}, ${slug === null ? "a point's block" : "a place's block"}: each card carries its rows or a sentence`, () => {
        const html = renderPlaceCards("de", reads, { label: "Köln", slug, now: NOW, ...(slug === null ? { pageSlug: "koeln" } : {}) });
        const cards = all(html, "article.pcard");
        for (const card of cards) {
          const id = card.attrs["id"] ?? "";
          const b = bodyOf(card);
          expect(b.rows + b.notes, `${id} is a heading alone`).toBeGreaterThan(0);
        }
        // the cards the block knows: none rendered under an id it does not know
        for (const card of cards) expect(PLACE_CARD_ORDER.map((c) => `pcard-${c}`)).toContain(card.attrs["id"]);
        // the fuel card is always its frame here, with the sentence a page without its script shows
        expect(text(first(html, "#pcard-fuel .pcard__fueljs") ?? { text: "" }).length).toBeGreaterThan(0);
      });
    }
  }
});

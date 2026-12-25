/**
 * The contract of a card of a place's set, and the one frame every card is printed in.
 *
 * A card ({@link PlaceCard}) says who it is, which reads it asks for and, from them, what it shows ({@link CardView}): its
 * rows, its "none" sentence or its error, and the credits of what it shows. It prints no frame and knows no other card.
 * The set (`set.ts`) prints every card of the register (`register.ts`) with {@link cardHtml}: the head with its place,
 * radius and age, the question for an assistant, the sources, the folds. So a new card is one module, its name in
 * `names.ts` and its line in the register, beside its words in the language files: `docs/development.md`, "A new card on
 * a place's page".
 */
import { esc, SECTION_ROWS } from "@viafrei/design";
import { BLOCKS_COPY, fill } from "../../blocks/copy.js";
import type { PlaceCardReads, ReadKey } from "./reads.js";
import type { PlaceMapMark } from "../../blocks/place-map.js";
import { connectNoteLineHtml } from "../../lib/connect-note.js";
import { PAGE_ROWS, pagedRows } from "../../lib/card-rows.js";
import { nameHtml } from "../../shared/html.js";
import type { Lang } from "../../site/pages.js";
import type { PlaceCardsOptions } from "./set.js";

/** What a card is told beside its reads: the page's language, its place and options, its clock. */
export type CardContext = PlaceCardsOptions & {
  readonly lang: Lang;
  /** Whether the card's own list opens with a place page's short first page (`cardList`): on a Gemeinde's own cards. */
  readonly fold: boolean;
};

/**
 * What a card shows. `rows`: entries, or blocks of its own; `none`: the read answered and holds nothing for the card, which
 * says so; `failed`: the API did not answer, or its answer does not hold. A failed card shows nothing of that read, so it
 * has no credit for it, and it asks no question; the blocks of its other reads (on the roads and the stations card) stand
 * after its sentence, each with its own credit.
 */
export type CardView =
  | {
      readonly state: "rows" | "none";
      readonly body: string;
      /** The credits of what the body shows; "" for a card without a source's data (the fuel card's frame). */
      readonly credits: string;
      /** The card asks for attention: a closure, a warning in force, a cancelled departure. */
      readonly attention?: boolean;
      /** A block of its own under the credits, with its own (the shared bikes under the stops). */
      readonly after?: string;
    }
  | { readonly state: "failed"; readonly body: string };

/** How often an open page refreshes a card by itself: as departures, as road reports or as states change (`lib/card-hooks.ts`). */
export type RefreshPace = "departures" | "roads" | "states";

export type PlaceCard = {
  /** Its name in anchors (`#pcard-<id>`) and in the language files; one of `names.ts`. */
  readonly id: string;
  readonly icon: string;
  readonly title: (lang: Lang) => string;
  /** The question a reader can put to an AI assistant, with `{place}`. */
  readonly question: (lang: Lang) => string;
  /** The second one, for a card an assistant can also watch. */
  readonly watch?: (lang: Lang) => string;
  /** The reads it asks for: they are made because a card asks (`reads.ts`), and `view` is given no other (`placeCard`). */
  readonly asks: readonly ReadKey[];
  /** What it shows; null: the page has no such card now. */
  readonly view: (reads: PlaceCardReads, c: CardContext) => CardView | null;
  /** The age in its head; absent: reference data no polled source writes. */
  readonly fresh?: (reads: PlaceCardReads, c: CardContext) => string;
  /** The circle it answers from, metres, named in its head. */
  readonly ringM?: number;
  /** Whether it now holds rows of no known distance, so that no circle may be named. */
  readonly unringed?: (reads: PlaceCardReads, c: CardContext) => boolean;
  /** The marks of its rows on the place's map; `rank`: whose marks come first where the map holds no more. */
  readonly map?: { readonly rank: number; readonly marks: (reads: PlaceCardReads, c: CardContext) => readonly PlaceMapMark[] };
  /** How a reader's open page refreshes it in place: by itself at a pace, when asked (`byHand`), or not at all, as its own script does (`never`). */
  readonly refresh: RefreshPace | "byHand" | "never";
  /** A page without a script opens no further rows of it (`?<id>=N`, `lib/card-more.ts`). */
  readonly unpaged?: true;
  /** A place's own card, none of a point's: not framed while an object's cards are read in the browser. */
  readonly placeOnly?: true;
  /** It stands open on a phone wherever it stands (the data terms of its prices). */
  readonly neverFolded?: true;
  /** Its entries are not counted in the page's jump links. */
  readonly uncounted?: true;
  /** It takes the full width where the cards stand in three columns. */
  readonly wideInThree?: true;
};

/** A card whose `view` and other parts see only the reads it says it asks for: another one does not compile. */
export function placeCard<K extends ReadKey>(
  card: Omit<PlaceCard, "asks" | "view" | "fresh" | "unringed" | "map"> & {
    readonly asks: readonly K[];
    readonly view: (reads: Pick<PlaceCardReads, K | "at">, c: CardContext) => CardView | null;
    readonly fresh?: (reads: Pick<PlaceCardReads, K>, c: CardContext) => string;
    readonly unringed?: (reads: Pick<PlaceCardReads, K>, c: CardContext) => boolean;
    readonly map?: { readonly rank: number; readonly marks: (reads: Pick<PlaceCardReads, K | "at">, c: CardContext) => readonly PlaceMapMark[] };
  },
): PlaceCard {
  return card;
}

type Words = (typeof BLOCKS_COPY)["de"]["place"];
/** A card's id, title and question by its id in the language files. */
export const cardWords = (id: keyof Words["title"]): Pick<PlaceCard, "id" | "title" | "question"> => ({
  id,
  title: (lang) => BLOCKS_COPY[lang].place.title[id],
  question: (lang) => BLOCKS_COPY[lang].place.ask.q[id],
});
/** The watch question by the card's id in the language files. */
export const watchWords = (id: keyof Words["ask"]["watch"]): Pick<PlaceCard, "watch"> => ({ watch: (lang) => BLOCKS_COPY[lang].place.ask.watch[id] });

// ---------------------------------------------------------------- what a card's body is written with

export const lead = (text: string): string => `<p class="pcard__lead">${esc(text)}</p>`;
export const note = (text: string): string => `<p class="pcard__note">${esc(text)}</p>`;

/** The view of a read that failed: the card's error sentence, and after it the blocks of its other reads. */
export const failedView = (lang: Lang, sentence: string = BLOCKS_COPY[lang].place.error, more = ""): CardView => ({ state: "failed", body: lead(sentence) + more });

/**
 * #1176, as 0.11.7's card pager wrote a place card's list (`pagedListHtml` with `first: SECTION_ROWS`): its first rows
 * stand open, the rest behind one fold in the HTML, "alle N anzeigen" counting the whole list. A list that fits stands
 * whole. A Gemeinde's cards show `SECTION_ROWS` first; a point's cards, an object's area and every second list of a card
 * show the page of every other list, `PAGE_ROWS` (owner 2026-12-22: "next pages must be fold").
 *
 * The list carries its rows, its name within the card and its first page (`LIST`); `cardHtml`, which knows the language
 * and the card, writes it (`pagedRows`).
 */
const ROW_END = "<!--/row-->";
/** The innermost list not written yet: a row may hold a list of its own. */
const LIST = /<!--pcard-list:([a-z_]+):(\d+)-->((?:(?!<!--pcard-list:)[\s\S])*?)<!--\/pcard-list-->/gu;
export const list = (rows: readonly string[], name: string, first: number = PAGE_ROWS): string => `<!--pcard-list:${name}:${String(first)}-->${rows.join(ROW_END)}<!--/pcard-list-->`;
/** A card's own list: `fold` on a Gemeinde's cards. */
export const cardList = (rows: readonly string[], fold: boolean): string => list(rows, "rows", fold ? SECTION_ROWS : PAGE_ROWS);
/** The card's lists written: the first rows, then "alle N anzeigen" over the rest (0.11.7's `pcard__rest`), its publishers named when its rows credit any. */
function rowsSplit(lang: Lang, id: string, html: string): string {
  let out = html;
  for (let before = ""; before !== out; ) {
    before = out;
    out = out.replace(LIST, (_m, name: string, first: string, rows: string) => pagedRows(lang, rows === "" ? [] : rows.split(ROW_END), '<ul class="pcard__list">', Number(first), `pcard-${id}-${name}-rest`));
  }
  return out;
}

// ---------------------------------------------------------------- the frame

/**
 * A card's question lines (#110): "Ask your AI assistant: …" in the page's language with the place's name, the watch
 * line where the card has one, and the note that the answer needs ViaFrei connected — the digest's `card()` markup.
 */
function questionsHtml(lang: Lang, card: PlaceCard, place: string): string {
  const line = (q: string, modifier: string): string =>
    `<p class="pcard__ask${modifier}"><span class="pcard__asklabel">${esc(BLOCKS_COPY[lang].place.ask.label)}:</span> <q class="pcard__q">${esc(fill(q, { place: "\u0000" })).replace("\u0000", () => nameHtml(place))}</q></p>`;
  return line(card.question(lang), "") + (card.watch === undefined ? "" : line(card.watch(lang), " pcard__ask--watch")) + connectNoteLineHtml(lang, "place");
}

/**
 * A card in its frame: the head (icon, title, 0.11.7's "Achtung" pill on a card asking for attention, then `head`: its
 * place and radius, its age), its body, its questions (#110) about `place` (null: it asks none), its credits.
 */
export function cardHtml(lang: Lang, card: PlaceCard, view: CardView, head: string, place: string | null): string {
  const { id } = card;
  const answered = view.state === "failed" ? null : view;
  const attention = answered?.attention === true;
  const questions = answered === null || place === null ? "" : questionsHtml(lang, card, place);
  const credits = answered === null || answered.credits === "" ? "" : `<footer class="pcard__foot" id="pcard-${id}-sources">${answered.credits}</footer>`;
  const pill = attention ? ` <span class="pcard__badge">${esc(BLOCKS_COPY[lang].place.badgeAttention)}</span>` : "";
  return (
    `<article class="pcard pcard--${attention ? "attention" : "info"}" id="pcard-${id}" aria-labelledby="pcard-${id}-t">` +
    `<header class="pcard__head"><h3 class="pcard__title" id="pcard-${id}-t"><span class="pcard__icon" aria-hidden="true">${card.icon}</span> ${esc(card.title(lang))}</h3>${pill}${head}</header>` +
    `${rowsSplit(lang, id, view.body + questions + credits + (answered?.after ?? ""))}</article>`
  );
}

/**
 * THE MOTORWAY CARD PAGER (#1061, as prod 0.11.7's digest paged the motorway cards: `pagedListHtml`, `foldAfter`,
 * `pageFragmentHtml`), from viafrei-api. A card's list on the road page or an exit page shows its first
 * `MOTORWAY_CARD_PAGE_SIZE` rows; the rest stay out of the first HTML, behind the pager's fold
 * (`details.pcard__more.pager`, "Nächste 12 (13–24 von N)"). Opening it asks `/fragment/more` for the next rows, which the
 * site reads from the same API answers the page is written from (`motorwayMoreRoute`), and the next fold inside them,
 * chained, until "Ende der Liste (N Einträge)". Without a script the fold's body holds a `rel="nofollow"` link to the
 * page with `?<card>=N`, which renders that card's first N pages in place (a variant: noindex, the bare page its
 * canonical).
 *
 * The page, the fragments and the no-script pages cut one list by one rule: the card's rows as the page's full render
 * writes them (`cardRowsOf`), sliced by `MOTORWAY_CARD_PAGE_SIZE`, so there is no duplicate and no gap. A step asked for
 * a list whose length changed since the page was written answers 409: the pager's script says the list was refreshed
 * and reloads the page.
 */
import { esc } from "@viafrei/design";
import type { Lang } from "../site/pages.js";
import { lineHtml, markedRows, PAGE_ROWS, PHONE_ROWS, phonePage, rowsFold, showAllText, unmarkedRow } from "../lib/card-rows.js";
import { SETTINGS } from "../lib/settings.js";
import { MOTORWAY_FILTER_KINDS, type MotorwayFilterKind } from "../lib/motorway-filter.js";
import { BLOCKS_COPY, fill } from "./copy.js";

/** Rows a card holds in the page before its fold asks for more, and rows a step of the fold loads (`WEB_MOTORWAY_CARD_PAGE_SIZE`); in view are the first `PAGE_ROWS` of them. */
export const MOTORWAY_CARD_PAGE_SIZE = SETTINGS.motorwayCardPageSize;
/** The pager's route (`/fragment/more`, the one the stop's departures fold asks too). */
const MORE_ROUTE = "/fragment/more";

/** Where a card's fold asks its next rows: the page's language, road and exit (null on the road's page). */
export type CardPaging = {
  readonly lang: Lang;
  readonly road: string;
  readonly exit: string | null;
  /** A no-script `?<card>=N`: that card opened to its first N pages. */
  readonly open: { readonly kind: MotorwayFilterKind; readonly pages: number } | null;
};

/** A no-script pager key on a page's address (`?<card>=N`, the first such key, N 2..99), or null. */
export function cardOpenOf(params: URLSearchParams): CardPaging["open"] {
  for (const kind of MOTORWAY_FILTER_KINDS) {
    const v = params.get(kind) ?? "";
    if (/^(?:[2-9]|[1-9][0-9])$/u.test(v)) return { kind, pages: Number(v) };
  }
  return null;
}

/** The card's list: where it stands in the card (its first `<ul>` to the end of the fold that holds its rest), its class, its rows. */
type CardList = { readonly start: number; readonly end: number; readonly cls: string; readonly rows: readonly string[] };

const LIST_OPEN = /<ul class="(pcard__list motorway__list[^"]*)"(?: id="[^"]*")?>/u;
const REST_OPEN = '<details class="pcard__more mwk__more">';

/** The index just past the element of `tag` opening at `at`: its matching close, nested ones counted. */
function closeOf(html: string, at: number, tag: string): number {
  const re = new RegExp(`<(/?)${tag}\\b[^>]*>`, "gu");
  re.lastIndex = at;
  let depth = 0;
  for (let m = re.exec(html); m !== null; m = re.exec(html)) {
    depth += m[1] === "/" ? -1 : 1;
    if (depth === 0) return m.index + m[0].length;
  }
  throw new Error(`an unclosed <${tag}> in a motorway card`);
}

/** The `<li>` items directly inside `html[from, to)`. */
function itemsOf(html: string, from: number, to: number): string[] {
  const out: string[] = [];
  const re = /<li\b[^>]*>/gu;
  re.lastIndex = from;
  for (let m = re.exec(html); m !== null && m.index < to; m = re.exec(html)) {
    const end = closeOf(html, m.index, "li");
    out.push(html.slice(m.index, end));
    re.lastIndex = end;
  }
  return out;
}

/**
 * A card's list (its first `ul.pcard__list.motorway__list`) and, when the list's rest stands right after it in the
 * in-place fold (`listMore`), that fold's rows after it: null for a card with no list.
 */
export function cardListOf(card: string): CardList | null {
  const m = LIST_OPEN.exec(card);
  if (m === null) return null;
  const start = m.index;
  let end = closeOf(card, start, "ul");
  const rows = itemsOf(card, start, end);
  if (card.startsWith(REST_OPEN, end)) {
    const restEnd = closeOf(card, end, "details");
    const inner = LIST_OPEN.exec(card.slice(end, restEnd));
    if (inner !== null) {
      const at = end + inner.index;
      rows.push(...itemsOf(card, at, closeOf(card, at, "ul")));
    }
    end = restEnd;
  }
  return { start, end, cls: m[1]!, rows: rows.map(unmarkedRow) };
}

const CARD_KIND = /^<section class="pcard mwk[^"]*" id="mwk-([a-z]+)"/u;

/** The rows of the card of `kind` in a page's HTML (its full render), or null when the page holds no such card or list. */
export function cardRowsOf(page: string, kind: MotorwayFilterKind): CardList | null {
  const at = page.search(new RegExp(`<section class="pcard mwk[^"]*" id="mwk-${kind}"`, "u"));
  if (at < 0) return null;
  return cardListOf(page.slice(at, closeOf(page, at, "section")));
}

/** The fold's step address: the card's next rows from `from`, for a list of `n` rows. */
const cardMoreOf = (p: Pick<CardPaging, "lang" | "road" | "exit">, kind: MotorwayFilterKind, from: number, n: number): string =>
  `${MORE_ROUTE}?card=${kind}&lang=${p.lang}&road=${encodeURIComponent(p.road)}${p.exit === null ? "" : `&exit=${encodeURIComponent(p.exit)}`}&n=${String(n)}&from=${String(from)}`;

/** The first row a phone's line opens, whose page of `phone` rows (0: the desktop's) is shorter than the `inView` rows; null: the line's own. */
const phoneNext = (phone: number, inView: number): number | null => (phone > 0 && phone < inView ? phone + 1 : null);

/** "Next k (a–b of n)"; `ph`: the first row it opens on a phone, whose own first page is shorter, when that differs (only one of the two is laid out). */
function nextWords(lang: Lang, from: number, to: number, total: number, ph: number | null): string {
  const words = (a: number): string => esc(fill(BLOCKS_COPY[lang].pager.listNext, { k: to - a + 1, a, b: to, n: total }));
  return ph === null ? words(from) : `<span class="pcard__wideonly">${words(from)}</span><span class="pcard__phonly">${words(ph)}</span>`;
}

/**
 * The fold after `shown` rows of `total` (the digest's `foldAfter`): the next step's summary and its no-script link; or,
 * when the list went past one page, its end line; or nothing for a list that fits one page.
 * `inView`: the rows of them the page shows; `hidden`: the HTML of the others, whose publishers the line names; `phone`: the rows a phone shows (0: `inView`).
 */
export function foldAfter(p: Pick<CardPaging, "lang" | "road" | "exit">, kind: MotorwayFilterKind, shown: number, total: number, size: number = MOTORWAY_CARD_PAGE_SIZE, inView: number = shown, hidden = "", phone = 0): string {
  const c = BLOCKS_COPY[p.lang].pager;
  if (shown >= total) return total > size ? `<p class="pcard__note pager__end">${esc(fill(c.listEnd, { n: total }))}</p>` : "";
  const a = shown + 1;
  const b = Math.min(total, shown + size);
  // the rows of the page that stand kept for this line (`pageCard`) open with the step's
  const from = inView + 1;
  const k = b - from + 1;
  // the page that holds row `a`, which the no-script link opens the card to
  const page = Math.floor(shown / size) + 1;
  const ph = phoneNext(phone, inView);
  const cls = from === a ? "pcard__more pager" : "pcard__more pcard__more--rows pager";
  return (
    `<details class="${cls}" data-more="${esc(cardMoreOf(p, kind, a, total))}" data-loaded="${esc(fill(c.listLoaded, { k }))}"${ph === null ? "" : ` data-loaded-ph="${esc(fill(c.listLoaded, { k: b - ph + 1 }))}"`} data-refreshed="${esc(c.refreshed)}" data-failed="${esc(c.failed)}">` +
    `<summary class="pcard__moresum">${lineHtml(p.lang, nextWords(p.lang, from, b, total, ph), hidden)}</summary>` +
    `<div class="pcard__morebody"><a href="?${kind}=${String(page)}" rel="nofollow">${esc(fill(c.listShow, { a, b }))}</a></div></details>`
  );
}

/** The `?<card>=N` that opens a card to its whole list: the most pages the key names (`cardOpenOf`, 99). */
const WHOLE_LIST_PAGES = 99;
/** The class of a card cut by the page's one conditions read (`wholeListLink` under its rows; no fold of its own). */
export const CUT_CARD_CLASS = "mwk--cut";
const CUT_CARD = new RegExp(`^<section class="pcard mwk[^"]*\\b${CUT_CARD_CLASS}\\b`, "u");

/**
 * The link under a card the page's one conditions read cut (web 0.12.11, the station board's way): the card's page with
 * `?<card>=99`, which reads the whole list and opens that card to it, its count then the rows it lists; nofollow, as the
 * fold's no-script link.
 */
export function wholeListLink(lang: Lang, kind: MotorwayFilterKind): string {
  return `<p class="pcard__note mwk__all"><a href="?${kind}=${String(WHOLE_LIST_PAGES)}" rel="nofollow">${esc(BLOCKS_COPY[lang].pager.listAll)}</a></p>`;
}

/** The card's whole count, from its head. */
const CARD_COUNT = /<data class="mwk__n" value="(\d+)">/u;
/** The row that says where the visitor stands (`motorway-you.ts`). */
const YOU_ROW = /^<li class="mwk__you[^"]*"/u;

/**
 * One card with its list paged: its first page (or the pages a `?<card>=N` opened) and the fold. Of the first page the
 * first `PAGE_ROWS` rows are in view and the others stand in the list, in the HTML for every reader, until the line is
 * opened (`.pcard__rest`, no script; owner 2026-12-22). A card cut by the one read (`CUT_CARD_CLASS`), and every card of
 * a page with no steps (`size` Infinity: a stretch, a position), holds all its rows and folds the same way with no
 * request; a list around the visitor's position keeps in view the page after it and as many rows before it.
 */
export function pageCard(card: string, p: CardPaging, size: number = MOTORWAY_CARD_PAGE_SIZE): string {
  const named = CARD_KIND.exec(card)?.[1];
  const kind = MOTORWAY_FILTER_KINDS.find((k) => k === named);
  if (kind === undefined) return card;
  const list = cardListOf(card);
  if (list === null) return card;
  const step = CUT_CARD.test(card) ? Infinity : size;
  const total = list.rows.length;
  const pages = p.open?.kind === kind ? p.open.pages : 1;
  const shown = Math.min(total, step * pages);
  const rows = list.rows.slice(0, shown);
  // opened to its pages by the address: every row of them in view
  if (p.open?.kind === kind) return `${card.slice(0, list.start)}<ul class="${list.cls}">${rows.join("")}</ul>${foldAfter(p, kind, shown, total, step)}${card.slice(list.end)}`;
  const at = rows.findIndex((r) => YOU_ROW.test(r));
  const from = Math.max(0, at - PAGE_ROWS);
  const to = Math.min(shown, at + 1 + PAGE_ROWS);
  const id = `mwk-${kind}-rows`;
  // a cut card's line counts the rows it opens of the whole, not "all": the link under it reads the others (no count: no number, above none)
  const whole = Number(CARD_COUNT.exec(card)?.[1]);
  const label = at < 0 && whole > total ? nextWords(p.lang, to + 1, total, whole, phoneNext(PHONE_ROWS, to)) : showAllText(p.lang, total);
  if (to - from === total) {
    // one page on a desktop: at most a phone's own line
    const page = phonePage(p.lang, rows, false);
    return page.fold === "" ? card : `${card.slice(0, list.start)}<ul class="${list.cls}" id="${id}">${page.rows}</ul>${page.fold}${card.slice(list.end)}`;
  }
  const parts = at < 0 ? [markedRows(rows, to)] : [markedRows(rows.slice(0, from), 0, 0), { rows: rows.slice(from, to).join(""), hidden: "" }, markedRows(rows.slice(to), 0, 0)];
  const all = (k: "rows" | "hidden"): string => parts.map((x) => x[k]).join("");
  const fold = shown < total ? foldAfter(p, kind, shown, total, step, to, all("hidden"), at < 0 ? PHONE_ROWS : 0) : rowsFold(p.lang, total, id, to - from, lineHtml(p.lang, label, all("hidden")));
  return `${card.slice(0, list.start)}<ul class="${list.cls}" id="${id}">${all("rows")}</ul>${fold}${card.slice(list.end)}`;
}

/** A step of the fold: rows `from`..`from + size - 1` of the list, then the next fold or the end line ("" past the end). */
export function cardStepHtml(p: Pick<CardPaging, "lang" | "road" | "exit">, kind: MotorwayFilterKind, list: CardList, from: number, size: number = MOTORWAY_CARD_PAGE_SIZE): string {
  const page = list.rows.slice(from - 1, from - 1 + size);
  if (page.length === 0) return "";
  return `<ul class="${list.cls}">${page.join("")}</ul>${foldAfter(p, kind, from - 1 + page.length, list.rows.length, size)}`;
}

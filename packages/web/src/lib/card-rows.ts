/**
 * The owner's rule of 2026-12-22 ("the card should show first page of data anyway, next pages must be fold"): a card with
 * rows shows its first page at every width without a click; only the rows after it wait behind a fold of their own. A
 * card without rows (a sentence, a figure, a rule) may stand folded whole. Every place that folds a card asks this.
 */

import { esc, foldSummaryHtml, liftCredits, PAGE_HEAD_COPY, unruledCredit } from "@viafrei/design";
import type { Lang } from "../site/pages.js";
import { SETTINGS } from "./settings.js";

/** Whether a card's HTML lists rows: a list item or a table row. Credit lines are paragraphs, so they are never one. */
export const hasRows = (html: string): boolean => /<(?:li|tr)[\s>]/u.test(html);

/** The same test in a selector of the desk's configuration (`lib/desk.ts`): the sections without a row. */
export const WITHOUT_ROWS = ":not(:has(li, tr))";

/** The first page of a list, on every page: `WEB_FOLD_CARD_ROWS`. */
export const PAGE_ROWS = SETTINGS.foldCardRows;
/** The first page of a card's list on a phone (`WEB_FOLD_CARD_ROWS_PHONE`; 0: the desktop's). */
export const PHONE_ROWS = SETTINGS.foldCardRowsPhone;

const withClass = (row: string, cls: string): string => row.replace(/^<(li|tr)\b([^>]*)>/u, (_m, tag: string, attrs: string) => (/ class="/u.test(attrs) ? `<${tag}${attrs.replace(' class="', () => ` class="${cls} `)}>` : `<${tag}${attrs} class="${cls}">`));
/** A row as its writer wrote it, without the marks of a page (`pcard__rest`, `pcard__ph`). */
export const unmarkedRow = (row: string): string => row.replace(/^(<(?:li|tr)\b[^>]*?) class="(?:pcard__rest|pcard__ph)(?: ([^"]*))?"/u, (_m, tag: string, own: string | undefined) => (own === undefined ? tag : `${tag} class="${own}"`));
/** The words of a line that opens `hidden` rows: with the publishers their credit lines name, when they carry any (FS3). */
export const lineHtml = (lang: Lang, label: string, hidden: string): string => (/class="credit[\s"]/u.test(hidden) ? foldSummaryHtml(lang, label, hidden) : label);
/** The rows a phone keeps for the list's line (`.pcard__ph`): those of the first page after its first `phone`. 0 marks none. */
const phoneMarked = (rows: readonly string[], phone: number): readonly string[] => (phone < 1 ? rows : rows.map((r, i) => (i < phone ? r : withClass(r, "pcard__ph"))));
/** Rows kept for a line, without the credit lines that never fold (FS8), which stand after the line (`lifted`). */
function kept(rows: readonly string[]): { readonly rows: readonly string[]; readonly lifted: string } {
  const parts = rows.map((r) => liftCredits(r, unruledCredit));
  return { rows: parts.map((p) => p.rest), lifted: parts.map((p) => p.lifted).join("") };
}
/** A phone's own line, after a list that is one page on a desktop and longer than a phone's: shown on a phone alone. */
const phoneLine = (label: string): string => `<details class="pcard__more pcard__more--ph"><summary class="pcard__moresum">${label}</summary></details>`;
/** A list's first page as a phone takes it. */
export type PhonePage = {
  readonly rows: string;
  /** The rows only a phone keeps, for the words of the line that opens them (`lineHtml`). */
  readonly hidden: string;
  /** To stand right after the list: the phone's own line when no other follows (`more`), with what never folds. */
  readonly fold: string;
  /** With another line after the list: what stands after that line. */
  readonly lifted: string;
};
export function phonePage(lang: Lang, rows: readonly string[], more: boolean, phone: number = PHONE_ROWS): PhonePage {
  const later = phone < 1 ? [] : rows.slice(phone);
  if (later.length === 0) return { rows: rows.join(""), hidden: "", fold: "", lifted: "" };
  const k = kept(later);
  const hidden = later.join("");
  const line = phoneLine(lineHtml(lang, showAllText(lang, rows.length), hidden));
  return { rows: phoneMarked([...rows.slice(0, phone), ...k.rows], phone).join(""), hidden, fold: more ? "" : line + k.lifted, lifted: more ? k.lifted : "" };
}
/** One list, its rows after the first page kept for the line right after it (`rowsFold`), a phone's as `phonePage`; `hidden` and `lifted` as there, for both. */
export function markedRows(rows: readonly string[], first: number = PAGE_ROWS, phone: number = PHONE_ROWS): { readonly rows: string; readonly hidden: string; readonly lifted: string } {
  const at = phone < 1 ? first : Math.min(phone, first);
  const later = rows.slice(at);
  const k = kept(later);
  const all = [...rows.slice(0, at), ...k.rows];
  return { rows: phoneMarked(all.slice(0, first), phone).join("") + all.slice(first).map((r) => withClass(r, "pcard__rest")).join(""), hidden: later.join(""), lifted: k.lifted };
}
/** "show all N": the one line every next page stands behind. */
export const showAllText = (lang: Lang, n: number): string => esc(PAGE_HEAD_COPY[lang].showAll.replace("{n}", () => String(n)));

/**
 * A list with its next pages folded: the first `first` rows in view, every other row behind "show all N", a `<details>`
 * that opens with no script. `open` is the list's own opening tag. Rows that carry their credit line fold with it, and
 * the line that opens them names its publishers (FS1, FS3). A list of one page stands whole.
 * A credit line of a licence the ruling did not read never folds, not even with its row (FS8, as `foldWhole`): it stands
 * right after the fold.
 * `restId` names the later rows, on a card that is refreshed in place: the refresh knows an opened fold by it (`openFolds`,
 * `lib/card-refresh.ts`), else by its place among the card's folds. `phone`: a phone's own first page (0: the same).
 */
export function pagedRows(lang: Lang, rows: readonly string[], open: string, first: number = PAGE_ROWS, restId?: string, phone: number = PHONE_ROWS): string {
  const close = open.startsWith("<ol") ? "</ol>" : "</ul>";
  const page = phonePage(lang, rows.slice(0, first), rows.length > first, phone);
  if (rows.length <= first) return `${open}${page.rows}${close}${page.fold}`;
  const rest = rows.slice(first).join("");
  const folded = liftCredits(rest, unruledCredit);
  const label = showAllText(lang, rows.length);
  // on a phone the line opens the first page's later rows too: it names their publishers as well
  const summary = lineHtml(lang, label, page.hidden + rest);
  const again = open.startsWith("<ol") ? open.replace("<ol", () => `<ol start="${String(first + 1)}"`) : open;
  const named = restId === undefined ? again : again.replace(/^<[ou]l/u, (t) => `${t} id="${esc(restId)}"`);
  const controls = restId === undefined ? "" : ` aria-controls="${esc(restId)}"`;
  return `${open}${page.rows}${close}<details class="pcard__more pcard__rest"><summary class="pcard__moresum"${controls}>${summary}</summary><div class="pcard__morebody">${named}${folded.rest}${close}</div></details>${page.lifted}${folded.lifted}`;
}

/** The mark of a row after a list's first page, or after a phone's (`phone`; 0: the same), in a list that stays one list (`rowsFold`). */
export const restClass = (i: number, first: number = PAGE_ROWS, phone: number = PHONE_ROWS): string | undefined => (i >= first ? "pcard__rest" : phone > 0 && i >= phone ? "pcard__ph" : undefined);
/** The same as an attribute. */
export const restRow = (i: number): string => (restClass(i) === undefined ? "" : ` class="${restClass(i)!}"`);
/**
 * The line that shows a list's later rows (`restRow`) or a table's second body: right after the list or the table's box, so
 * the list stays one list, with its columns and numbers; the stylesheet's `.pcard__more--rows` rule shows them, no script,
 * and also while the address names a row of the list (`#…`). A list of one page has none, or a phone's own when it is longer
 * than a phone's page.
 * `label`: the line's own words, as HTML.
 */
export const rowsFold = (lang: Lang, n: number, id: string, first: number = PAGE_ROWS, label: string = showAllText(lang, n), phone: number = PHONE_ROWS): string =>
  n <= first ? (phone > 0 && n > phone ? phoneLine(label) : "") : `<details class="pcard__more pcard__more--rows"><summary class="pcard__moresum" aria-controls="${esc(id)}">${label}</summary></details>`;

/**
 * A table's body with its next pages folded: the rows after the first page stand in a second body of the same table, so
 * the columns keep their widths; `fold` is the line that shows them, to stand right after the table's box (the
 * stylesheet's `.pcard__more--rows` rule reads the `<details>` alone, no script). `id` names the second body.
 */
export function pagedBody(lang: Lang, rows: readonly string[], id: string, first: number = PAGE_ROWS, phone: number = PHONE_ROWS): { readonly body: string; readonly fold: string } {
  const page = phoneMarked(rows.slice(0, first), phone).join("");
  const fold = rowsFold(lang, rows.length, id, first, showAllText(lang, rows.length), phone);
  if (rows.length <= first) return { body: `<tbody>${page}</tbody>`, fold };
  return {
    body: `<tbody>${page}</tbody><tbody class="pcard__rest" id="${esc(id)}">${rows.slice(first).join("")}</tbody>`,
    fold,
  };
}

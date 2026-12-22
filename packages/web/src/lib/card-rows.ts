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

/** The first page of a list on any page but a motorway's cards (`MOTORWAY_CARD_PAGE_SIZE`): `WEB_FOLD_CARD_ROWS`. */
export const PAGE_ROWS = SETTINGS.foldCardRows;
/** "show all N": the one line every next page stands behind. */
export const showAllText = (lang: Lang, n: number): string => esc(PAGE_HEAD_COPY[lang].showAll.replace("{n}", () => String(n)));

/**
 * A list with its next pages folded: the first `first` rows in view, every other row behind "show all N", a `<details>`
 * that opens with no script. `open` is the list's own opening tag. Rows that carry their credit line fold with it, and
 * the line that opens them names its publishers (FS1, FS3). A list of one page stands whole.
 * A credit line of a licence the ruling did not read never folds, not even with its row (FS8, as `foldWhole`): it stands
 * right after the fold.
 * `restId` names the later rows, on a card that is refreshed in place: the refresh knows an opened fold by it (`openFolds`,
 * `lib/card-refresh.ts`), else by its place among the card's folds.
 */
export function pagedRows(lang: Lang, rows: readonly string[], open: string, first: number = PAGE_ROWS, restId?: string): string {
  const close = open.startsWith("<ol") ? "</ol>" : "</ul>";
  if (rows.length <= first) return `${open}${rows.join("")}${close}`;
  const rest = rows.slice(first).join("");
  const folded = liftCredits(rest, unruledCredit);
  const label = showAllText(lang, rows.length);
  const summary = /class="credit[\s"]/u.test(rest) ? foldSummaryHtml(lang, label, rest) : label;
  const again = open.startsWith("<ol") ? open.replace("<ol", () => `<ol start="${String(first + 1)}"`) : open;
  const named = restId === undefined ? again : again.replace(/^<[ou]l/u, (t) => `${t} id="${esc(restId)}"`);
  const controls = restId === undefined ? "" : ` aria-controls="${esc(restId)}"`;
  return `${open}${rows.slice(0, first).join("")}${close}<details class="pcard__more pcard__rest"><summary class="pcard__moresum"${controls}>${summary}</summary><div class="pcard__morebody">${named}${folded.rest}${close}</div></details>${folded.lifted}`;
}

/** The mark of a row after a list's first page, in a list that stays one list (`rowsFold`). */
export const restRow = (i: number, first: number = PAGE_ROWS): string => (i < first ? "" : ' class="pcard__rest"');
/**
 * The line that shows a list's later rows (`restRow`) or a table's second body: right after the list or the table's box, so
 * the list stays one list, with its columns and numbers; the stylesheet's `.pcard__more--rows` rule shows them, no script,
 * and also while the address names a row of the list (`#…`). "" for a list of one page.
 */
export const rowsFold = (lang: Lang, n: number, id: string, first: number = PAGE_ROWS): string =>
  n <= first ? "" : `<details class="pcard__more pcard__more--rows"><summary class="pcard__moresum" aria-controls="${esc(id)}">${showAllText(lang, n)}</summary></details>`;

/**
 * A table's body with its next pages folded: the rows after the first page stand in a second body of the same table, so
 * the columns keep their widths; `fold` is the line that shows them, to stand right after the table's box (the
 * stylesheet's `.pcard__more--rows` rule reads the `<details>` alone, no script). `id` names the second body.
 */
export function pagedBody(lang: Lang, rows: readonly string[], id: string, first: number = PAGE_ROWS): { readonly body: string; readonly fold: string } {
  if (rows.length <= first) return { body: `<tbody>${rows.join("")}</tbody>`, fold: "" };
  return {
    body: `<tbody>${rows.slice(0, first).join("")}</tbody><tbody class="pcard__rest" id="${esc(id)}">${rows.slice(first).join("")}</tbody>`,
    fold: rowsFold(lang, rows.length, id, first),
  };
}

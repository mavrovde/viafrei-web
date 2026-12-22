/**
 * The owner's rule of 2026-12-22 ("the card should show first page of data anyway, next pages must be fold"): a card with
 * rows shows its first page at every width without a click; only the rows after it wait behind a fold of their own. A
 * card without rows (a sentence, a figure, a rule) may stand folded whole. Every place that folds a card asks this.
 */

/** Whether a card's HTML lists rows: a list item or a table row. Credit lines are paragraphs, so they are never one. */
export const hasRows = (html: string): boolean => /<(?:li|tr)[\s>]/u.test(html);

/** The same test in a selector of the desk's configuration (`lib/desk.ts`): the sections without a row. */
export const WITHOUT_ROWS = ":not(:has(li, tr))";

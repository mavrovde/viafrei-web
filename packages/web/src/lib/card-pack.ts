/**
 * The cards of a page packed into columns on a desktop: a grid row was as tall as its tallest card, with empty space
 * under every shorter one. The cards stand in columns instead (`site.css`, `.pk`), read down one column and then the
 * next, in the HTML's order, which is also a phone's order and the focus order.
 *
 * Where a column ends is decided here, on the server, by an empty element between two cards: `pk2` where the second of
 * two columns begins, `pk3` where the second and the third of three begin. Left to the browser, the columns would be
 * levelled again whenever a card grows (a fold opened, a card refreshed every minute), and cards would jump from one
 * column to the other under a reader. A break stands between cards, not on one, so a card swapped in place keeps it.
 *
 * The heights are estimated from the text in view (`weightOf`): an estimate a little off leaves one column a little
 * longer than the other, never a card in a wrong place. No script; without the stylesheet the element is empty.
 */

import { sourcesLineHtml, withoutCredits } from "./sources-line.js";

/** Tags whose content takes no room. */
const UNSEEN = new Set(["svg", "script", "style", "template", "noscript"]);
/** Tags that begin a line of their own. */
const LINES = new Set(["p", "li", "h2", "h3", "h4", "tr", "summary", "legend", "div", "header", "footer"]);
/** Tags in a line that the stylesheet sets on a line of their own. */
const LINE_CLASS = /class="[^"]*\b(?:entry__l|pcard__addr|pcard__sub|pcard__stop|pcard__need)\b/u;
/** A paragraph in the caption size: a credit, a note. */
const SMALL_CLASS = /class="[^"]*\b(?:credit|pcard__note|pcard__ask|fresh|sources__view|sources__note)\b/u;
/** A column's text width, a character and a line of a card's text and of its captions, and the room a line's box takes beside them (px). */
const TEXT_W = 325;
const BODY = { char: 9, line: 25 } as const;
const CAPTION = { char: 7, line: 19 } as const;
const BOX_H = 5;
/** A card's own frame: its padding and the gap under it. */
const FRAME_H = 48;

/**
 * A card's estimated height in px at a column's width: the lines of its text in view. A closed fold counts its summary
 * alone, a row kept for a line after its list (`.pcard__rest`) nothing.
 */
export function weightOf(written: string): number {
  // the credits leave their places for the one line at the card's end (`card-sources.ts`)
  const html = withoutCredits(written) + sourcesLineHtml("de", written);
  let h = FRAME_H;
  let run = 0;
  let size: typeof BODY | typeof CAPTION = BODY;
  // the tag whose content is skipped, and how deep in it we are
  let skip: { readonly tag: string; depth: number } | null = null;
  // whether each fold around the text is open
  const folds: boolean[] = [];
  const flush = (): void => {
    if (run > 0) h += Math.ceil((run * size.char) / TEXT_W) * size.line + BOX_H;
    run = 0;
    size = BODY;
  };
  for (const m of html.matchAll(/<(\/?)([a-z][a-z0-9]*)((?:[^a-z0-9<>][^<>]*)?)>|([^<]+)/gu)) {
    const [, close, tag, attrs = "", words] = m;
    if (skip !== null) {
      if (tag === skip.tag && !attrs.endsWith("/")) skip.depth += close === "/" ? -1 : 1;
      if (skip.depth > 0) continue;
      if (skip.tag === "details") folds.pop();
      skip = null;
      continue;
    }
    if (words !== undefined) {
      run += words.trim().length;
      continue;
    }
    if (LINES.has(tag!) || tag === "br" || (close === "" && LINE_CLASS.test(attrs))) flush();
    if (close === "" && tag === "p" && SMALL_CLASS.test(attrs)) size = CAPTION;
    if (close === "/") {
      // what follows a closed fold's summary is not in view, up to the fold's end
      if (tag === "summary" && folds.at(-1) === false) skip = { tag: "details", depth: 1 };
      if (tag === "details") folds.pop();
      continue;
    }
    if (tag === "details") folds.push(/ open(?:[\s=>]|$)/u.test(attrs));
    if (UNSEEN.has(tag!) || / hidden(?:[\s=>]|$)/u.test(attrs) || (tag !== "details" && /class="[^"]*\bpcard__rest\b/u.test(attrs))) skip = { tag: tag!, depth: 1 };
  }
  flush();
  return h;
}

/** Where `columns` runs of consecutive `heights` begin (the first run's 0 left out), the tallest run as short as it can be; none when there are no more cards than columns. */
export function breaksOf(heights: readonly number[], columns: number): readonly number[] {
  if (heights.length <= columns) return [];
  // the least height a column may have so that the cards fit: the starts for a limit, taken greedily
  const starts = (limit: number): number[] => {
    const at: number[] = [];
    let sum = 0;
    heights.forEach((x, i) => {
      if (sum > 0 && sum + x > limit) {
        at.push(i);
        sum = 0;
      }
      sum += x;
    });
    return at;
  };
  let lo = Math.max(...heights);
  let hi = heights.reduce((a, b) => a + b, 0);
  while (hi - lo > 1) {
    const mid = (lo + hi) / 2;
    if (starts(mid).length < columns) hi = mid;
    else lo = mid;
  }
  const at = starts(hi);
  // fewer runs than columns: the tallest run of more than one card is cut before its last card, until each column has its own
  while (at.length < columns - 1) {
    const begins = [0, ...at];
    const runs = begins.map((b, i) => ({ b, e: begins[i + 1] ?? heights.length })).filter((x) => x.e - x.b > 1);
    const sum = (x: { b: number; e: number }): number => heights.slice(x.b, x.e).reduce((a, c) => a + c, 0);
    const tallest = runs.reduce((a, c) => (sum(c) > sum(a) ? c : a), runs[0]!);
    at.push(tallest.e - 1);
    at.sort((a, c) => a - c);
  }
  return at;
}

/**
 * The cards with the breaks of their columns between them. `wide`: a card that stands over all columns (the stylesheet's
 * `column-span`) where there are so many; the cards before and after it are columns of their own.
 */
export function packed(cards: readonly string[], wide: (i: number, columns: 2 | 3) => boolean): string {
  const heights = cards.map(weightOf);
  const begins = (columns: 2 | 3): ReadonlySet<number> => {
    const at = new Set<number>();
    let from = 0;
    for (let i = 0; i <= cards.length; i++) {
      if (i < cards.length && !wide(i, columns)) continue;
      for (const b of breaksOf(heights.slice(from, i), columns)) at.add(from + b);
      from = i + 1;
    }
    return at;
  };
  const two = begins(2);
  const three = begins(3);
  return cards.map((card, i) => (two.has(i) ? '<i class="pk pk2" aria-hidden="true"></i>' : "") + (three.has(i) ? '<i class="pk pk3" aria-hidden="true"></i>' : "") + card).join("");
}

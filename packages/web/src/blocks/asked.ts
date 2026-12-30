/**
 * THE one rule for an answer a page asked for (viafrei-web#358): asked and not come, the page says so where its content
 * would stand; not asked, nothing stands there. So "there is none" and "it is not known" never look alike.
 */
import { esc } from "@viafrei/design";
import type { Lang } from "../site/pages.js";
import type { BlockRead } from "./common.js";
import { BLOCKS_COPY } from "./copy.js";

/** An answer as the page has it: null where it was asked and did not come, undefined where it was not asked. */
export type Asked<T = BlockRead> = T | null | undefined;

/** What the page writes of an answer: `unread` where it did not come, else what `html` makes of it. */
export function askedHtml<T>(r: Asked<T>, unread: string, html: (r: T) => string): string {
  if (r === undefined) return "";
  return r === null ? unread : html(r);
}

/** That an answer was asked and did not come, in the words of all the parts that have none of their own. */
export const unreadLine = (lang: Lang): string => `<p class="motorway__error">${esc(BLOCKS_COPY[lang].mw.cards.unread)}</p>`;

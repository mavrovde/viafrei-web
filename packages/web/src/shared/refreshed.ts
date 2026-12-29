/**
 * When a value was last checked by us, in the page's language: "refreshed 12 minutes ago". The server writes the date
 * and the time ("refreshed on 19 November at 11:23"), because a page may be kept and must stay true without a script;
 * the page's one clock (`lib/motorway-filter.ts` `AGES_JS`) counts on from there. For the time of OUR check alone: a
 * publisher's own time, or the run of a forecast, was not refreshed by us and keeps its words.
 */
import { esc } from "@viafrei/design";
import { BLOCKS_COPY, fill } from "../blocks/copy.js";
import { tt } from "../home/copy.js";
import { berlinDateTime, berlinDayOf, berlinTime, dayInSentence } from "../lib/dates.js";
import type { Lang } from "../site/pages.js";

/** "refreshed on 19 November at 11:23" in Berlin, with the year when it is not `now`'s. */
export function refreshedOn(lang: Lang, at: Date, now: Date): string {
  const day = dayInSentence(at, lang, berlinDayOf(at).slice(0, 4) !== berlinDayOf(now).slice(0, 4));
  return fill(BLOCKS_COPY[lang].refreshed.on, { t: tt(lang, "moment.date", { d: day, t: berlinTime(at, lang) }) });
}

/**
 * That time as an element, which the page's clock finds by its class: the exact date and time on hover, and
 * `aria-live="off"`, so that the clock's new text is not read out where the element stands in a live region (the fuel
 * cards are one: their arrival is announced).
 */
export const refreshedHtml = (lang: Lang, at: Date, now: Date): string =>
  `<time class="refreshed" datetime="${esc(at.toISOString())}" title="${esc(berlinDateTime(at, lang))}" aria-live="off">${esc(refreshedOn(lang, at, now))}</time>`;

/** That older prices may have changed: said once under a list that holds one, never on each. */
export const olderPricesText = (lang: Lang, prices: readonly { readonly current: boolean }[]): string | null => (prices.every((p) => p.current) ? null : BLOCKS_COPY[lang].refreshed.older);

/**
 * The clock's words, each with its time left open: "refreshed {t}", "refreshed just now", "refreshed today at {t}";
 * `eleven`, today's and yesterday's before eleven o'clock where the language says them otherwise ("об 11:23").
 */
type DayWords = { readonly today: string; readonly yesterday: string };
export type RefreshedWords = DayWords & { readonly ago: string; readonly now: string; readonly eleven?: DayWords };
export function refreshedWords(lang: Lang): RefreshedWords {
  const { ago, now } = BLOCKS_COPY[lang].refreshed;
  const at = (hour: string): DayWords => {
    const open = (key: "moment.today" | "moment.yesterday"): string => fill(ago, { t: tt(lang, key, { t: `${hour}:00` }).replace(`${hour}:00`, "{t}") });
    return { today: open("moment.today"), yesterday: open("moment.yesterday") };
  };
  const [any, eleven] = [at("10"), at("11")];
  return { ago, now, ...any, ...(eleven.today === any.today ? {} : { eleven }) };
}

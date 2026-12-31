/**
 * The "New on ViaFrei" and "Plans" entries of the News page (#588).
 *
 * The facts of an entry stand in `facts/`, one file per run of releases, its words in `i18n/`.
 *
 * Every entry is APPROVED text: `scripts/news-draft.ts` drafts one from the
 * release's CHANGELOG block when a credits id ships without an entry, and a
 * person writes the wording in `news/i18n/`. `test/news.test.ts` fails while a credits id
 * of `catalogue.credits` is neither named by an entry nor in
 * `CREDITS_BEFORE_NEWS`, so an integration cannot ship silently.
 *
 * One language per page (#449): an entry is shown in exactly the languages it
 * has text for; a missing translation leaves it out of that page and never
 * falls back to German. The credit lines are not here: they are rendered from
 * the register (`catalogue.credits`, German and verbatim) by `credits` id.
 *
 * The ask question is a real question the named tool answers from the named
 * source; the date is the day the release that shipped it was cut.
 */
import type { Lang } from "../site/pages.js";
import { CREDITS_BEFORE_NEWS } from "./before.js";
import { DRAFTS } from "./facts/drafts.js";
import { NEWS_DECEMBER_2026 } from "./facts/december-2026.js";
import { NEWS_FROM_2_3 } from "./facts/from-2-3.js";
import { NEWS_PLANS } from "./facts/plans.js";
import { NEWS_2_2 } from "./facts/release-2-2.js";
import { NEWS_UNTIL_2_1 } from "./facts/until-2-1.js";
import { HOME_NEWS, HOME_NEWS_COUNT } from "./home-strip.js";
import { draftTextsFor, newsTextsFor } from "./i18n/index.js";
import type { NewsEntry, NewsText } from "./types.js";

/**
 * The approved entries with their words, from `news/i18n/<lang>.json`: one file per language, keyed by entry id.
 * `news.test.ts` holds every live language to every approved entry, so a language cannot ship a News page with entries
 * missing, and an id in a language file that no entry has is red too.
 */
export const NEWS_ENTRIES: readonly NewsEntry[] = [...NEWS_DECEMBER_2026, ...NEWS_FROM_2_3, ...NEWS_2_2, ...NEWS_UNTIL_2_1, ...NEWS_PLANS].map((e) => ({ ...e, text: newsTextsFor(e.id) }));
/** The drafts with their words, which no page prints (`facts/drafts.ts`). */
export const NEWS_DRAFTS: readonly NewsEntry[] = DRAFTS.map((e) => ({ ...e, text: draftTextsFor(e.id) }));

/** The credits ids that ship with no entry and are not from before the page: what must be drafted. */
export function uncoveredCredits(catalogueIds: readonly string[], entries: readonly NewsEntry[] = [...NEWS_ENTRIES, ...NEWS_DRAFTS], before: readonly string[] = CREDITS_BEFORE_NEWS): string[] {
  const named = new Set([...before, ...entries.flatMap((e) => e.credits)]);
  return catalogueIds.filter((id) => !named.has(id));
}

/** The entries one language can show, newest first; ties by id so two builds agree. */
export function entriesFor(lang: Lang, entries: readonly NewsEntry[] = NEWS_ENTRIES): (NewsEntry & { readonly t: NewsText })[] {
  return entries
    .flatMap((e) => {
      const t = e.text[lang];
      return t === undefined ? [] : [{ ...e, t }];
    })
    .sort((a, b) => b.date.localeCompare(a.date) || b.issue - a.issue || a.id.localeCompare(b.id));
}

/**
 * The home strip in one language: the ranked "new" entries this language has text for, in `HOME_NEWS` order, then the
 * newest other "new" entries until `HOME_NEWS_COUNT`. A plan never: it is not news of something shipped.
 */
export function homeNewsFor(lang: Lang, entries: readonly NewsEntry[] = NEWS_ENTRIES, ranked: readonly string[] = HOME_NEWS): (NewsEntry & { readonly t: NewsText })[] {
  const shipped = entriesFor(lang, entries).filter((e) => e.kind === "new");
  const chosen = ranked.flatMap((id) => shipped.filter((e) => e.id === id));
  const rest = shipped.filter((e) => !ranked.includes(e.id));
  return [...chosen, ...rest].slice(0, HOME_NEWS_COUNT);
}

/** The newest entry's date — the News page's `lastmod` and its feed's `updated`. */
export function newestNewsDate(entries: readonly NewsEntry[] = NEWS_ENTRIES): string {
  return entries.reduce((d, e) => (e.date > d ? e.date : d), "0000-00-00");
}

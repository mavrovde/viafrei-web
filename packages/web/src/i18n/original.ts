/**
 * Original or translation: the one place that decides whether a page prints a publisher's own words.
 *
 * The sources of this site write German. The German page prints their words as they are; a page in another language
 * prints the API's translation, marked as one, or says in its own words that the text is German only. How a card
 * writes that is the card's matter; whether it may is decided here.
 *
 * It decides the same of a whole page (viafrei-web#358): a page whose text is still German is a copy of the German page,
 * whatever language its address names. A copy tells search engines that the German page is the original; a translated
 * page stands for itself, and the two name each other. The head (`Base.astro`) and the page sitemap ask here.
 */
import { oneSpaced } from "../shared/text.js";
import type { Lang, PageId } from "../site/pages.js";

/** The language the publishers write in. */
export const ORIGINAL_LANG = "de";

/** Whether a page in `lang` prints the publishers' words, and their names, unmarked and as they are. */
export const showsOriginal = (lang: Lang): boolean => lang === ORIGINAL_LANG;

/**
 * Of a text that exists in German and in English only, the one a page in `lang` gets: German for German, English for
 * every other language.
 */
export const germanOrEnglish = (lang: Lang): "de" | "en" => (showsOriginal(lang) ? "de" : "en");

/** What the API says of a text's translation into the page's language. */
export type Translated = { readonly language: string; readonly state: "done" | "pending" | "none"; readonly text: string | null };

/** The words a page prints for a publisher's text: the original, its translation, or none (`pending`: it is being made). */
type PageWords =
  | { readonly by: "publisher"; readonly text: string }
  | { readonly by: "translation"; readonly text: string }
  | { readonly by: "none"; readonly pending: boolean };

/** Whether a translation only says its original again (names, numbers, a line's stops): nothing was translated. */
export const saysTheSame = (original: string, translated: string | null): boolean => oneSpaced(translated ?? "") === oneSpaced(original);

/**
 * The words a page in `lang` prints for a publisher's `original`, given the API's `translation` of it (null: none came).
 * A translation that is the original again is the publisher's own words, on any page: German, not marked as automatic.
 */
export function pageWords(lang: Lang, original: string, translation: Translated | null | undefined): PageWords {
  if (showsOriginal(lang)) return { by: "publisher", text: original };
  const text = translation?.state === "done" && translation.language === lang ? (translation.text ?? "").trim() : "";
  if (text === "") return { by: "none", pending: translation?.state === "pending" };
  return saysTheSame(original, text) ? { by: "publisher", text: original } : { by: "translation", text };
}

/** A piece of what a page says in its title and its main part, and whether it stands there in German. */
export type PagePart = { readonly text: string; readonly german: boolean };

/**
 * From this share of its text on, a page is a translation. Measured over the API's stand-in, the pages that are none have a
 * quarter at most, the others over eight tenths. On the live site an exit page is at 85 %, for the weather service's
 * warnings are German, and on a stormy day it may fall below eight tenths. That changes nothing: `TEXT_IN` is written down.
 */
const TRANSLATED_FROM = 0.8;

/**
 * The share of a page's text that is in its own language. A piece without a word (a number, a time, a sign) says nothing
 * of the language and does not count. What is a name in every language, and the sources' credits, are not handed in.
 */
export function translatedShare(parts: readonly PagePart[]): number {
  const words = parts.filter((p) => /\p{L}/u.test(p.text));
  const length = (of: readonly PagePart[]): number => of.reduce((n, p) => n + oneSpaced(p.text).length, 0);
  const whole = length(words);
  return whole === 0 ? 1 : length(words.filter((p) => !p.german)) / whole;
}

/** Whether a page in another language than German is really translated. */
export const isTranslated = (parts: readonly PagePart[]): boolean => translatedShare(parts) >= TRANSLATED_FROM;

/**
 * The pages whose text we do not have in every language, with those we have it in. Written down and not measured at the
 * request: the head leaves before the text is there, and what a page names as its original must not change with the
 * reports of the hour. `test/canonical-lang-358.test.ts` renders every kind of page in every language and holds this
 * list to `isTranslated`. Empty since the privacy notice is written in every language; a page that comes before its
 * translations stands here until they are there.
 */
export const TEXT_IN: Partial<Record<PageId, readonly Lang[]>> = {};

/** Whether the page in `lang` prints the German text because there is no translation of it. */
export const isCopy = (page: PageId, lang: Lang): boolean => TEXT_IN[page]?.includes(lang) === false;

/** The language whose text the page in `lang` prints: its own, for a copy German. */
export const textLang = (page: PageId, lang: Lang): Lang => (isCopy(page, lang) ? ORIGINAL_LANG : lang);

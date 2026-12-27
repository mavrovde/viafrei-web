/**
 * Original or translation: the one place that decides whether a page prints a publisher's own words.
 *
 * The sources of this site write German. The German page prints their words as they are; a page in another language
 * prints the API's translation, marked as one, or says in its own words that the text is German only. How a card
 * writes that is the card's matter; whether it may is decided here.
 */
import { oneSpaced } from "../shared/text.js";
import type { Lang } from "../site/pages.js";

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

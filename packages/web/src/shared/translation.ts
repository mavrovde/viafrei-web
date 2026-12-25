/**
 * How a page marks a publisher's text it prints in translation. Whether it prints the original, the translation or
 * neither is `pageWords`' to say (`i18n/original.ts`); here stands what a translation then owes: the words "automatic
 * translation" beside it, and under the list the note that it is ours and the German binds, with the models' credit.
 */
import { esc } from "@viafrei/design";
import { BLOCKS_COPY } from "../blocks/copy.js";
import { ORIGINAL_LANG, pageWords, showsOriginal, type Translated } from "../i18n/original.js";
import type { Lang } from "../site/pages.js";
import { isObj } from "./json.js";

/** viafrei-api's `MessageTranslation`: a publisher's text in the page's language, `machine` when the engine made it. */
export type MessageTranslation = Translated & { readonly machine: boolean };

/** A translation as an answer gives it; null for none, or one of a state the page does not know. */
export function translationOf(v: unknown): MessageTranslation | null {
  if (!isObj(v)) return null;
  const { state, language, text } = v;
  if (state !== "done" && state !== "pending" && state !== "none") return null;
  return { state, language: typeof language === "string" ? language : "", machine: v["machine"] === true, text: typeof text === "string" ? text : null };
}

/** A translated text as the page prints it: said to be an automatic translation, then `quoted` (its HTML) in the page's language. */
export const translatedHtml = (lang: Lang, quoted: string): string => `<span class="entry__machine">${esc(BLOCKS_COPY[lang].entries.autoTranslation)}</span>: <q lang="${lang}">${quoted}</q>`;

/** A publisher's German text with the API's translation of it. */
export type ForeignText = { readonly original: string; readonly translation: MessageTranslation | null };

/** What a page in another language prints of a text: its translation, or the original where that says the same; null on the German page, and while there is no translation. */
export function foreignWords(lang: Lang, x: ForeignText): string | null {
  const w = showsOriginal(lang) ? null : pageWords(lang, x.original, x.translation);
  return w === null || w.by === "none" ? null : w.text;
}
/** The same as HTML, `cut` to a length: an original marked as German; a translation said to be automatic, or plain (`marked` false) in a list whose note under it says so. */
export function foreignHtml(lang: Lang, x: ForeignText, { cut = (t: string) => t, marked = true }: { readonly cut?: (t: string) => string; readonly marked?: boolean } = {}): string | null {
  const words = foreignWords(lang, x);
  if (words === null) return null;
  const html = esc(cut(words));
  if (pageWords(lang, x.original, x.translation).by === "publisher") return `<span lang="${ORIGINAL_LANG}">${html}</span>`;
  return marked ? translatedHtml(lang, html) : html;
}

/**
 * What stands under a list of German texts on a page in another language: what the shown translations owe with the way
 * to the originals (`href`: the same list on the German page, `of`: the list's name), then `germanOnly`, where a text
 * has no translation. Nothing on the German page and for no text.
 */
export function foreignNotes(lang: Lang, texts: readonly ForeignText[], o: { readonly href: string | null; readonly of: string; readonly germanOnly: string }): readonly string[] {
  if (showsOriginal(lang)) return [];
  const words = texts.map((x) => pageWords(lang, x.original, x.translation).by);
  const done = texts.filter((_, i) => words[i] === "translation");
  const label = BLOCKS_COPY[lang].entries.originalGerman;
  const link = o.href === null ? "" : ` · <a href="${esc(o.href)}" hreflang="de" aria-label="${esc(`${label}: ${o.of}`)}">${esc(label)} <span aria-hidden="true">→</span></a>`;
  const note = translationsNote(lang, done.map((x) => x.translation));
  return [...(note === null ? [] : [note + link]), ...(!words.includes("none") || o.germanOnly === "" ? [] : [esc(o.germanOnly)])];
}

/** The credit of the translation engine's models (CC BY 4.0), said under a list that shows one of its texts. */
export const OPUS_MT_CREDIT = "Opus-MT, Helsinki-NLP (Tiedemann, Thottingal)";

/** The note under a list that shows one of `list`: ours, automatic, the German binding, and the models' credit when the engine made one; null when it shows none. */
export function translationsNote(lang: Lang, list: readonly (MessageTranslation | null | undefined)[]): string | null {
  const done = showsOriginal(lang) ? [] : list.filter((t) => t?.state === "done" && (t.text ?? "").trim() !== "");
  if (done.length === 0) return null;
  const credit = done.some((t) => t?.machine === true) ? ` <span translate="no" lang="en">${esc(OPUS_MT_CREDIT)}</span> (<a href="https://creativecommons.org/licenses/by/4.0/" rel="license noopener">CC BY 4.0</a>)` : "";
  return `${esc(BLOCKS_COPY[lang].entries.translatedNote)}${credit}`;
}

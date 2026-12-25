/**
 * How a page marks a publisher's text it prints in translation. Whether it prints the original, the translation or
 * neither is `pageWords`' to say (`i18n/original.ts`); here stands what a translation then owes: the words "automatic
 * translation" beside it, and under the list the note that it is ours and the German binds, with the models' credit.
 */
import { esc } from "@viafrei/design";
import { BLOCKS_COPY } from "../blocks/copy.js";
import { pageWords, showsOriginal, type Translated } from "../i18n/original.js";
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

/** The translation a page in another language prints for a text, or null: on the German page, and while there is none. */
export function translatedWords(lang: Lang, x: ForeignText): string | null {
  const w = pageWords(lang, x.original, x.translation);
  return w.by === "translation" ? w.text : null;
}

/**
 * What stands under a list of German texts on a page in another language: what the shown translations owe with the way
 * to the originals (`href`: the same list on the German page, `of`: the list's name), then `germanOnly`, where a text
 * has no translation. Nothing on the German page and for no text.
 */
export function foreignNotes(lang: Lang, texts: readonly ForeignText[], o: { readonly href: string | null; readonly of: string; readonly germanOnly: string }): readonly string[] {
  if (showsOriginal(lang)) return [];
  const done = texts.filter((x) => translatedWords(lang, x) !== null);
  const label = BLOCKS_COPY[lang].entries.originalGerman;
  const link = o.href === null ? "" : ` · <a href="${esc(o.href)}" hreflang="de" aria-label="${esc(`${label}: ${o.of}`)}">${esc(label)} <span aria-hidden="true">→</span></a>`;
  const note = translationsNote(lang, done.map((x) => x.translation));
  return [...(note === null ? [] : [note + link]), ...(done.length === texts.length || o.germanOnly === "" ? [] : [esc(o.germanOnly)])];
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

/**
 * How a page marks a publisher's text it prints in translation. Whether it prints the original, the translation or
 * neither is `pageWords`' to say (`i18n/original.ts`); here stands what a translation then owes: the words "automatic
 * translation" beside it, and under the list the note that it is ours and the German binds, with the models' credit.
 */
import { esc } from "@viafrei/design";
import { BLOCKS_COPY } from "../blocks/copy.js";
import { showsOriginal, type Translated } from "../i18n/original.js";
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

/** The credit of the translation engine's models (CC BY 4.0), said under a list that shows one of its texts. */
export const OPUS_MT_CREDIT = "Opus-MT, Helsinki-NLP (Tiedemann, Thottingal)";

/** The note under a list that shows one of `list`: ours, automatic, the German binding, and the models' credit when the engine made one; null when it shows none. */
export function translationsNote(lang: Lang, list: readonly (MessageTranslation | null | undefined)[]): string | null {
  const done = showsOriginal(lang) ? [] : list.filter((t) => t?.state === "done" && (t.text ?? "").trim() !== "");
  if (done.length === 0) return null;
  const credit = done.some((t) => t?.machine === true) ? ` <span translate="no" lang="en">${esc(OPUS_MT_CREDIT)}</span> (<a href="https://creativecommons.org/licenses/by/4.0/" rel="license noopener">CC BY 4.0</a>)` : "";
  return `${esc(BLOCKS_COPY[lang].entries.translatedNote)}${credit}`;
}

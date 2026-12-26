/** The publisher's own words: quoted once, folded when long, and in another language only as a translation. */
import { esc } from "@viafrei/design";
import { BLOCKS_COPY } from "../../blocks/copy.js";
import { workTranslations } from "../../blocks/work-facts.js";
import { ORIGINAL_LANG, pageWords, saysTheSame, showsOriginal } from "../../i18n/original.js";
import { oneSpaced } from "../../shared/text.js";
import { translatedHtml, translationsNote } from "../../shared/translation.js";
import type { Lang } from "../../site/pages.js";
import { publishedHeadline, whatText } from "./headline.js";
import type { Situation } from "./situation.js";

/** That a text is German only, and "translation pending" while the API's translation of it is being made. */
function germanOnlyHtml(lang: Lang, s: Pick<Situation, "translation">): string {
  const c = BLOCKS_COPY[lang].entries;
  return esc(c.germanOnlyText) + (s.translation === "pending" ? ` · ${esc(c.translationPending)}` : "");
}

/**
 * The publisher's wording, quoted once: its headline and text. A German text is never printed on a page in another
 * language (#449, one language per page; today's `messageTextHtml`, #1031): the line says the text is German only,
 * and "translation pending" while the API's translation is being made.
 */
export function wordingHtml(lang: Lang, s: Situation): string {
  const words = [publishedHeadline(s), s.description ?? ""].map((x) => x.trim()).filter((x) => x !== "");
  const text = [...new Set(words)].join(" — ");
  if (text === "") return "";
  if (!showsOriginal(lang) && s.textLanguage === ORIGINAL_LANG) return `${esc(BLOCKS_COPY[lang].entries.wording)}: ${germanOnlyHtml(lang, s)}`;
  const other = s.textLanguage !== lang ? ` lang="${esc(s.textLanguage)}"` : "";
  return `${esc(BLOCKS_COPY[lang].entries.wording)}: <q${other}>${esc(text)}</q>${translationNoteHtml(lang, s)}`;
}

/**
 * The note beside a publisher's German text on a page in another language (as the digest printed it): "Text only in
 * German", and "translation pending" while the API's translation is being made. Nothing on the German page or for a
 * translated text.
 */
function translationNoteHtml(lang: Lang, s: Pick<Situation, "translation" | "textLanguage">): string {
  if (showsOriginal(lang) || s.textLanguage === lang || (s.translation !== "pending" && s.translation !== "none")) return "";
  return ` <small class="entry__lang">${germanOnlyHtml(lang, s)}</small>`;
}

/** A message text longer than this is folded after its first sentence (three lines on a phone; the digest's rule). */
export const MESSAGE_FOLD_CHARS = 180;

/** The first sentence of a text, or its first `MESSAGE_FOLD_CHARS` characters cut at a word when no sentence ends there. */
export function firstSentence(text: string): string {
  const m = /^.{20,}?[.!?](?=\s+\p{Lu})/u.exec(text);
  if (m !== null && m[0].length <= MESSAGE_FOLD_CHARS) return m[0];
  return text.slice(0, MESSAGE_FOLD_CHARS).replace(/\s+\S*$/u, "");
}

/** A disclosure inside a card: the summary a full-size target, the body what it hides. */
const more = (summary: string, body: string): string =>
  `<details class="pcard__more"><summary class="pcard__moresum">${summary}</summary><div class="pcard__morebody">${body}</div></details>`;

/**
 * A message's anchor on the page (#1031, prod web 0.11.7's `messageAnchor`): `m-` and eight hex digits of FNV-1a over
 * the event's stable key, the same on the German page and on every other, so "Original (German) →" lands on the same
 * message there whatever the rows' order.
 */
export function messageAnchor(key: string): string {
  let h = 0x811c9dc5;
  for (const ch of key) {
    h ^= ch.codePointAt(0) ?? 0;
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return `m-${h.toString(16).padStart(8, "0")}`;
}

/**
 * A traffic message's own text as the road card's wording line (prod web 0.11.7's digest road card, #1031), its line
 * and the fold below the entry:
 *
 *  - German page: the publisher's description whole (the headline stays in the row's what line); a description past
 *    `MESSAGE_FOLD_CHARS` shows its first sentence and folds the whole behind "Ganzer Text".
 *  - Any other page: never the German words. With the API's translation (`done`) the line says "Automatic translation",
 *    quotes it (a long one folded like the German) and links "Original (German) →", the same row on the German page;
 *    without one it says the text is German only, linked the same way, and "translation pending" while it is made.
 *    Each link is named for its row (its road, else its kind), the arrow hidden from the accessible name.
 *
 * Null when the situation carries no description (its entry then keeps the shared wording line).
 */
export function messageTextHtml(lang: Lang, s: Pick<Situation, "description" | "descriptionTranslation" | "road" | "kind">, germanHref: string | null): { readonly line: string; readonly fold: string } | null {
  const text = oneSpaced(s.description ?? "");
  if (text === "") return null;
  const c = BLOCKS_COPY[lang].entries;
  const words = pageWords(lang, text, s.descriptionTranslation);
  if (words.by === "publisher") {
    const quoted = (t: string): string => `<q${showsOriginal(lang) ? "" : ` lang="${ORIGINAL_LANG}"`}>${t}</q>`;
    if (text.length <= MESSAGE_FOLD_CHARS) return { line: `${esc(c.wording)}: ${quoted(esc(text))}`, fold: "" };
    return { line: `${esc(c.wording)}: ${quoted(`${esc(firstSentence(text))} …`)}`, fold: more(esc(c.fullText), quoted(esc(text))) };
  }
  const row = (s.road ?? "").trim() !== "" ? (s.road ?? "").trim() : whatText(lang, s as Situation);
  const arrow = ' <span aria-hidden="true">→</span>';
  const linked = (label: string): string =>
    germanHref === null ? esc(label) : `<a href="${esc(germanHref)}" hreflang="de" aria-label="${esc(`${label}: ${row}`)}">${esc(label)}${arrow}</a>`;
  if (words.by === "translation") {
    const t = oneSpaced(words.text);
    const original = `<span class="entry__original">${linked(c.originalGerman)}</span>`;
    if (t.length <= MESSAGE_FOLD_CHARS) return { line: `${translatedHtml(lang, esc(t))} · ${original}`, fold: "" };
    return { line: `${translatedHtml(lang, `${esc(firstSentence(t))} …`)} · ${original}`, fold: more(esc(c.fullText), `<q lang="${lang}">${esc(t)}</q>`) };
  }
  const pending = words.pending ? ` · <span class="entry__pending">${esc(c.translationPending)}</span>` : "";
  return { line: `${esc(c.wording)}: ${linked(c.germanOnlyText)}${pending}`, fold: "" };
}

/**
 * The note under a road card that shows a translated message (#1031 part 2): ours, automatic, the German binding, and,
 * when the engine made a text, the models' credit (CC BY 4.0). Null on the German page or with no translated row.
 */
export function translatedNoteHtml(lang: Lang, rows: readonly (Pick<Situation, "descriptionTranslation" | "workFacts"> & { readonly description?: string | null })[]): string | null {
  return translationsNote(lang, rows.flatMap((s) => [...(saysTheSame(s.description ?? "", s.descriptionTranslation?.text ?? null) ? [] : [s.descriptionTranslation]), ...workTranslations(s)]));
}

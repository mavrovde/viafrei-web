/** A licence note as a credit line prints it: word for word, in the language it was given in. */
import { esc } from "@viafrei/design";
import { BLOCKS_COPY } from "../blocks/copy.js";
import { tt } from "../home/copy.js";
import type { NowMeta } from "./answer-meta.js";
import { germanOrEnglish, showsOriginal } from "../i18n/original.js";
import type { Lang } from "../site/pages.js";
import { fillHtml, nameHtml } from "./html.js";
import { kindsAttr } from "./note-kinds.js";
import { oneSpaced } from "./text.js";

const RVWD = /Verkehrswarndienst|RVWD|Landesmeldestelle Baden-Württemberg/u;
const RVWD_NAMES = /Rahmenrichtlinie für den Verkehrswarndienst|Landesmeldestelle Baden-Württemberg|Verkehrswarndienst|RVWD/gu;

/** ViaFrei's own speed-camera notice as the API says it (German, English): the site's copy says it in every language. */
const SPEED_NOTICE: ReadonlySet<string> = new Set([BLOCKS_COPY.de.place.speed.notice, BLOCKS_COPY.en.place.speed.notice].map(oneSpaced));

/** Whether a note is that notice, which a speed card says as its first line. */
export const isSpeedNotice = (note: string): boolean => SPEED_NOTICE.has(oneSpaced(note));

/** The notice in the page's words, the court it cites printed as a name. */
export const speedNoticeHtml = (lang: Lang): string => esc(BLOCKS_COPY[lang].place.speed.notice).replace("OLG Karlsruhe", () => nameHtml("OLG Karlsruhe"));

/** The API's note on the Hamburg car parks: its German quote is the city's own words. */
const HAMBURG_NOTE = /^Free spaces of the Hamburg car parks: the publisher states („[^“]*“) — these real-time figures are unverified\.$/u;

/**
 * The German a publisher's note carries into a translated page's note: its proper names (the RVWD's bodies, KVB's
 * company name) and its own words quoted („Diese Echtzeitdaten sind ungeprüft.“), each printed as a name a page
 * does not translate (`translate="no"`), as every publisher name on the site is.
 */
const NOTE_GERMAN = /„[^“]*“|Rahmenrichtlinie für den Verkehrswarndienst|Landesmeldestelle Baden-Württemberg|Verkehrswarndienst|Kölner Verkehrs-Betriebe AG/gu;

type NoteContext = { readonly lang: Lang; readonly meta: Pick<NowMeta, "statements"> };
const noteSpan = (lang: string | null, html: string, kinds = ""): string => `<span class="credit__note"${lang === null ? "" : ` lang="${esc(lang)}"`}${kinds}>${html}</span>`;

/**
 * Three notes the site says in its own words on a page in neither German nor English: its own speed-camera notice, the
 * condition of the traffic warning service, and the condition of Hamburg's car parks, whose quoted sentence stays the
 * city's. Null for any other note.
 */
function inPageWords(lang: Lang, note: string): string | null {
  if (germanOrEnglish(lang) === lang) return null;
  if (isSpeedNotice(note)) return speedNoticeHtml(lang);
  if (RVWD.test(note)) return esc(tt(lang, "jams.rvwd")).replace(RVWD_NAMES, (m) => nameHtml(m));
  const quote = HAMBURG_NOTE.exec(note)?.[1];
  return quote === undefined ? null : fillHtml(tt(lang, "parking.hamburgNote", { quote: "{quote}" }), { quote: nameHtml(quote) });
}

/**
 * A note as printed: verbatim, marked with the language its own text is in (`noteLang`), its German names and quotes
 * marked untranslated on a page that is not German. What a source says of its data (`meta.statements`) is in the
 * language the answer names for it.
 */
export function noteHtml(c: NoteContext, note: string): string {
  const said = c.meta.statements?.find((x) => x.text === note);
  if (said !== undefined) return noteSpan(said.textLanguage, esc(note));
  const own = inPageWords(c.lang, note);
  if (own !== null) return noteSpan(c.lang, own, kindsAttr(note));
  return noteSpan(noteLang(note), showsOriginal(c.lang) ? esc(note) : esc(note).replace(NOTE_GERMAN, (m) => `<span translate="no" lang="de">${m}</span>`));
}

/** A note the site says in its own words in every language, marked up as the page prints it, and its German text. */
export type OwnNote = { readonly html: string; readonly german: string };
/** Such a note; beside a translation stands the German text. */
export const ownNoteHtml = (lang: Lang, n: OwnNote): string => (showsOriginal(lang) ? "" : `${noteSpan(lang, n.html, kindsAttr(n.german))} `) + noteSpan("de", esc(n.german));

/** Whether a note is the condition of the traffic warning service (RVWD). */
export const isRvwd = (note: string): boolean => RVWD.test(note);

const GERMAN_WORDS = /(?<![\p{L}\p{N}])(?:der|die|das|und|nicht|ist|sind|für|von|zum|zur|den|dem|des|eine|ein|werden|wird|nur|mit|auf|bei|dürfen|daher)(?![\p{L}\p{N}])/gu;
const ENGLISH_WORDS = /(?<![\p{L}\p{N}])(?:the|of|and|is|are|to|for|by|with|without|any|not|only|may|be|its|these|this|from|under|shown)(?![\p{L}\p{N}])/gu;
const distinct = (text: string, words: RegExp): number => new Set(text.toLowerCase().match(words) ?? []).size;

/**
 * The language a note is written in, by its own words: a note keeps the language it is in (the publisher's German,
 * or the API's English), whatever language the answer's data is in (`meta.language` speaks of the data, not of the
 * notes). German when at least two distinct German function words stand outside its names and quotes; English when
 * at least two English ones do; null when neither, and the note then carries no language of its own.
 */
export function noteLang(note: string): "de" | "en" | null {
  const own = note.replace(NOTE_GERMAN, " ");
  if (distinct(own, GERMAN_WORDS) >= 2) return "de";
  if (distinct(own, ENGLISH_WORDS) >= 2) return "en";
  return null;
}


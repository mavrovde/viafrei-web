/**
 * Every time the site prints is Berlin wall time in the page's language
 * (CLAUDE.md: UTC stored, Europe/Berlin rendered; #380). One formatter per
 * call site shape, never `toLocaleString()` without a zone, which would print
 * the server's zone (UTC in the container) and be an hour or two wrong.
 */
import type { Lang } from "../site/pages.js";
import { dateTimeFormat } from "./intl-formats.js";

/**
 * The Intl tag of every site language — held equal to `@viafrei/ingest`'s
 * `SITE_INTL` by `test/lang-agreement.test.ts` (the shell may not import it):
 * European Portuguese and Cyrillic Serbian are the owner's choice (#764, #766).
 */
const ALL_TAGS = {
  de: "de-DE", en: "en-GB", ru: "ru-RU", bg: "bg-BG", uk: "uk-UA", ro: "ro-RO", tr: "tr-TR",
  fr: "fr-FR", es: "es-ES", nl: "nl-NL", pl: "pl-PL", it: "it-IT", lt: "lt-LT", cs: "cs-CZ", hu: "hu-HU", // el carries the 24-hour clock (-u-hc-h23)
  sk: "sk-SK", da: "da-DK", pt: "pt-PT", hr: "hr-HR", sr: "sr-Cyrl-RS", el: "el-GR-u-hc-h23", lv: "lv-LV",
} as const;
export const TAGS: Readonly<Record<Lang, string>> = ALL_TAGS;

/** An instant's Europe/Berlin calendar day, `YYYY-MM-DD`: never the UTC day. */
export const berlinDayOf = (at: Date): string => dateTimeFormat("en-CA", { timeZone: "Europe/Berlin", year: "numeric", month: "2-digit", day: "2-digit" }).format(at);

/** Ukrainian "at" before eleven: "об 11:23", every other hour "о 09:15"; no other language of the site writes " о 11:". */
export const atEleven = (text: string): string => text.replace(/(?<=^| )([оО]) (?=11:\d\d)/gu, "$1б ");

export function berlinTime(at: Date, lang: Lang): string {
  return dateTimeFormat(TAGS[lang], { timeZone: "Europe/Berlin", hour: "2-digit", minute: "2-digit", hour12: false }).format(at);
}

export function berlinDateTime(at: Date, lang: Lang): string {
  return atEleven(dateTimeFormat(TAGS[lang], {
    timeZone: "Europe/Berlin",
    day: "numeric",
    month: "long",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(at));
}

/**
 * The languages that decline the month in a date ("19. новембра", "19. novembrī") while Intl knows only its dictionary
 * form ("новембар", "novembris"): there a date inside a sentence is written in figures, "19. 11.", which is right in
 * every case. The other languages' month stays as it is, or Intl declines it ("19 ноября", "19. listopadu").
 */
const MONTH_IN_FIGURES: ReadonlySet<Lang> = new Set(["sr", "lv"]);

/** A Berlin day as it stands inside a sentence, before its time: "19 November", with its year when asked. */
export const dayInSentence = (at: Date, lang: Lang, withYear: boolean): string =>
  dateTimeFormat(TAGS[lang], { timeZone: "Europe/Berlin", day: "numeric", ...(MONTH_IN_FIGURES.has(lang) ? { month: "numeric" } : { month: "long" }), ...(withYear ? { year: "numeric" } : {}) }).format(at);

/**
 * A publication as its source states it, in the page's language: a date alone as that day, a time with its zone as the
 * Berlin moment; null for anything else (no such day, a time without a zone), so a caller never prints the raw value.
 */
export function publicationText(value: string, lang: Lang): string | null {
  const [day = "", time] = value.split("T");
  const midnight = /^\d{4}-\d{2}-\d{2}$/u.test(day) ? new Date(`${day}T00:00:00Z`) : null;
  // a day past its month's end would roll over into the next month
  if (midnight === null || Number.isNaN(midnight.getTime()) || midnight.toISOString().slice(0, 10) !== day) return null;
  if (time === undefined) return calendarDay(day, lang);
  const at = /(?:Z|[+-]\d{2}:\d{2})$/u.test(time) ? new Date(value) : null;
  return at === null || Number.isNaN(at.getTime()) ? null : berlinDateTime(at, lang);
}

/** A calendar day (`YYYY-MM-DD`, a release date) in the page's language — no time, so no zone question. */
export function calendarDay(day: string, lang: Lang): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) throw new Error(`calendarDay: '${day}' is not YYYY-MM-DD`);
  return dateTimeFormat(TAGS[lang], { timeZone: "UTC", day: "numeric", month: "long", year: "numeric" }).format(new Date(`${day}T00:00:00Z`));
}

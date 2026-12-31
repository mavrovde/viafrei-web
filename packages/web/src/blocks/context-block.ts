/**
 * What the blocks of a place's surroundings share (`city-traffic.ts`, `road-context.ts`, `features/place/coaches.ts`): the
 * readers of an answer's values, and the block itself. A block stands inside a card, under that card's own sources, with
 * its own head, credit and age, and it fails alone: a read that failed is its head with the card's error sentence.
 *
 * The three states of its read (`PlaceCardReads`): undefined, the API does not offer the operation (or the key may not
 * read it), so the block is absent and silent; null, the read failed; else the answer.
 */
import { esc } from "@viafrei/design";
import { PAGE_ROWS, pagedRows } from "../lib/card-rows.js";
import { dateTimeFormat, numberFormat } from "../lib/intl-formats.js";
import { calendarDay, publicationText, TAGS, berlinDayOf } from "../lib/dates.js";
import type { Lang } from "../site/pages.js";
import { berlinWhen, instant, staleHtml, type BlockRead } from "./common.js";
import { BLOCKS_COPY, fill } from "./copy.js";
import { mapPart } from "./map-app.js";
import { creditsFor } from "../shared/answer-credits.js";
import { distanceText } from "./place-fuel.js";
import { showsOriginal } from "../i18n/original.js";
import { oncePerText } from "../shared/credit-lines.js";
import { isObj, num, str } from "../shared/json.js";

export type Obj = Readonly<Record<string, unknown>>;
/** A catalogue's own word for a code of an answer: a code that is a name of `Object.prototype` reaches a function, which is no word. */
export const wordOf = (words: object, code: string | null): string | null => str((words as Obj)[code ?? ""]);
/** Whether the answer credits the family: a row without its source's line is not shown. */
export const credits = (r: BlockRead, family: unknown): family is string => r.meta.attribution.some((a) => a.family === family);
/** The parts of a row that say something, in order. */
export const joined = (parts: readonly string[]): string => parts.filter((p) => p !== "").join(" · ");
export const noteHtml = (text: string): string => `<p class="pcard__note">${esc(text)}</p>`;

/** A publisher's German words, quoted under `label` (none: as the publisher's wording); beyond the German page marked as German. */
export function quoteHtml(lang: Lang, label: string, said: string): string {
  if (showsOriginal(lang)) return `${esc(label)}: „${esc(said)}“`;
  const c = BLOCKS_COPY[lang].entries;
  return `${esc(`${label === "" ? c.wording : label}, ${c.inGerman}`)}: <q lang="de">${esc(said)}</q>`;
}

/** How far a row is and where it lies on the map. */
export function whereHtml(lang: Lang, x: Obj): string {
  const m = num(x["distanceM"]);
  const at = isObj(x["location"]) ? x["location"] : {};
  const far = m === null ? "" : ` · ${esc(distanceText(lang, m))}`;
  return `${far}${mapPart(lang, num(at["lat"]), num(at["lon"]))}`;
}

/** A text with its first letter in upper case, as the start of a line or a sentence. Greek keeps the accent there, which its rule for whole words in capitals takes away. */
export const capital = (lang: Lang, t: string): string => `${lang === "el" ? t.charAt(0).toUpperCase() : t.charAt(0).toLocaleUpperCase(TAGS[lang])}${t.slice(1)}`;
/** A line of a row under its first; "" for one that says nothing. */
export const lineHtml = (lang: Lang, text: string): string => (text === "" ? "" : ` <span class="pcard__sub">${esc(capital(lang, text))}</span>`);

/** The circle a block was read in, a whole number without a needless ",0": "1,5 km", "1 km", "500 m". */
export function radiusText(lang: Lang, metres: number): string {
  const [n, unit] = metres < 1000 ? [metres, "m"] : [metres / 1000, "km"];
  return `${numberFormat(TAGS[lang], { maximumFractionDigits: 1 }).format(n)} ${unit}`;
}

/** The Berlin clock of an instant. */
export const clockOf = (lang: Lang, d: Date): string => dateTimeFormat(TAGS[lang], { timeZone: "Europe/Berlin", hour: "2-digit", minute: "2-digit" }).format(d);
/** A day an answer states (`YYYY-MM-DD`) in the page's words; null when it states none. */
export const dayOf = (lang: Lang, v: unknown): string | null => (typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/u.test(v) ? publicationText(v, lang) : null);

/** The age of what a block shows: "as of" its oldest instant, so no row is older than the line says; "" when none is stated. */
export function ageHtml(lang: Lang, instants: readonly unknown[], now: Date): string {
  const at = instants.flatMap((v) => instant(v)?.getTime() ?? []);
  return at.length === 0 ? "" : noteHtml(fill(BLOCKS_COPY[lang].place.city.traffic.asOf, { t: berlinWhen(lang, new Date(Math.min(...at)), now) }));
}

/** A year that stands for "no date" where a source writes one: the first and the last its system knows. */
const PLACEHOLDER_YEAR = /^(?:000[01]|9999)-/u;
/** A day in the calendar (`YYYY-MM-DD`) that dates something; a placeholder dates nothing. */
const realDay = (v: unknown): string | null => (typeof v === "string" && dayOf("de", v) !== null && !PLACEHOLDER_YEAR.test(v) ? v : null);
/** The Berlin day of an instant; null where that is no real day. */
function realDayOf(v: unknown): string | null {
  const at = instant(v);
  // a year before the first is written without its era, as if it were one of ours
  return at === null || at.getUTCFullYear() < 1 ? null : realDay(berlinDayOf(at));
}

/** The day WE last read an entry: `lastReadAt`; `publishedSeenAt`, all an older API sends, is a read of ours too, never a date of the publisher's. */
const readDay = (x: Obj): string | null => realDayOf(x["lastReadAt"]) ?? realDayOf(x["publishedSeenAt"]);

/**
 * The publisher's own day of an entry in Berlin, or null where it states none: `providerUpdatedAt`, else its
 * `facts.data_of`. A placeholder is no day, nor is one after the day we read the entry: the next of the two is asked.
 */
export function statedDay(x: Obj): string | null {
  const read = readDay(x);
  const days = [realDayOf(x["providerUpdatedAt"]), realDay(isObj(x["facts"]) ? x["facts"]["data_of"] : null)];
  return days.find((day) => day !== null && (read === null || day <= read)) ?? null;
}

/**
 * The day WE last read the rows ("Liste gelesen am 24. Dezember 2026"): the oldest, so no row was read earlier than the
 * words say. "" when none is stated.
 */
function readText(lang: Lang, rows: readonly Obj[]): string {
  const [first, ...rest] = rows.flatMap((x) => readDay(x) ?? []);
  return first === undefined ? "" : fill(BLOCKS_COPY[lang].place.city.readOn, { t: calendarDay(rest.reduce((a, b) => (b < a ? b : a), first), lang) });
}

/** The dates of a list, each said for what it is. */
type ListDates = {
  /** The publisher's day behind one entry (escaped); "" where the list says it for all, and for an entry that states none. */
  readonly row: (x: Obj) => string;
  /** The line under the list: the publisher's day where every entry has the same one, and the day we read the list. */
  readonly line: string;
};
/** The one place that says how old a published list is: no entry is given a date that is not its own. */
export function listDates(lang: Lang, rows: readonly Obj[]): ListDates {
  const said = (day: string): string => fill(BLOCKS_COPY[lang].place.city.stated, { t: calendarDay(day, lang) });
  const days = new Set(rows.map(statedDay));
  const [one = null] = days.size === 1 ? days : [];
  const all = one === null ? "" : said(one);
  const row = (x: Obj): string => {
    const day = all === "" ? statedDay(x) : null;
    return day === null ? "" : ` · ${esc(said(day))}`;
  };
  const line = joined([all, readText(lang, rows)].map((t) => capital(lang, t)));
  return { row, line: line === "" ? "" : noteHtml(line) };
}

/**
 * A block's rows, the first page in view and only later pages folded. The list is named by its block's head, which also
 * keeps its rows out of the card's own count in the jump links (that one counts the card's rows alone).
 */
export const rowsHtml = (lang: Lang, rows: readonly string[], id: string): string =>
  rows.length === 0 ? "" : pagedRows(lang, rows, `<ul class="pcard__list" aria-labelledby="${esc(id)}">`, PAGE_ROWS, `${id}-rest`);
export const headHtml = (id: string, text: string): string => `<p class="pcard__subhead" id="${esc(id)}">${esc(text)}</p>`;

/** The block of a read that failed: its head and the card's own error sentence, and no claim about the place. */
export const failedBlock = (lang: Lang, id: string, head: string): string => `<div>${headHtml(id, head)}${noteHtml(BLOCKS_COPY[lang].place.error)}</div>`;

/** The families whose credit line the block prints: two of one publisher that say the same line (a site list and its counts) are credited once. */
const creditedOnce = (r: BlockRead, families: ReadonlySet<string>): ReadonlySet<string> => new Set(oncePerText(r.meta, r.meta.attribution.filter((a) => families.has(a.family))).map((a) => a.family));

/** A block with its stale line and the credits of the families it shows; "" for a block with nothing to show. */
export const blockHtml = (lang: Lang, r: BlockRead, now: Date, body: string, families: ReadonlySet<string>, after = ""): string =>
  body === "" ? "" : `<div>${body}${staleHtml(lang, r, now)}${creditsFor(lang, r, creditedOnce(r, families))}${after}</div>`;

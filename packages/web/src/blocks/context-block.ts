/**
 * What the blocks of a place's surroundings share (`city-traffic.ts`, `road-context.ts`, `coach-departures.ts`): the
 * readers of an answer's values, and the block itself. A block stands inside a card, under that card's own sources, with
 * its own head, credit and age, and it fails alone: a read that failed is its head with the card's error sentence.
 *
 * The three states of its read (`PlaceCardReads`): undefined, the API does not offer the operation (or the key may not
 * read it), so the block is absent and silent; null, the read failed; else the answer.
 */
import { esc } from "@viafrei/design";
import { PAGE_ROWS, pagedRows } from "../lib/card-rows.js";
import { dateTimeFormat, numberFormat } from "../lib/intl-formats.js";
import { calendarDay, publicationText, TAGS } from "../lib/dates.js";
import type { Lang } from "../site/pages.js";
import { berlinDayOf, berlinWhen, instant, staleHtml, type BlockRead } from "./common.js";
import { BLOCKS_COPY, fill } from "./copy.js";
import { mapPart } from "./map-app.js";
import { creditsFor } from "./motorway-layers.js";
import { distanceText } from "./place-fuel.js";
import { showsOriginal } from "../i18n/original.js";

export type Obj = Readonly<Record<string, unknown>>;
export const isObj = (v: unknown): v is Obj => typeof v === "object" && v !== null && !Array.isArray(v);
export const objs = (v: unknown): readonly Obj[] => (Array.isArray(v) ? v.filter(isObj) : []);
export const str = (v: unknown): string | null => (typeof v === "string" && v.trim() !== "" ? v.trim() : null);
export const num = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? v : null);
export const nameHtml = (n: string): string => `<span translate="no">${esc(n)}</span>`;
/** A catalogue's own word for a code of an answer: a code never reaches a name of `Object.prototype`. */
export const wordOf = (words: object, code: string | null): string | null => (code !== null && Object.hasOwn(words, code) ? str((words as Obj)[code]) : null);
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

/** A text with its first letter in upper case, as the start of a line or a sentence. */
export const capital = (lang: Lang, t: string): string => `${t.charAt(0).toLocaleUpperCase(TAGS[lang])}${t.slice(1)}`;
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

/**
 * The day WE last read the rows, in words that say so ("Liste gelesen am 24. Dezember 2026"): the oldest, so no row was read
 * earlier than the line says. For an instant the API gives of our read and not of the publisher's: `publishedSeenAt` moves
 * at every read of an unchanged list, however old the list is. "" when none is stated.
 */
export function readHtml(lang: Lang, instants: readonly unknown[]): string {
  const at = instants.flatMap((v) => instant(v)?.getTime() ?? []);
  return at.length === 0 ? "" : noteHtml(capital(lang, fill(BLOCKS_COPY[lang].place.city.readOn, { t: calendarDay(berlinDayOf(new Date(Math.min(...at))), lang) })));
}

/** The publisher's own day of an entry (`facts.data_of`, `YYYY-MM-DD`), or null where it states none. */
export const statedDay = (x: Obj): string | null => {
  const day = isObj(x["facts"]) ? str(x["facts"]["data_of"]) : null;
  return dayOf("de", day) === null ? null : day;
};

/** The date of a list, and which date it is: the publisher's ("Stand", the oldest) where every row states it, else the day we read it. */
export function listDateHtml(lang: Lang, rows: readonly Obj[]): string {
  // ISO days: the first in order is the oldest
  const days = rows.flatMap((x) => statedDay(x) ?? []).sort((a, b) => Number(a > b) - Number(a < b));
  const [oldest] = days;
  if (oldest === undefined || days.length < rows.length) return readHtml(lang, rows.map((x) => x["publishedSeenAt"]));
  return noteHtml(capital(lang, fill(BLOCKS_COPY[lang].place.city.traffic.asOf, { t: calendarDay(oldest, lang) })));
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

/** The families whose credit line the block prints: two families of one publisher with one line (a site list and its counts) are credited once. */
function creditedOnce(r: BlockRead, families: ReadonlySet<string>): ReadonlySet<string> {
  const lines = new Map<string, string>();
  for (const a of r.meta.attribution) {
    const line = JSON.stringify([a.text, a.sourceUrl, a.licenceUrl]);
    if (families.has(a.family) && !lines.has(line)) lines.set(line, a.family);
  }
  return new Set(lines.values());
}

/** A block with its stale line and the credits of the families it shows; "" for a block with nothing to show. */
export const blockHtml = (lang: Lang, r: BlockRead, now: Date, body: string, families: ReadonlySet<string>, after = ""): string =>
  body === "" ? "" : `<div>${body}${staleHtml(lang, r, now)}${creditsFor(lang, r, creditedOnce(r, families))}${after}</div>`;

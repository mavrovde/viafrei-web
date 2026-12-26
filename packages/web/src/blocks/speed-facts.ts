/**
 * What a town states of a place where it checks the speed beyond where it is (API 2.26.0, viafrei-api#547): what it
 * counted, always with the period, why it checks there, its page, and the office that answers questions. Shared by the
 * place page's card and a motorway's. A count tells of its period alone, never that a camera stands there now, and a
 * value the town does not publish is left out, never a nought.
 */
import { esc } from "@viafrei/design";
import { numberFormat } from "../lib/intl-formats.js";
import { calendarDay, TAGS } from "../lib/dates.js";
import type { Lang } from "../site/pages.js";
import { noteHtml, quoteHtml, type Obj } from "./context-block.js";
import { BLOCKS_COPY } from "./copy.js";
import { isObj, num, str } from "../shared/json.js";
import { nameHtml } from "../shared/html.js";

const DAY = /^\d{4}-\d{2}-\d{2}$/u;

/** "Fälle: 5.000 (2024)": a whole calendar year by its number, else the first and last day; null where nothing is counted or the period is not stated. */
export function countsText(lang: Lang, v: unknown): string | null {
  if (!isObj(v)) return null;
  const [from, to] = [str(v["from"]), str(v["to"])];
  if (from === null || to === null || !DAY.test(from) || !DAY.test(to)) return null;
  const words = BLOCKS_COPY[lang].place.speed.counts;
  const said = (["checks", "vehicles", "violations", "cases"] as const).flatMap((k) => {
    const n = num(v[k]);
    return n === null ? [] : [`${words[k]}: ${numberFormat(TAGS[lang]).format(n)}`];
  });
  if (said.length === 0) return null;
  const year = from.slice(0, 4);
  const days = from === to ? calendarDay(from, lang) : `${calendarDay(from, lang)} – ${calendarDay(to, lang)}`;
  return `${said.join(", ")} (${from === `${year}-01-01` && to === `${year}-12-31` ? year : days})`;
}

/** The page a row names; null for none and for an address that is no web address. */
const pageOf = (x: Obj): string | null => {
  const url = str(x["publisherUrl"]);
  return url !== null && /^https?:\/\//iu.test(url) ? url : null;
};
const pageHtml = (lang: Lang, url: string): string => `<a href="${esc(url)}" target="_blank" rel="noopener noreferrer external">${esc(BLOCKS_COPY[lang].place.speed.page)}</a>`;

/** The pages of the towns that name one page for all their rows, by town ("" for none stated): said once below the list, never on each row. */
function townPages(rows: readonly Obj[]): ReadonlyMap<string, string> {
  const pages = new Map<string, Set<string>>();
  for (const x of rows) {
    const page = pageOf(x);
    if (page === null) continue;
    const town = str(x["municipality"]) ?? "";
    pages.set(town, (pages.get(town) ?? new Set()).add(page));
  }
  return new Map([...pages].flatMap(([town, all]) => (all.size === 1 ? [[town, [...all][0]!] as const] : [])));
}

/** Of the list `rows`: a row's own page, where its town names several; null where the town's one page stands below. */
export function ownPageOf(rows: readonly Obj[]): (x: Obj) => string | null {
  const shared = townPages(rows);
  return (x) => (shared.has(str(x["municipality"]) ?? "") ? null : pageOf(x));
}

const wordFor = (words: Readonly<Record<string, string>>, code: string | null): string | null => (code !== null && code in words ? (words[code] ?? null) : null);
/** What checks at a location (null for a kind without a word), and what of: what it checks and the limits. */
export function checkWordsOf(lang: Lang, x: Obj): { readonly kind: string | null; readonly facts: readonly string[] } {
  const s = BLOCKS_COPY[lang].place.speed;
  const [limit, lorry] = [num(x["limitKmh"]), num(x["lorryLimitKmh"])];
  const facts = [wordFor(s.enforces, str(x["enforces"])), limit === null ? null : `${String(limit)} km/h`, lorry === null ? null : `${s.hgv} ${String(lorry)} km/h`];
  return { kind: wordFor(s.kinds, str(x["kind"])), facts: facts.filter((t) => t !== null) };
}

/** What a town states of a row: its counts, its reason in its own German words, and the row's own page (`ownPageOf`). */
export type SpeedFacts = { readonly counts: string | null; readonly reason: string | null; readonly page: string | null };
export const speedFactsOf = (lang: Lang, x: Obj, page: string | null): SpeedFacts => ({ counts: countsText(lang, x["counts"]), reason: str(x["reason"]), page });
/** Those stated, in this order, each HTML. */
export const speedFactsHtml = (lang: Lang, f: SpeedFacts): readonly string[] =>
  [esc(f.counts ?? ""), f.reason === null ? "" : quoteHtml(lang, BLOCKS_COPY[lang].place.speed.reason, f.reason), f.page === null ? "" : pageHtml(lang, f.page)].filter((t) => t !== "");

/**
 * What stands once below the rows: that figures tell of past checks and of no camera of today, the page of each town,
 * and each office once with the town it answers for, however many rows name it.
 */
export function speedNotesHtml(lang: Lang, rows: readonly Obj[]): string {
  const s = BLOCKS_COPY[lang].place.speed;
  const past = rows.some((x) => x["basis"] === "yearly_statistic" || x["basis"] === "check_log") ? noteHtml(s.past) : "";
  const ofTown = (town: string): string => (town === "" ? "" : ` (${nameHtml(town)})`);
  const pages = [...townPages(rows)].map(([town, page]) => `<p class="pcard__note">${pageHtml(lang, page)}${ofTown(town)}</p>`);
  const offices = rows.flatMap((x) => {
    const office = isObj(x["office"]) ? x["office"] : {};
    const contact = [str(office["phone"]), str(office["email"])].filter((t): t is string => t !== null).map(nameHtml).join(", ");
    return contact === "" ? [] : [`<p class="pcard__note">${esc(s.office)}${ofTown(str(x["municipality"]) ?? "")}: ${contact}</p>`];
  });
  return past + pages.join("") + [...new Set(offices)].join("");
}

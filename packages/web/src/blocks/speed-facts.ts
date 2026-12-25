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
import { isObj, nameHtml, noteHtml, num, str, type Obj } from "./context-block.js";
import { BLOCKS_COPY } from "./copy.js";
import { showsOriginal } from "../i18n/original.js";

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

/** The town's reason in its own German words, marked so on every other page; "" for none. */
export function reasonHtml(lang: Lang, x: Obj): string {
  const own = str(x["reason"]);
  if (own === null) return "";
  const label = BLOCKS_COPY[lang].place.speed.reason;
  return showsOriginal(lang) ? `${esc(label)}: „${esc(own)}“` : `${esc(`${label}, ${BLOCKS_COPY[lang].entries.inGerman}`)}: <q lang="de">${esc(own)}</q>`;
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

/** A row's facts in order, each HTML: the counts, the reason, and its own page (`ownPageOf`). */
export function speedFactsHtml(lang: Lang, x: Obj, page: string | null): readonly string[] {
  return [esc(countsText(lang, x["counts"]) ?? ""), reasonHtml(lang, x), page === null ? "" : pageHtml(lang, page)].filter((t) => t !== "");
}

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

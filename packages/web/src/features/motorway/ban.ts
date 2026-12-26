/** The lorry ban's outlook (`getLorryBanOutlook`) over the road's Länder, an exit page's over its junction's. */
import { esc } from "@viafrei/design";
import { berlinWhen, type BlockRead } from "../../blocks/common.js";
import { BLOCKS_COPY, fill } from "../../blocks/copy.js";
import type { RoadJunction } from "../../blocks/motorway-first.js";
import { berlinDayOf, TAGS } from "../../lib/dates.js";
import { dateTimeFormat } from "../../lib/intl-formats.js";
import { isObj } from "../../shared/json.js";
import type { Lang } from "../../site/pages.js";
import { calendarDay, citedHtml } from "./rules.js";

/** A ban day as viafrei-api's `LorryBanDay` states it (the fields this page says). */
type BanDay = { readonly date: string; readonly holiday: string | null; readonly states: readonly string[]; readonly wholeRoute: boolean; readonly untilLocal: string };

/** viafrei-api's `LorryOutlookData` (the fields this page says). */
export type BanOutlook = { readonly now: BanDay | null; readonly next: readonly BanDay[]; readonly summerSaturdays: readonly string[]; readonly reviewedOn: string };

const LAND_KEY = /^(?:0[1-9]|1[0-6])$/u;

/**
 * The Länder the outlook is asked for (today's `sectionLands`): an exit page's junction's Land, else every Land of the
 * road's junctions in route order; null when the page knows none ("where" would be a guess).
 */
export function banStatesOf(junctions: readonly Pick<RoadJunction, "state">[], exit: Pick<RoadJunction, "state"> | null): string | null {
  const own = exit?.state ?? null;
  const states = own !== null && LAND_KEY.test(own) ? [own] : [...new Set(junctions.map((j) => j.state ?? "").filter((s) => LAND_KEY.test(s)))];
  return states.length === 0 ? null : states.join(",");
}

export const banOf = (r: BlockRead | null | undefined): BanOutlook | null => (isObj(r?.data) ? (r.data as unknown as BanOutlook) : null);

/** A calendar day as a weekday and a date in the page's language, with its year when not `now`'s (today's `banDayText`). */
function banDayText(lang: Lang, day: string, now: Date): string {
  const d = new Date(`${day}T12:00:00Z`);
  const year = day.slice(0, 4) === berlinDayOf(now).slice(0, 4) ? {} : { year: "numeric" as const };
  return dateTimeFormat(TAGS[lang], { timeZone: "Europe/Berlin", weekday: "long", day: "numeric", month: "long", ...year }).format(d);
}

function banLandsText(lang: Lang, states: readonly string[]): string {
  const names = BLOCKS_COPY[lang].entries.lands as Readonly<Record<string, string>>;
  return states.flatMap((s) => (names[s] === undefined ? [] : [names[s]])).join(", ");
}

/** A holiday's name; a key this copy does not hold is said by its key, never left blank. */
function holidayName(lang: Lang, key: string): string {
  return (BLOCKS_COPY[lang].mw.ban.holiday as Readonly<Record<string, string>>)[key] ?? key;
}

function banDayPhrase(lang: Lang, d: BanDay, now: Date): string {
  const c = BLOCKS_COPY[lang].mw.ban;
  const day = banDayText(lang, d.date, now);
  if (d.holiday === null) return day;
  const why = holidayName(lang, d.holiday);
  return d.wholeRoute ? fill(c.dayWhy, { day, why }) : fill(c.dayLands, { day, why, lands: banLandsText(lang, d.states) });
}

/** The outlook in sentences (today's `lorryOutlookText`): today's ban while it holds, the next ban days, the holiday-season Saturdays. */
export function banSentences(lang: Lang, o: BanOutlook, now: Date): string[] {
  const c = BLOCKS_COPY[lang].mw.ban;
  const out: string[] = [];
  if (o.now !== null) {
    const why = o.now.holiday === null ? c.sunday : holidayName(lang, o.now.holiday);
    const t = berlinWhen(lang, new Date(o.now.untilLocal), now);
    out.push(o.now.wholeRoute ? fill(c.now, { why, t }) : fill(c.nowLands, { why, t, lands: banLandsText(lang, o.now.states) }));
  }
  if (o.next.length > 0) out.push(fill(o.next.length === 1 ? c.nextOne : c.next, { list: o.next.map((d) => banDayPhrase(lang, d, now)).join("; ") }));
  if (o.summerSaturdays.length > 0) out.push(fill(c.summer, { days: o.summerSaturdays.map((d) => banDayText(lang, d, now)).join(", ") }));
  return out;
}

/** The rules block's lorry part (today's `rulesBlockHtml`): the head, the rule, the outlook, the Länder note and the holidays' review day; "" without an answer. */
export function lorryBanHtml(lang: Lang, r: BlockRead | null | undefined, now: Date): string {
  const o = banOf(r);
  if (o === null) return "";
  const c = BLOCKS_COPY[lang].mw.ban;
  return (
    `<h3 class="motorway__h">${esc(c.head)}</h3><p>${citedHtml(c.scope)}</p>` +
    banSentences(lang, o, now)
      .map((x) => `<p>${esc(x)}</p>`)
      .join("") +
    `<p class="motorway__note">${esc(c.landsNote)} ${citedHtml(fill(c.reviewed, { d: calendarDay(lang, o.reviewedOn) }))}</p>`
  );
}

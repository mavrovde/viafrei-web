/** The tiles' words for numbers, spans and moments, in the page's language. */
import { esc } from "@viafrei/design";
import { TAGS, berlinDayOf } from "../../lib/dates.js";
import { dateTimeFormat, numberFormat } from "../../lib/intl-formats.js";
import { nameHtml } from "../../shared/html.js";
import type { Lang } from "../../site/pages.js";
import { tt, type TileKey } from "../copy.js";
import type { NowSeen } from "../germany-now.js";
import { JUST_NOW_S } from "./rules.js";

/** A whole number. */
export const intl = (lang: Lang, n: number): string => numberFormat(TAGS[lang], { maximumFractionDigits: 0 }).format(n);

/** A share as the tiles print it: the number, a space, the per-cent sign. */
export const percent = (n: number): string => `${String(n)} %`;

/** A span as a number and a unit, coarse on purpose (the main app's `span`), with the decimal comma but in English. */
export function duration(lang: Lang, seconds: number): string {
  const v = Math.max(0, seconds);
  let amount: string;
  let unit: string;
  if (v < 90) [amount, unit] = [String(v), "s"];
  else if (v < 5400) [amount, unit] = [String(Math.round(v / 60)), "min"];
  else if (v < 172_800) [amount, unit] = [(v / 3600).toFixed(1), "h"];
  else [amount, unit] = [(v / 86_400).toFixed(1), "d"];
  return `${lang === "en" ? amount : amount.replace(".", ",")} ${unit}`;
}

/** How long ago the figure was seen. */
export function ageWords(lang: Lang, seen: NowSeen): string {
  if (seen.ageS === null) return tt(lang, "tile.never");
  if (seen.ageS < JUST_NOW_S) return tt(lang, "tile.justNow");
  return tt(lang, "tile.ago", { d: duration(lang, seen.ageS) });
}

const dayDelta = (at: Date, ref: Date): number => Math.round((Date.parse(berlinDayOf(at)) - Date.parse(berlinDayOf(ref))) / 86_400_000);

/** A Berlin moment with the year only when it is not this year's. */
export function berlinMoment(lang: Lang, d: Date, ref: Date): string {
  const year = berlinDayOf(d).slice(0, 4) !== berlinDayOf(ref).slice(0, 4) ? { year: "numeric" as const } : {};
  return dateTimeFormat(TAGS[lang], { timeZone: "Europe/Berlin", day: "numeric", month: "short", ...year, hour: "2-digit", minute: "2-digit" }).format(d);
}

/** The Berlin clock time on the same day, else the moment. */
export function berlinClock(lang: Lang, d: Date, ref: Date): string {
  if (berlinDayOf(d) !== berlinDayOf(ref)) return berlinMoment(lang, d, ref);
  return dateTimeFormat("en-GB", { timeZone: "Europe/Berlin", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(d);
}

/** "today at 14:05", "yesterday at …", a weekday within the week, else the date (the main app's `momentText`). */
export function momentText(lang: Lang, d: Date, ref: Date): string {
  const time = dateTimeFormat(TAGS[lang], { timeZone: "Europe/Berlin", hour: "2-digit", minute: "2-digit" }).format(d);
  const delta = dayDelta(d, ref);
  if (delta === 0) return tt(lang, "moment.today", { t: time });
  if (delta === -1) return tt(lang, "moment.yesterday", { t: time });
  if (delta === 1) return tt(lang, "moment.tomorrow", { t: time });
  if (delta >= -6 && delta <= 6) return tt(lang, "moment.weekday", { w: dateTimeFormat(TAGS[lang], { timeZone: "Europe/Berlin", weekday: "long" }).format(d), t: time });
  return tt(lang, "moment.date", { d: dateTimeFormat(TAGS[lang], { timeZone: "Europe/Berlin", day: "numeric", month: "long", year: "numeric" }).format(d), t: time });
}

/** A tile string with HTML slots: the words escaped, each slot put in as it is. */
export function fillTile(lang: Lang, key: TileKey, slots: Readonly<Record<string, string>>, vars: Readonly<Record<string, string | number>> = {}): string {
  const keys = Object.keys(slots);
  let out: string = esc(tt(lang, key, { ...vars, ...Object.fromEntries(keys.map((k, i) => [k, `\u0000${i}\u0000`])) }));
  keys.forEach((k, i) => {
    out = out.replace(`\u0000${i}\u0000`, () => slots[k] ?? "");
  });
  return out;
}

/** A name, linked where it has a page. */
export const nameLink = (n: string, href: string | null): string => (href === null ? nameHtml(n) : `<a href="${esc(href)}" translate="no">${esc(n)}</a>`);

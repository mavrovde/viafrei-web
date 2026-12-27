/** Numbers, spans and Berlin moments as every part of the site writes them, in the page's language. */
import { tt } from "../home/copy.js";
import { TAGS, berlinDayOf } from "../lib/dates.js";
import { dateTimeFormat, numberFormat } from "../lib/intl-formats.js";
import type { Lang } from "../site/pages.js";

/** A whole number. */
export const intl = (lang: Lang, n: number): string => numberFormat(TAGS[lang], { maximumFractionDigits: 0 }).format(n);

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

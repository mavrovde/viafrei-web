/** What a place states in OpenStreetMap's notation, in the page's words where they are the plain ones: a condition ("no @ (stay < 2 hours)"), and days with their times ("Mo-Fr 08:00-18:00"). */
import { esc } from "@viafrei/design";
import { BLOCKS_COPY } from "../../blocks/copy.js";
import { showsOriginal } from "../../i18n/original.js";
import { TAGS } from "../../lib/dates.js";
import { numberFormat } from "../../lib/intl-formats.js";
import { nameHtml } from "../../shared/html.js";
import type { Lang } from "../../site/pages.js";

/** A publisher's own words, mostly German: quoted, and marked as German on a page in another language. */
export const saidHtml = (lang: Lang, text: string): string => (showsOriginal(lang) ? `„${esc(text)}“` : `<q lang="de">${esc(text)}</q>`);

/** "2 hours", "3 days": in the largest unit that holds it whole. */
export function durationText(lang: Lang, minutes: number): string {
  const [n, unit] = minutes % 1440 === 0 ? [minutes / 1440, "day"] : minutes % 60 === 0 ? [minutes / 60, "hour"] : [minutes, "minute"];
  return numberFormat(TAGS[lang], { style: "unit", unit, unitDisplay: "long" }).format(n);
}

/** "Mo–Fr", "Mo, Mi": days of the week (0 is Monday) that follow each other as a span, from three on. */
export function daysText(lang: Lang, days: readonly number[]): string {
  const { days: words } = BLOCKS_COPY[lang].place.rc.streetParking;
  const week = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"] as const;
  const word = (i: number): string => words[week[i] ?? "daily"];
  if (days.length === week.length) return words.daily;
  const runs: number[][] = [];
  for (const d of days) {
    const last = runs.at(-1);
    if (last !== undefined && last.at(-1) === d - 1) last.push(d);
    else runs.push([d]);
  }
  return runs.map((r) => (r.length > 2 ? `${word(r[0] ?? 0)}–${word(r.at(-1) ?? 0)}` : r.map(word).join(", "))).join(", ");
}

const DAYS = ["Mo", "Tu", "We", "Th", "Fr", "Sa", "Su"];
const DAY = `(?:${DAYS.join("|")})`;
const TIMES = String.raw`\d{1,2}:\d{2} ?- ?\d{1,2}:\d{2}`;
/** The days, a public holiday among them, then the times; either may be missing. */
const RULE = new RegExp(`^((?:${DAY}(?:-${DAY})?|PH)(?:, ?(?:${DAY}(?:-${DAY})?|PH))*)?(?:(?:^| )(${TIMES}(?:, ?${TIMES})*))?$`, "u");
/** Plain days and times in the page's words, "Mon–Fri 08:00–18:00"; null for a text that says anything else. */
export function timesText(lang: Lang, stated: string): string | null {
  const rules = stated.split(";").map((t) => t.trim()).filter((t) => t !== "").map((t) => {
    const m = RULE.exec(t);
    if (m === null) return null;
    const named = (m[1] ?? "").split(",").map((d) => d.trim()).filter((d) => d !== "");
    const days = named.filter((d) => d !== "PH").flatMap((d) => {
      const [from = 0, to = from] = d.split("-").map((x) => DAYS.indexOf(x));
      return Array.from({ length: ((to - from + 7) % 7) + 1 }, (_, i) => (from + i) % 7);
    });
    const on = [days.length === 0 ? "" : daysText(lang, [...new Set(days)].sort((a, b) => a - b)), named.includes("PH") ? BLOCKS_COPY[lang].facts.holidays : ""].filter((x) => x !== "").join(", ");
    return [on, (m[2] ?? "").replace(/ ?- ?/gu, "–").replace(/, ?/gu, ", ")].filter((x) => x !== "").join(" ");
  });
  return rules.length === 0 || rules.includes(null) ? null : rules.join("; ");
}

/** Whether a time is all the time: "24/7", every day from midnight to midnight. */
export const isAlways = (when: string): boolean => /^(?:24\/7|(?:Mo-Su(?:, ?PH)? ?)?00:00 ?- ?24:00)$/u.test(when.trim());

/** One statement: its value, and when it holds; `when` null: it holds otherwise. */
type Part = { readonly value: string; readonly when: string | null };
const PART = /^([a-z_]+)(?: ?@ ?(?:\(([^()]+)\)|([^()]+)))?$/u;
/** The statements of a text; null when one cannot be read, or two hold whenever no other does. */
export function partsOf(stated: string): readonly Part[] | null {
  const parts = (stated.replace(/\s+/gu, " ").match(/(?:[^;()]|\([^()]*\)|[()])+/gu) ?? []).map((t) => t.trim()).filter((t) => t !== "").map((t): Part | null => {
    const [, value, inside, plain] = PART.exec(t) ?? [];
    return value === undefined ? null : { value, when: (inside ?? plain)?.trim() ?? null };
  });
  const read = parts.filter((p) => p !== null);
  return read.length === 0 || read.length < parts.length || read.filter((p) => p.when === null).length > 1 ? null : read;
}

/** The words for a minute, an hour and a day; a length in any other unit stands as it was stated. */
const MINUTES: ReadonlyMap<string, number> = new Map([
  ...["min", "mins", "minute", "minutes"].map((w) => [w, 1] as const),
  ...["h", "hr", "hrs", "hour", "hours"].map((w) => [w, 60] as const),
  ...["d", "day", "days"].map((w) => [w, 1440] as const),
]);
const STAY = /^stay ?([<>]=?) ?(\d{1,4}) ?([a-z]+)$/iu;
/** When a statement holds: a length of stay or plain days and times in the page's words, all else as it was stated. */
function whenHtml(lang: Lang, when: string): string {
  const [, sign = "", n, unit = ""] = STAY.exec(when) ?? [];
  const minutes = MINUTES.get(unit.toLowerCase());
  if (minutes !== undefined) return esc(`${BLOCKS_COPY[lang].facts.stay} ${sign} ${durationText(lang, Number(n) * minutes)}`);
  const times = timesText(lang, when);
  return times === null ? nameHtml(when) : esc(times);
}

/** What holds otherwise, then each statement with its condition. `word`: a value's words as markup, null for one the site has none for: then the whole stands as it was stated. */
export function conditionHtml(lang: Lang, stated: string, word: (value: string) => string | null): string {
  const parts = partsOf(stated) ?? [];
  const said = [...parts.filter((p) => p.when === null), ...parts.filter((p) => p.when !== null)].map(({ value, when }) => {
    const name = word(value);
    return name === null || when === null ? name : `${name}: ${whenHtml(lang, when)}`;
  });
  return said.length === 0 || said.includes(null) ? nameHtml(stated.replace(/\s+/gu, " ").trim()) : said.join(" · ");
}

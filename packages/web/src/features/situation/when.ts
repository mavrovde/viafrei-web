/** The entry's time, in words. */
import { BLOCKS_COPY, fill } from "../../blocks/copy.js";
import { TAGS } from "../../lib/dates.js";
import { dateTimeFormat, relativeTimeFormat } from "../../lib/intl-formats.js";
import type { Lang } from "../../site/pages.js";
import { phaseNow, phaseOf, rowNow } from "./phase.js";
import type { Situation } from "./situation.js";

/** "Mi., 29. Okt., 20:00" in Berlin, with the year when it is not `now`'s. */
export function weekdayWhen(lang: Lang, d: Date, now: Date): string {
  const year = (x: Date): string => dateTimeFormat("en-CA", { timeZone: "Europe/Berlin", year: "numeric" }).format(x);
  const y: Intl.DateTimeFormatOptions = year(d) === year(now) ? {} : { year: "numeric" };
  return dateTimeFormat(TAGS[lang], { timeZone: "Europe/Berlin", weekday: "short", day: "numeric", month: "short", ...y, hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(d);
}

/** "in 3 hours", "in 6 days", "2 days ago": minutes under an hour and a half, hours under a day and a half, else days. */
function relativeHint(lang: Lang, d: Date, now: Date): string {
  const s = (d.getTime() - now.getTime()) / 1000;
  const f = relativeTimeFormat(TAGS[lang], { numeric: "auto" });
  if (Math.abs(s) < 90 * 60) return f.format(Math.round(s / 60), "minute");
  if (Math.abs(s) < 36 * 3600) return f.format(Math.round(s / 3600), "hour");
  return f.format(Math.round(s / 86400), "day");
}

/** A window with its weekdays: from its start to its end, or that no end is reported; its end alone where no start is stated. */
function spanText(lang: Lang, from: number | null, until: number | null, now: Date): string {
  const c = BLOCKS_COPY[lang].entries.when;
  if (from === null) return until === null ? c.unknown : fill(c.until, { b: weekdayWhen(lang, new Date(until), now) });
  const a = weekdayWhen(lang, new Date(from), now);
  return until === null || !Number.isFinite(until) ? `${fill(c.from, { a })}, ${c.noEnd}` : fill(c.span, { a, b: weekdayWhen(lang, new Date(until), now) });
}

/**
 * Line 3: when — the window with weekdays, "in force now" or the relative start. A row that shows the words of one phase
 * of a work says that phase's time first, whether it runs, has yet to begin or has ended, then the whole work's as such.
 */
export function whenText(lang: Lang, s: Pick<Situation, "validity" | "wordsPhase" | "planOnly">, now: Date): string {
  const c = BLOCKS_COPY[lang].entries.when;
  const phase = phaseOf(s);
  const all = { from: Date.parse(s.validity.from), until: s.validity.until === null ? null : Date.parse(s.validity.until) };
  if (phase !== null) {
    const p = { from: phase.from?.getTime() ?? null, until: phase.until?.getTime() ?? null };
    if (p.from !== all.from || p.until !== all.until) {
      const stands = phaseNow(s, now);
      const ended = stands === "ended" ? ` · ${c.phaseEnded}` : stands === "reached" ? ` · ${c.phaseNextUnread}` : "";
      const whole = Number.isFinite(all.from) ? ` · ${fill(c.whole, { span: spanText(lang, all.from, all.until, now) })}` : "";
      return `${ended === "" ? windowText(lang, p.from, p.until, now) : spanText(lang, p.from, p.until, now)}${ended}${whole}`;
    }
  }
  if (s.planOnly === true && rowNow(s, now) === "in_force" && Number.isFinite(all.from)) return spanText(lang, all.from, all.until, now);
  return Number.isFinite(all.from) ? windowText(lang, all.from, all.until, now) : c.unknown;
}

/** A window and how it lies to now. */
function windowText(lang: Lang, from: number | null, until: number | null, now: Date): string {
  const c = BLOCKS_COPY[lang].entries.when;
  const span = spanText(lang, from, until, now);
  const running = (from === null || from <= now.getTime()) && (until === null || until > now.getTime());
  const hint = running
    ? until === null
      ? c.running
      : `${c.running}, ${fill(c.ends, { rel: relativeHint(lang, new Date(until), now) })}`
    : from !== null && from > now.getTime()
      ? fill(c.starts, { rel: relativeHint(lang, new Date(from), now) })
      : "";
  return [span, hint].filter((x) => x !== "").join(" · ");
}

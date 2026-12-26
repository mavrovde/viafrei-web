/** The live status of a charging site in words and dots: a point no feed reports a current state for is "keine Statusdaten", never free. */
import { esc, type StatusLamp } from "@viafrei/design";
import { berlinWhen } from "../../blocks/common.js";
import { BLOCKS_COPY, fill } from "../../blocks/copy.js";
import { TAGS } from "../../lib/dates.js";
import { dateTimeFormat } from "../../lib/intl-formats.js";
import { isSpace, trimEndWhere } from "../../lib/text-scan.js";
import type { Lang } from "../../site/pages.js";
import { CHARGING_DOTS_MAX } from "./rules.js";
import { type BayTally, type Point, type PointState, type Tally, tallyOf } from "./site.js";

/** Free is green, none free amber; with nothing current the lamp does not know, and is never green. */
export function chargingLamp(t: Tally): StatusLamp {
  if (t.available + t.occupied + t.out_of_order === 0) return "unknown";
  return t.available > 0 ? "green" : "amber";
}

/** The newest time among points of the given states, or null. */
const newestAt = (points: readonly Point[], states: readonly PointState[]): Date | null =>
  points.filter((p) => states.includes(p.state) && p.at !== null).reduce<Date | null>((m, p) => (m === null || (p.at as Date) > m ? p.at : m), null);

/**
 * The main app's `chargingAvailabilityHtml` (#711), sentence for sentence: "N von M frei" over the points with a current
 * state, the unknown and stale counts as tails, the time of the newest current status; when nothing is free the worst
 * true state ("belegt" before "außer Betrieb"); stale only: "Status von HH:MM — möglicherweise veraltet"; no status at
 * all: "keine Statusdaten" — unknown, never free.
 */
export function chargingAvailabilityHtml(lang: Lang, points: readonly Point[], now: Date): string {
  const w = BLOCKS_COPY[lang].place.charging;
  const t = tallyOf(points);
  const fresh = t.available + t.occupied + t.out_of_order;
  const unknownTail = t.unknown === 0 ? "" : `, ${fill(w.unknownTail, { n: t.unknown })}`;
  const staleAsOf = newestAt(points, ["stale"]);
  const staleAt = staleAsOf === null ? "" : berlinWhen(lang, staleAsOf, now);
  if (fresh === 0 && t.stale > 0) return `<span class="pcard__live pcard__live--stale">${esc(fill(w.staleOnly, { t: staleAt }) + unknownTail)}</span>`;
  const staleTail = t.stale === 0 ? "" : `, ${fill(w.staleTail, { n: t.stale, t: staleAt })}`;
  const statusAsOf = newestAt(points, ["available", "occupied", "out_of_order"]);
  const stamp = statusAsOf === null ? "" : ` <span class="pcard__seen">(${esc(fill(w.at, { t: berlinWhen(lang, statusAsOf, now) }))})</span>`;
  let head: string;
  if (t.available > 0) head = fill(w.free, { n: t.available, m: fresh });
  else if (t.occupied > 0) head = w.occupied;
  else if (t.out_of_order > 0) head = w.outOfOrder;
  else return `<span class="pcard__live pcard__live--unknown">${esc(w.noStatus)}</span>`;
  return `<span class="pcard__live">${esc(head + staleTail + unknownTail)}</span>${stamp}`;
}

/** The main app's `chargerBayHtml` (#580): one sensor says free, occupied or no current reading; several their counts. */
export function chargerBayHtml(lang: Lang, b: BayTally, now: Date): string {
  const w = BLOCKS_COPY[lang].place.charging;
  const at = b.asOf === null ? "" : berlinWhen(lang, b.asOf, now);
  if (b.sensors === 1) {
    if (b.free === 1) return `<span class="pcard__live">${esc(fill(w.chargerFree, { t: at }))}</span>`;
    if (b.occupied === 1) return `<span class="pcard__live">${esc(fill(w.chargerOccupied, { t: at }))}</span>`;
    return `<span class="pcard__live pcard__live--unknown">${esc(w.chargerNone)}</span>`;
  }
  if (b.free + b.occupied === 0) return `<span class="pcard__live pcard__live--unknown">${esc(fill(w.chargerManyNone, { n: b.sensors }))}</span>`;
  const parts = [fill(w.freeN, { n: b.free }), fill(w.occupiedN, { n: b.occupied }), ...(b.unknown > 0 ? [fill(w.unknownN, { n: b.unknown })] : [])];
  return `<span class="pcard__live">${esc(fill(w.chargerMany, { parts: parts.join(", "), t: at }))}</span>`;
}

/** The main app's `endedSourceDate`: the day in Berlin, "13 Oct 2026" in English, "13.10.2026" elsewhere. */
function endedSourceDate(lang: Lang, at: Date): string {
  const opts: Intl.DateTimeFormatOptions = lang === "en" ? { day: "numeric", month: "short", year: "numeric", timeZone: "Europe/Berlin" } : { day: "2-digit", month: "2-digit", year: "numeric", timeZone: "Europe/Berlin" };
  return withoutYearMark(dateTimeFormat(TAGS[lang], opts).format(at));
}
/** A date without the Russian year mark "г." it ends with and the white space before it. */
export const withoutYearMark = (text: string): string => (text.endsWith("г.") ? trimEndWhere(text.slice(0, -2), isSpace) : text);
/** "zuletzt veröffentlicht am 13.10.2026, Quelle eingestellt", or "Quelle eingestellt" with no date (#844). */
export function endedSourceLine(lang: Lang, lastBodyAt: Date | null): string {
  const w = BLOCKS_COPY[lang].place.charging;
  return lastBodyAt === null ? w.endedUndated : fill(w.ended, { d: endedSourceDate(lang, lastBodyAt) });
}

/** The dots: one per point with a live state, at most `CHARGING_DOTS_MAX` then "+n"; none where no point is current. */
export function dotsHtml(t: Tally): string {
  if (t.available + t.occupied + t.out_of_order === 0) return "";
  const dot = (cls: string, n: number): string[] => new Array<string>(n).fill(`<span class="evst__dot evst__dot--${cls}"></span>`);
  const kinds = [...dot("free", t.available), ...dot("taken", t.occupied), ...dot("out", t.out_of_order), ...dot("none", t.stale + t.unknown)];
  const more = kinds.length > CHARGING_DOTS_MAX ? `<span class="evst__more">+${String(kinds.length - CHARGING_DOTS_MAX)}</span>` : "";
  return `<span class="evst__dots" aria-hidden="true">${kinds.slice(0, CHARGING_DOTS_MAX).join("")}${more}</span> `;
}

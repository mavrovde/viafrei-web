/**
 * The person's choices over a station's board (side, mode, platform, to, line, time or at, issues, stepfree): read off
 * the address, written back into one, and as the filter parameters of `listStationDepartures`. The API filters and
 * counts: the site never filters a page of fifteen rows and calls it the board.
 */
import { dateTimeFormat } from "../../lib/intl-formats.js";
import type { Lang } from "../../site/pages.js";
import { stationPath } from "../../site/stations.js";
import { stationLiveChoice } from "./choice.js";

export const BOARD_TRAVEL = ["long", "regional", "sbahn", "subway", "tram", "bus", "sev"] as const;
export type BoardTravel = (typeof BOARD_TRAVEL)[number];
export type BoardSide = "dep" | "arr";
type BoardTime = { readonly kind: "now" } | { readonly kind: "in"; readonly min: 30 | 60 } | { readonly kind: "at"; readonly hhmm: string };

export type BoardFilter = {
  readonly side: BoardSide;
  readonly mode: BoardTravel | null;
  readonly platform: string | null;
  readonly to: string | null;
  readonly line: string | null;
  readonly time: BoardTime;
  readonly issues: boolean;
  readonly stepFree: boolean;
};

export const NO_FILTER: BoardFilter = { side: "dep", mode: null, platform: null, to: null, line: null, time: { kind: "now" }, issues: false, stepFree: false };

/** The address keys the board takes (the page's refresh script's `BOARD_KEYS`). */
export const BOARD_KEYS: readonly string[] = ["side", "mode", "platform", "to", "line", "time", "at", "issues", "stepfree"];

/** The person's choices, each by its own shape (`stationLiveChoice`); anything else is dropped. */
export function boardFilterOf(params: URLSearchParams): BoardFilter {
  const q = new URLSearchParams(stationLiveChoice(params));
  const mode = q.get("mode");
  const at = q.get("at");
  const time = q.get("time");
  return {
    side: q.get("side") === "arr" ? "arr" : "dep",
    mode: mode !== null && (BOARD_TRAVEL as readonly string[]).includes(mode) ? (mode as BoardTravel) : null,
    platform: q.get("platform"),
    to: q.get("to"),
    line: q.get("line"),
    time: at !== null ? { kind: "at", hhmm: at } : time === "30" || time === "60" ? { kind: "in", min: time === "30" ? 30 : 60 } : { kind: "now" },
    issues: q.get("issues") === "1",
    stepFree: q.get("stepfree") === "1",
  };
}

export const isFiltered = (f: BoardFilter): boolean =>
  f.side === "arr" || f.mode !== null || f.platform !== null || f.to !== null || f.line !== null || f.time.kind !== "now" || f.issues || f.stepFree;

/** The address of a choice, in the main app's fixed order (`boardFilterQuery`). */
export function boardFilterQuery(f: BoardFilter): [string, string][] {
  const out: [string, string][] = [];
  if (f.side === "arr") out.push(["side", "arr"]);
  if (f.mode !== null) out.push(["mode", f.mode]);
  if (f.platform !== null) out.push(["platform", f.platform]);
  if (f.to !== null) out.push(["to", f.to]);
  if (f.line !== null) out.push(["line", f.line]);
  if (f.time.kind === "in") out.push(["time", String(f.time.min)]);
  if (f.time.kind === "at") out.push(["at", f.time.hhmm]);
  if (f.issues) out.push(["issues", "1"]);
  if (f.stepFree) out.push(["stepfree", "1"]);
  return out;
}

export const BOARD_ANCHOR = "pcard-station-board";

/** The page's own address under a choice, at the board. */
export function boardHref(lang: Lang, slug: string, f: BoardFilter): string {
  const q = new URLSearchParams(boardFilterQuery(f)).toString();
  return `${stationPath(lang, slug)}${q === "" ? "" : `?${q}`}#${BOARD_ANCHOR}`;
}

const berlinParts = (at: Date): Record<string, number> =>
  Object.fromEntries(
    dateTimeFormat("en-GB", { timeZone: "Europe/Berlin", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23" })
      .formatToParts(at)
      .filter((p) => p.type !== "literal")
      .map((p) => [p.type, Number(p.value)]),
  );

/** The instant of a Berlin wall clock on the day of `day` plus `addDays` (the offset of that wall time, DST included). */
export function berlinInstant(day: Date, addDays: number, h: number, m: number): Date {
  const d = berlinParts(day);
  const guess = Date.UTC(d["year"]!, d["month"]! - 1, d["day"]! + addDays, h, m);
  const offsetAt = (t: number): number => {
    const p = berlinParts(new Date(t));
    return Date.UTC(p["year"]!, p["month"]! - 1, p["day"], p["hour"], p["minute"], p["second"]) - Math.floor(t / 1000) * 1000;
  };
  const first = guess - offsetAt(guess);
  return new Date(guess - offsetAt(first));
}

/**
 * The board's start under a time choice (the main app's `boardStartOf`): now (null); in 30 or 60 minutes; or the next
 * HH:MM on the Berlin clock (today, or tomorrow once it has passed). Every such start lies within a day, inside the 48
 * hours the timetable is held for certain (the main app's GUARANTEED_HOURS), so none is refused here.
 */
export function boardStartOf(t: BoardTime, now: Date): Date | null {
  if (t.kind === "now") return null;
  let at: Date;
  if (t.kind === "in") at = new Date(now.getTime() + t.min * 60_000);
  else {
    const [h, m] = t.hhmm.split(":").map(Number) as [number, number];
    at = berlinInstant(now, 0, h, m);
    if (at.getTime() < now.getTime() - 60_000) at = berlinInstant(now, 1, h, m);
  }
  return at;
}

/** The filter parameters of one side's read under a choice; the name is the chosen side's alone (a destination is no origin). */
export function boardParams(f: BoardFilter, side: BoardSide, now: Date): Readonly<Record<string, string | boolean>> {
  const start = boardStartOf(f.time, now);
  return {
    ...(side === "arr" ? { direction: "arrivals" } : {}),
    ...(f.mode === null ? {} : { travel: f.mode }),
    ...(f.platform === null ? {} : { platform: f.platform }),
    ...(f.to === null || side !== f.side ? {} : { to: f.to }),
    ...(f.line === null ? {} : { line: f.line }),
    ...(f.issues ? { issues: true } : {}),
    ...(f.stepFree ? { step_free: true } : {}),
    ...(start === null ? {} : { from: start.toISOString() }),
  };
}

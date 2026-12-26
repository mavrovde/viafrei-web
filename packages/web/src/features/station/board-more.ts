/**
 * 2026-12-15 (every card lists every row): a station board's window holds more rows than one read answers (the API's
 * `transit.board_max_rows`, 40; Hamburg Hbf's hour matched 86), so the rows past the first read stand behind a fold the
 * person opens: the card pager's `details.pager` (`lib/card-more.ts`), whose step reads the same window on from the last
 * row shown (`/v1/stations/{id}/departures`, `from` that row's time, the window's own end), one read of
 * `STATION_BOARD_ROWS` per open, at most `STATION_BOARD_STEPS` steps. Nothing is read while the page is written: the
 * page's first read is never waited on by a step, and a step reads on the card lane (`readBlock`, no `first`).
 * Without a script the fold holds a link to the board started at that row's minute (`boardHref`, nofollow). Like every
 * `/fragment/more` step it answers a crawler as it answers a person (no-store, noindex; no agent class is refused).
 */
import { esc } from "@viafrei/design";
import { BLOCKS_COPY } from "../../blocks/copy.js";
import { isLang } from "../../i18n/index.js";
import { dateTimeFormat } from "../../lib/intl-formats.js";
import { SETTINGS } from "../../lib/settings.js";
import type { Lang } from "../../site/pages.js";
import { isStationSlug } from "../../site/stations.js";
import { type BoardFilter, boardFilterOf, boardHref, type BoardSide } from "./board-filter.js";

/** The `card` word of a board step on `/fragment/more`. */
const BOARD_CARD = "board";
/** At most this many steps under one board side (`WEB_STATION_BOARD_STEPS`). */
export const STATION_BOARD_STEPS = SETTINGS.stationBoardSteps;
/** An instant as a step carries it: UTC, whole seconds (the API's `plannedAt`). */
const INSTANT = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/u;
/** The longest window the API reads (`duration_min` at most 1440). */
const WINDOW_MAX_MIN = 1440;

/** A board step asked for: the station, the side, the person's choices, the last row's instant, the rows at that instant already shown, the window's end, the steps open. */
export type BoardMoreAsk = {
  readonly lang: Lang;
  readonly station: string;
  readonly filter: BoardFilter;
  readonly after: string;
  readonly skip: number;
  readonly until: string;
  readonly steps: number;
};

/** An instant in the step's shape: UTC, the fraction dropped. */
export const instantOf = (iso: string): string | null => {
  const t = Date.parse(iso);
  return Number.isNaN(t) ? null : `${new Date(t).toISOString().slice(0, 19)}Z`;
};

/** The step's address. */
function boardMoreOf(a: Omit<BoardMoreAsk, "lang"> & { readonly lang: Lang }): string {
  const f = a.filter;
  const q: [string, string][] = [
    ["card", BOARD_CARD],
    ["lang", a.lang],
    ["station", a.station],
    ["side", f.side],
    ["after", a.after],
    ["skip", String(a.skip)],
    ["until", a.until],
    ["steps", String(a.steps)],
    ...(f.mode === null ? [] : [["mode", f.mode] as [string, string]]),
    ...(f.platform === null ? [] : [["platform", f.platform] as [string, string]]),
    ...(f.to === null ? [] : [["to", f.to] as [string, string]]),
    ...(f.line === null ? [] : [["line", f.line] as [string, string]]),
    ...(f.issues ? [["issues", "1"] as [string, string]] : []),
    ...(f.stepFree ? [["stepfree", "1"] as [string, string]] : []),
  ];
  return `/fragment/more?${new URLSearchParams(q).toString()}`;
}

/** The public request read, or null when it is malformed. The choices are read by the board's own rules' shapes. */
export function boardMoreAskOf(params: URLSearchParams): BoardMoreAsk | null {
  const lang = params.get("lang") ?? "";
  const station = params.get("station") ?? "";
  const side = params.get("side");
  const after = params.get("after") ?? "";
  const until = params.get("until") ?? "";
  const skip = params.get("skip") ?? "";
  const steps = params.get("steps") ?? "";
  if (params.get("card") !== BOARD_CARD || !isLang(lang) || !isStationSlug(station) || (side !== "dep" && side !== "arr")) return null;
  if (!INSTANT.test(after) || !INSTANT.test(until) || !/^(?:0|[1-9]\d?)$/u.test(skip) || !/^[1-9]\d{0,2}$/u.test(steps)) return null;
  const span = Date.parse(until) - Date.parse(after);
  if (span <= 0 || span > WINDOW_MAX_MIN * 60_000 || Number(steps) > STATION_BOARD_STEPS) return null;
  // the person's choices by the board's own rules (`boardFilterOf`, `stationLiveChoice`): the side, the mode, the platform,
  // the destination, the line, the issues and step-free marks; the start is the step's own (`after`), never a time choice
  const filter: BoardFilter = { ...boardFilterOf(params), time: { kind: "now" } };
  return { lang, station, filter, after, skip: Number(skip), until, steps: Number(steps) };
}

/** The window's minutes from `after` to its end, as the API takes them (whole, 5 to 1440). */
export const windowMinutesOf = (a: Pick<BoardMoreAsk, "after" | "until">): number =>
  Math.min(WINDOW_MAX_MIN, Math.max(5, Math.ceil((Date.parse(a.until) - Date.parse(a.after)) / 60_000)));

/** The Berlin clock minute of an instant (`HH:MM`), the no-script link's board start. */
const berlinClock = (iso: string): string =>
  dateTimeFormat("en-GB", { timeZone: "Europe/Berlin", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(new Date(iso));

/**
 * The fold under a board side: the card pager's `details.pager`, `data-deps` (a person's reading the card refresh
 * keeps, as a stop's departures step), its summary the count of the window's rows still to come.
 */
export function boardFold(ask: BoardMoreAsk, side: BoardSide, label: string): string {
  const c = BLOCKS_COPY[ask.lang].pager;
  const href = boardHref(ask.lang, ask.station, { ...ask.filter, side, time: { kind: "at", hhmm: berlinClock(ask.after) } });
  return (
    `<details class="pcard__more pager" data-deps="1" data-more="${esc(boardMoreOf(ask))}" data-loaded="${esc(c.loaded)}" data-refreshed="${esc(c.refreshed)}" data-failed="${esc(c.failed)}">` +
    `<summary class="pcard__moresum">${esc(label)}</summary><div class="pcard__morebody"><a href="${esc(href)}" rel="nofollow">${esc(label)}</a></div></details>`
  );
}

/**
 * Where the next step starts after `raw` (the rows a read answered, in its order): the last row's instant and how many
 * rows at that instant were shown (the next read starts AT it, so those are skipped); null when no row has an instant.
 */
export function nextOf(raw: readonly Readonly<Record<string, unknown>>[]): { readonly after: string; readonly skip: number } | null {
  const times = raw.map((x) => (typeof x["plannedAt"] === "string" ? instantOf(x["plannedAt"]) : null));
  const last = times.at(-1) ?? null;
  if (last === null) return null;
  return { after: last, skip: times.filter((t) => t === last).length };
}

/** What a side of the board and a further step of it say, as data: the departures, the counts of the window, where the next step starts. */
import { atOf, type BlockRead } from "../../blocks/common.js";
import { isObj, str } from "../../shared/json.js";
import { type BoardChoices, boardChoicesOf } from "./board-choices.js";
import { type BoardFilter, isFiltered } from "./board-filter.js";
import { type BoardMoreAsk, instantOf, nextOf } from "./board-more.js";
import { matchedOf, type Side } from "./board-words.js";
import type { Row } from "./card-parts.js";
import { type Departure, departuresOf } from "./departures.js";
import { BOARD_SHOWN } from "./rules.js";

/** Where a further step reads on: at the last row's instant, past the rows at it already shown. */
type StepStart = { readonly after: string; readonly skip: number };

export type SideView = {
  readonly departures: readonly Departure[];
  /** The families the side's rows name. */
  readonly families: readonly unknown[];
  readonly choices: BoardChoices | null;
  /** Under a choice: how many rows it keeps of the window's; null without one. */
  readonly kept: { readonly n: number; readonly total: number } | null;
  /** The departures past those shown, folded in the same table. */
  readonly folded: number;
  /** The window's rows past the read's, and where a step reads on for them; null where the answer names no end or no instant. */
  readonly rest: { readonly n: number; readonly from: (StepStart & { readonly until: string }) | null };
  readonly minutes: number;
  readonly station: string | null;
  readonly readAt: Date;
};

const windowOf = (data: Row): Row => (isObj(data["window"]) ? data["window"] : {});
/** The minutes the board's window spans; the API's default hour when it names none. */
function minutesOf(w: Row): number {
  const from = Date.parse(str(w["from"]) ?? "");
  const until = Date.parse(str(w["until"]) ?? "");
  return Number.isNaN(from) || Number.isNaN(until) || until <= from ? 60 : Math.round((until - from) / 60_000);
}

/** The rows as departures; an arrival's row names where its trip comes from (`Departure.origin`): the board's "from" column. */
const sideDepartures = (side: Side, rows: readonly Row[]): readonly Departure[] => departuresOf(side === "arr" ? rows.map((x) => ({ ...x, destination: x["origin"] ?? null })) : rows);

/** The filter as one side has it: the destination is a choice of the side it was made on. */
export const filterOfSide = (side: Side, f: BoardFilter): BoardFilter => (side === f.side ? f : { ...f, side, to: null });

/** 2026-12-15: where the window's rows past the board's read start; null when nothing says so. */
function restFrom(w: Row, rows: readonly Row[]): (StepStart & { readonly until: string }) | null {
  const until = typeof w["until"] === "string" ? instantOf(w["until"]) : null;
  const next = nextOf(rows);
  return until === null || next === null || next.after >= until ? null : { ...next, until };
}

/** One side of the board from its read; null when it failed. */
export function sideViewOf(side: Side, r: BlockRead | null, f: BoardFilter): SideView | null {
  if (r === null || !isObj(r.data) || !Array.isArray(r.data["departures"])) return null;
  const w = windowOf(r.data);
  const rows = r.data["departures"].filter(isObj);
  const departures = sideDepartures(side, rows);
  const matched = matchedOf(r.data, departures.length);
  const choices = boardChoicesOf(r.data);
  const station = isObj(r.data["station"]) ? str(r.data["station"]["name"]) : null;
  return {
    departures,
    families: rows.flatMap((x) => [x["sourceFamily"], x["realtimeSource"]]),
    choices,
    kept: choices !== null && isFiltered({ ...filterOfSide(side, f), side: "dep" }) ? { n: matched, total: choices.total } : null,
    // the board asks the API's most rows (`STATION_BOARD_ROWS`), so its fold holds the window's rest and counts exactly
    // the rows folded; a window longer than even that answer names its rest after the table
    folded: Math.max(0, departures.length - BOARD_SHOWN),
    rest: { n: matched - departures.length, from: restFrom(w, rows) },
    minutes: minutesOf(w),
    station,
    readAt: atOf(r),
  };
}

/** A further step: its departures (none: nothing left in the window), how many the window still holds after them, and where the next step starts. */
export type StepView = { readonly departures: readonly Departure[]; readonly rest: number; readonly next: StepStart | null };

/** A step from its answer: the window's rows from `after` to its end, the `skip` rows at `after` already shown left out; null when it is no board. */
export function stepViewOf(ask: BoardMoreAsk, data: unknown): StepView | null {
  if (!isObj(data) || !Array.isArray(data["departures"])) return null;
  const answered = data["departures"].filter(isObj);
  // the window's own rows (the read's minutes are whole, its end may pass the window's by under one)
  const inWindow = answered.filter((x) => {
    const t = typeof x["plannedAt"] === "string" ? instantOf(x["plannedAt"]) : null;
    return t !== null && t <= ask.until;
  });
  const atStart = inWindow.filter((x) => instantOf(String(x["plannedAt"])) === ask.after);
  const shownBefore = new Set(atStart.slice(0, ask.skip));
  const rows = inWindow.filter((x) => !shownBefore.has(x));
  return {
    departures: sideDepartures(ask.filter.side, rows),
    // the window's count less the rows at `after` shown before and the rows read
    rest: matchedOf(data, answered.length) - inWindow.length,
    // an answer that reached past the window's end holds all of it
    next: answered.length > inWindow.length ? null : nextOf(inWindow),
  };
}

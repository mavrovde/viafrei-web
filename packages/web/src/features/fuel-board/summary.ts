/** The summary of the board, decided: which grades have a figure, how fresh they are, over which window the medians stand. */
import type { RenderedState } from "@viafrei/design";
import { GRADES } from "./rules.js";
import { newestSeen, seenOf, type Seen, type Shown } from "./seen.js";
import type { BoardSummary, SummaryGrade } from "./types.js";

export type SummaryView = Shown & {
  /** The grades with a figure, in the board's order. */
  readonly grades: readonly SummaryGrade[];
  /** The medians' sample: its count and the window it was observed over; null when no median is shown. */
  readonly sample: { readonly stations: number; readonly window: { readonly from: Date; readonly to: Date } | null } | null;
};

/** The prices of a grade that say how fresh it is: its newest held one and its cheapest one. */
const seensOf = (g: SummaryGrade, now: Date): readonly Seen[] => [g.newestPriceAt, g.cheapest?.observedAt ?? null].flatMap((at) => (at === null ? [] : [seenOf(at, now)]));

/** A grade is stale by its cheapest price, else by its newest held one; none seen claims no freshness. */
function isStale(g: SummaryGrade, now: Date): boolean {
  const at = g.cheapest?.observedAt ?? g.newestPriceAt;
  return at === null || seenOf(at, now).stale;
}

/** The sample's window: its "Stand" end is the newest price the summary shows, where that is newer than the sample. */
function windowOf(summary: BoardSummary, seen: Seen | null): { readonly from: Date; readonly to: Date } | null {
  if (summary.sampleFrom === null || summary.sampleTo === null) return null;
  const to = new Date(Date.parse(summary.sampleTo));
  return { from: new Date(Date.parse(summary.sampleFrom)), to: seen !== null && seen.at > to ? seen.at : to };
}

export function summaryView(summary: BoardSummary | null, now: Date): SummaryView {
  const grades = (summary?.grades ?? []).filter((g) => g.cheapest !== null || g.median !== null).sort((x, y) => GRADES.indexOf(x.grade) - GRADES.indexOf(y.grade));
  if (summary === null || grades.length === 0) return { state: "empty", seen: null, grades: [], sample: null };
  const state: RenderedState = grades.every((g) => isStale(g, now)) ? "stale" : "ok";
  // the pill dates the newest price the summary holds
  const seen = newestSeen(grades.flatMap((g) => seensOf(g, now)));
  return { state, seen, grades, sample: grades.some((g) => g.median !== null) ? { stations: summary.sampleStations, window: windowOf(summary, seen) } : null };
}

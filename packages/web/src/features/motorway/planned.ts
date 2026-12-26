/** The planned closures and works of a road's status, each as the situation its entry is written from. */
import type { Situation } from "../situation/situation.js";

/** Whether a planned item is a closure: planned works and restrictions stand in the same list. */
export const isPlannedClosure = (x: { readonly term?: string }): boolean => x.term === undefined || x.term === "closure";

/** What a planned closure states that its entry reads (`roadStatus.items`, the Q&A's `planned`). */
type PlannedTitled = { /** What the entry is called: closure, roadworks or restriction; a closure where it is not said. */ readonly term?: string; readonly sourceFamily?: string; readonly title: string | null; readonly subtitle: string | null; readonly from: string | null; readonly to?: string | null; readonly lat?: number | null; readonly lon?: number | null; readonly wordsPhase?: Situation["wordsPhase"]; readonly windowStarts?: readonly (string | null)[]; readonly windowEnds?: readonly (string | null)[] };

/**
 * A planned closure as the situation an entry is written from (prod 0.11.7, #1061: "a planned closure is an entry"): its
 * stretch read from the publisher's title ("A7 | AS X - AS Y"), its direction from the subtitle ("Flensburg -> Füssen"),
 * its window from its next validity window (night works hold the whole works' start), else its start and end. The title itself is not printed: its words are German, and the entry says them in
 * the page's own words. Planned works and restrictions are entries of their own kind, never of a closure.
 */
export function plannedSituation(x: PlannedTitled, i: number): Situation {
  const title = (x.title ?? "").trim();
  const bar = title.indexOf("|");
  const section = (bar < 0 ? title : title.slice(bar + 1)).trim();
  const ends = section.split(/\s+[–-]\s+/u).map((e) => e.trim()).filter((e) => e !== "");
  const sub = (x.subtitle ?? "").trim();
  const arrow = sub.lastIndexOf("->");
  const toward = arrow < 0 ? null : sub.slice(arrow + 2).trim();
  return {
    id: `planned-${String(i)}`,
    kind: isPlannedClosure(x) ? "closure" : x.term === "roadworks" ? "roadworks" : "restriction",
    direction: "unknown",
    directionText: toward === null || toward === "" ? null : toward,
    location: typeof x.lat === "number" && typeof x.lon === "number" ? { lat: x.lat, lon: x.lon } : null,
    validity: typeof x.windowStarts?.[0] === "string" ? { from: x.windowStarts[0], until: x.windowEnds?.[0] ?? null } : { from: x.from ?? "", until: x.to ?? null },
    ...(x.wordsPhase === undefined ? {} : { wordsPhase: x.wordsPhase }),
    lanes: null,
    delayMin: null,
    headline: title,
    description: null,
    textLanguage: "de",
    road: bar < 0 ? null : title.slice(0, bar).trim(),
    blocked: isPlannedClosure(x),
    closureScope: null,
    position: { junctionFrom: ends[0] ?? null, junctionTo: ends.length > 1 ? (ends[1] ?? null) : null },
    sourceFamily: x.sourceFamily ?? "autobahn",
  };
}

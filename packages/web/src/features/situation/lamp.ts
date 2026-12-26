/** What the clock makes of an answer's lamp and counts since it was written, and the green lamp's line. */
import { BLOCKS_COPY } from "../../blocks/copy.js";
import type { Lang } from "../../site/pages.js";
import { phaseOf, rowNow, type Timed } from "./phase.js";

type LampRow = Timed & { readonly id?: unknown; readonly kind?: unknown; readonly road?: unknown; readonly blocked?: unknown; readonly closureScope?: unknown; /** The operator's own list a row is from: only its rows carry one. */ readonly autobahnList?: unknown; /** Set by the page on a planned closure of the road's status that has begun since the read. */ readonly announced?: unknown };

/** Whether the row closes the carriageway or the whole road: what the red lamp stands for. */
const closesRoad = (s: LampRow): boolean => s.blocked === true && s.closureScope !== "ramp";

/** Whether a closure in force at `now` was still to come when the answer was written (`readAt`), so that its lamp and counts do not hold it. */
function begunSince(s: LampRow, readAt: Date, now: Date): boolean {
  if (!closesRoad(s) || rowNow(s, now) !== "in_force") return false;
  if (s.announced === true) return true;
  return phaseOf(s) === null ? rowNow(s, readAt) === "to_come" : (s.wordsPhase as { readonly state?: unknown }).state === "not_begun" && phaseOf(s)?.from !== null;
}

type Counted = Readonly<Record<string, unknown>>;
const moreClosures = (c: Counted, n: number): Counted => (n > 0 && typeof c["closures"] === "number" ? { ...c, closures: c["closures"] + n } : c);

/**
 * An answer with `lamp`, `lampReasons` and `situations` as it stands at `now`. The answer is kept for minutes, while the
 * page is written at every request: a closure that has begun since the answer was written (`readAt`), by its phase or by
 * its own start, turns the lamp red here, counted as a full closure, without waiting for the next read. The road
 * operator's counts (`roadWide`, a Land's `roads`) leave out its announced closures, so one begun since joins them; a
 * phase's works have begun before and are not counted twice. Everything else, and an answer without such a closure, is the
 * answer itself: the rows' own times are judged by the clock where they are written.
 */
export function lampedNow<T>(data: T, now: Date, readAt: Date): T {
  if (typeof data !== "object" || data === null) return data;
  const d = data as Readonly<Record<string, unknown>>;
  if (!Array.isArray(d["situations"]) || !Array.isArray(d["lampReasons"])) return data;
  const begun = (d["situations"] as readonly (LampRow | null)[]).filter((s): s is LampRow => s !== null && begunSince(s, readAt, now));
  if (begun.length === 0) return data;
  const reasons = d["lampReasons"] as readonly { readonly reason: string; readonly lamp: string; readonly count: number }[];
  const counted = reasons.filter((r) => r.reason === "road_closed").reduce((n, r) => n + r.count, 0);
  const uncounted = begun.filter((s) => s.kind === "closure" && (s.announced === true || (typeof s.autobahnList === "string" && phaseOf(s) === null)));
  // another publisher's message joins the messages' count
  const messages = begun.filter((s) => phaseOf(s) === null && String(s.id).startsWith("datex:")).length;
  const wide = d["roadWide"], roads = d["roads"];
  const police = (wide as Counted | null | undefined)?.["police"];
  return {
    ...data, lamp: "red", lampReason: "road_closed", lampReasons: [{ reason: "road_closed", lamp: "red", count: counted + begun.length }, ...reasons.filter((r) => r.reason !== "road_closed")],
    ...(typeof wide === "object" && wide !== null ? { roadWide: { ...moreClosures(wide as Counted, uncounted.length), ...(typeof police === "object" && police !== null ? { police: moreClosures(police as Counted, messages) } : {}) } } : {}),
    ...(Array.isArray(roads) ? { roads: (roads as readonly Counted[]).map((r) => moreClosures(r, uncounted.filter((s) => s.road === r["road"]).length)) } : {}),
  };
}

/** Whether the row is a closure of the carriageway or of the whole road that is not in force at `now`: it has not begun, or is over. */
export const closureIdle = (s: unknown, now: Date): boolean => typeof s === "object" && s !== null && closesRoad(s) && rowNow(s, now) !== "in_force";

/** The green lamp's line: that nothing is reported, or, over a list with a closure that is not in force, that nothing in force is. */
export function greenText(lang: Lang, situations: unknown, now: Date): string {
  const c = BLOCKS_COPY[lang].mw.ampel;
  return Array.isArray(situations) && situations.some((s) => closureIdle(s, now)) ? c.greenListed : c.green;
}

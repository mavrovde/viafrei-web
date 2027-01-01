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
const isCounted = (v: unknown): v is Counted => typeof v === "object" && v !== null;
const moreClosures = (c: Counted, n: number): Counted => (n > 0 && typeof c["closures"] === "number" ? { ...c, closures: c["closures"] + n } : c);
/** The road-wide counts with `n` closures more of the operator's, and `messages` more of the police's. */
function roadWideWith(wide: Counted, n: number, messages: number): Counted {
  const police = wide["police"];
  return { ...moreClosures(wide, n), ...(isCounted(police) ? { police: moreClosures(police, messages) } : {}) };
}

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
  const { situations, lampReasons, roadWide, roads } = data as Readonly<Record<string, unknown>>;
  if (!Array.isArray(situations) || !Array.isArray(lampReasons)) return data;
  const begun = (situations as readonly (LampRow | null)[]).filter((s): s is LampRow => s !== null && begunSince(s, readAt, now));
  if (begun.length === 0) return data;
  const reasons = lampReasons as readonly { readonly reason: string; readonly lamp: string; readonly count: number }[];
  const counted = reasons.filter((r) => r.reason === "road_closed").reduce((n, r) => n + r.count, 0);
  const uncounted = begun.filter((s) => s.kind === "closure" && (s.announced === true || (typeof s.autobahnList === "string" && phaseOf(s) === null)));
  // another publisher's message joins the messages' count
  const messages = begun.filter((s) => phaseOf(s) === null && String(s.id).startsWith("datex:")).length;
  return {
    ...data,
    lamp: "red",
    lampReason: "road_closed",
    lampReasons: [{ reason: "road_closed", lamp: "red", count: counted + begun.length }, ...reasons.filter((r) => r.reason !== "road_closed")],
    ...(isCounted(roadWide) ? { roadWide: roadWideWith(roadWide, uncounted.length, messages) } : {}),
    ...(Array.isArray(roads) ? { roads: (roads as readonly Counted[]).map((r) => moreClosures(r, uncounted.filter((s) => s.road === r["road"]).length)) } : {}),
  };
}

/** Whether the row is a closure of the carriageway or of the whole road that is not in force at `now`: it has not begun, or is over. */
export const closureIdle = (s: unknown, now: Date): boolean => typeof s === "object" && s !== null && closesRoad(s) && rowNow(s, now) !== "in_force";

/** Whether the row is listed and stands for nothing in force: an idle closure, or a message of any kind whose time has not come. */
export const isListedOnly = (s: unknown, now: Date): boolean => closureIdle(s, now) || (typeof s === "object" && s !== null && rowNow(s, now) === "to_come");

/** The green lamp's line: that nothing is reported, or, over a list with a row that is not in force (`isListedOnly`), that nothing in force is. */
export function greenText(lang: Lang, situations: unknown, now: Date): string {
  const c = BLOCKS_COPY[lang].mw.ampel;
  return Array.isArray(situations) && situations.some((s) => isListedOnly(s, now)) ? c.greenListed : c.green;
}

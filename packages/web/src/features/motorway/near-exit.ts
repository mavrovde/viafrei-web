/**
 * An exit page's part of the lists that hold the whole motorway's rows (viafrei-web#358): the towns, the detours, the Land
 * messages, the lorry networks, the weather warnings, the road weather's stations and the speed checks. On the page of one exit they are the rows
 * near it, the nearest first: a list of the whole A5 on each of its seventy exits said the same seventy times. The
 * motorway's own page lists every row.
 *
 * What holds for every such card, whatever its answer:
 *   - it holds the rows within the reach, and those that say no place, for nobody can tell that they are far; a card with
 *     neither is left out: the motorway's page, which this one links, has it. An answer may hold only a part of the road's
 *     rows, so nothing is said of rows it does not hold, not even which is the nearest;
 *   - it says "within the reach" only when each of its rows is;
 *   - a figure of the whole road that would read as the exit's own is left out, and a card counts the rows it holds. That a
 *     source's list is cut short, and by how much, stays: the rows near the exit may be among those left out.
 */
import { pointOf } from "../../blocks/osm-near.js";
import { SETTINGS } from "../../lib/settings.js";
import { metresBetween } from "../../shared/geo.js";
import { isObj, nonBlank, objOf } from "../../shared/json.js";
import { failed, type Row } from "./along-parts.js";
import { countedByRows } from "./lorry.js";
import type { MotorwayReads } from "./page-parts.js";
import type { Junction } from "./route.js";

/** How far from its exit an exit page's lists reach (`WEB_EXIT_REACH_M`). */
export const EXIT_REACH_M = SETTINGS.exitReachM;

/** Where a list stands: the way to it from the reads, `*` for each of a list, or each field of an answer; `extent`: a row is a stretch from one junction to the other, its point only the middle. */
type ListAt = { readonly way: readonly [keyof MotorwayReads, ...string[]]; readonly extent?: true };
const LORRY = ["along", "data", "lorryNetwork", "blocks"] as const;
/** The cards whose rows are cut to the exit's reach, by their kind, each with its lists. */
const NEAR_CARDS: Readonly<Record<string, readonly ListAt[]>> = {
  cities: [{ way: ["places", "data"] }],
  detours: [{ way: ["along", "data", "detours", "items"] }, { way: ["along", "data", "detours", "standing"], extent: true }, { way: ["messages", "data", "messages", "detours"] }],
  messages: [{ way: ["messages", "data", "messages", "items"] }],
  lorry: [{ way: [...LORRY, "*", "items"] }, { way: [...LORRY, "*", "stretches"], extent: true }],
  weather: [{ way: ["weather", "data", "warnings"], extent: true }],
  roadweather: [{ way: ["roadWeather", "data", "stations"] }],
  speed: [{ way: ["speed", "data", "*"] }],
};

/** What a card holds, by its kind: rows that are all within the reach, or none; a card that is not here says nothing of where its rows lie. */
export type NearCards = Readonly<Record<string, "within" | "none" | undefined>>;

/** The two ends of a row that runs between junctions, by the names the answers give them. */
const ENDS = [["fromJunction", "toJunction"], ["junctionFrom", "junctionTo"], ["from", "to"]] as const;

/**
 * How far a row lies from the exit; null for a row that says no place. Nothing for a row the exit lies in, between its two
 * junctions: that is asked before its own point, which for a stretch is its middle. Then a stretch lies where its nearer
 * end does, any other row at its own point, else at the nearest junction it names.
 */
function metresOf(x: Row, exit: Junction, byId: ReadonlyMap<string, Junction>, extent: boolean): number | null {
  // a warning names its two junctions in a stretch of its own
  const at = objOf(x["stretch"]) ?? x;
  const named = (keys: readonly string[]): readonly Junction[] => keys.flatMap((k) => byId.get(nonBlank(objOf(at[k])?.["id"]) ?? "") ?? []);
  const ends = ENDS.map(named).find((e) => e.length > 0) ?? [];
  const [a, b] = ends.map((j) => j.order);
  const here = exit.order;
  if (a != null && b != null && here != null && (a - here) * (b - here) <= 0) return 0;
  const point = extent && ends.length > 0 ? null : pointOf(x["location"]);
  if (point != null) return metresBetween(exit, point);
  const junctions = ends.length > 0 ? ends : named(["junction", "exit"]).slice(0, 1);
  return junctions.length === 0 ? null : Math.min(...junctions.map((j) => metresBetween(exit, j)));
}

/** `data` with what stands at `way` changed by `of`; as it is where nothing stands there. */
function changed(data: unknown, way: readonly string[], of: (x: unknown) => unknown): unknown {
  const [key, ...rest] = way;
  if (key === undefined) return of(data);
  if (key === "*") return Array.isArray(data) ? data.map((x: unknown) => changed(x, rest, of)) : isObj(data) ? Object.fromEntries(Object.entries(data).map(([k, x]) => [k, changed(x, rest, of)])) : data;
  return isObj(data) && data[key] != null ? { ...data, [key]: changed(data[key], rest, of) } : data;
}

/**
 * An object that holds a list to be cut, without the figures of the whole road. What says that its list is not whole stays:
 * how many rows are left out, and the total beside a list (`<list>Total`), with how many the answer gave (`<list>Given`).
 */
function withoutFigures(x: unknown): unknown {
  if (!isObj(x)) return x;
  const stays = Object.entries(x).filter(([k, v]) => typeof v !== "number" || /(?:Total|LeftOut)$/u.test(k));
  const given = stays.flatMap(([k, v]) => (Array.isArray(v) && typeof x[`${k}Total`] === "number" ? [[`${k}Given`, v.length] as const] : []));
  return Object.fromEntries([...stays, ...given]);
}

/** One card's lists cut together, and what it holds then; null for a read that failed, and for rows of which one says no place. */
function cutCard(reads: unknown, lists: readonly ListAt[], metres: (x: Row, extent: boolean) => number | null, reachM: number): { readonly reads: unknown; readonly holds: "within" | "none" | null } {
  const far = new Map<unknown, number | null>();
  let read = false;
  // a list that did not come may hold a row near the exit
  let missing = false;
  let cut = reads;
  for (const l of lists) {
    if (isObj(reads) && reads[l.way[0]] === null) missing = true;
    const [holder, key] = [l.way.slice(0, -1), l.way.slice(-1)];
    cut = changed(cut, holder, (h) => {
      // the towns' list is the answer itself: nothing of it stands beside
      const kept = l.way.length > 2 ? withoutFigures(h) : h;
      if (isObj(h) && failed(h)) {
        missing = true;
        return kept;
      }
      return changed(kept, key, (list) => {
        if (!Array.isArray(list)) return list;
        read = true;
        const rows = list.map((x: unknown) => ({ x, m: isObj(x) ? metres(x, l.extent === true) : null })).filter((r) => r.m === null || r.m <= reachM);
        for (const r of rows) far.set(r.x, r.m);
        return rows.sort((a, b) => (a.m ?? Number.MAX_VALUE) - (b.m ?? Number.MAX_VALUE)).map((r) => r.x);
      });
    });
  }
  return { reads: cut, holds: !read ? null : far.size === 0 ? (missing ? null : "none") : [...far.values()].includes(null) ? null : "within" };
}

/** The reads of an exit page: as read, but for the road's lists, which are cut to the exit's reach; `near`: what each cut card holds. */
export function nearExitReads(read: MotorwayReads, exit: Junction, junctions: readonly Junction[], reachM: number = EXIT_REACH_M): { readonly reads: MotorwayReads; readonly near: NearCards } {
  const byId = new Map(junctions.map((j) => [j.id, j]));
  const near: Record<string, "within" | "none"> = {};
  let reads: unknown = read;
  for (const [card, lists] of Object.entries(NEAR_CARDS)) {
    const c = cutCard(reads, lists, (x, extent) => metresOf(x, exit, byId, extent), reachM);
    reads = c.reads;
    if (c.holds !== null) near[card] = c.holds;
  }
  return { reads: changed(reads, LORRY, countedByRows) as MotorwayReads, near };
}

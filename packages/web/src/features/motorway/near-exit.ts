/**
 * An exit page's part of the lists that hold the whole motorway's rows (viafrei-web#358): the towns, the detours, the Land
 * messages, the lorry networks, the road weather's stations and the speed checks. On the page of one exit they are the rows
 * near it, the nearest first: a list of the whole A5 on each of its seventy exits said the same seventy times. The
 * motorway's own page lists every row.
 *
 * What holds for every such card, whatever its answer:
 *   - its lists are judged together: the rows within the reach, or, where there is none, the one nearest row, so that the
 *     page never says there is none on the road; a row that says no place stays, for nobody can tell that it is far;
 *   - it says of itself what is true of its rows (`Reach`): that they are within the reach only when each of them is; of a
 *     nearest row beyond it, how far that is; else nothing;
 *   - a figure of the whole road is none of the exit's: the numbers beside a cut list, and the word that it was cut short,
 *     are left out, and a card counts the rows it holds.
 */
import { pointOf } from "../../blocks/osm-near.js";
import { SETTINGS } from "../../lib/settings.js";
import { metresBetween } from "../../shared/geo.js";
import { isObj, nonBlank, objOf } from "../../shared/json.js";
import type { Row } from "./along-parts.js";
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
  detours: [{ way: ["along", "data", "detours", "items"] }, { way: ["along", "data", "detours", "standing"], extent: true }, { way: ["along", "data", "messages", "detours"] }],
  messages: [{ way: ["along", "data", "messages", "items"] }],
  lorry: [{ way: [...LORRY, "*", "items"] }, { way: [...LORRY, "*", "stretches"], extent: true }],
  roadweather: [{ way: ["roadWeather", "data", "stations"] }],
  speed: [{ way: ["speed", "data", "*"] }],
};

/** What is true of the rows a card holds: each is within the reach (null), or the one that says its place is the nearest, so far away. */
export type Reach = { readonly beyondM: number | null };
/** By the kind of a card; a card that is not here says nothing of where its rows lie. */
export type NearCards = Readonly<Record<string, Reach | undefined>>;

/** The two ends of a row that runs between junctions, by the names the answers give them. */
const ENDS = [["fromJunction", "toJunction"], ["junctionFrom", "junctionTo"]] as const;

/**
 * How far a row lies from the exit; null for a row that says no place. Nothing for a row the exit lies in, between its two
 * junctions: that is asked before its own point, which for a stretch is its middle. Then a stretch lies where its nearer
 * end does, any other row at its own point, else at the nearest junction it names.
 */
function metresOf(x: Row, exit: Junction, byId: ReadonlyMap<string, Junction>, extent: boolean): number | null {
  const named = (keys: readonly string[]): readonly Junction[] => keys.flatMap((k) => byId.get(nonBlank(objOf(x[k])?.["id"]) ?? "") ?? []);
  const ends = ENDS.map(named).find((e) => e.length > 0) ?? [];
  const [a, b] = ends.map((j) => j.order);
  const here = exit.order;
  if (a != null && b != null && here != null && (a - here) * (b - here) <= 0) return 0;
  const at = extent && ends.length > 0 ? null : pointOf(x["location"]);
  if (at != null) return metresBetween(exit, at);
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

/** An object that holds a cut list, without the figures of the whole road: its numbers, and that its list was cut short. */
const withoutFigures = (x: unknown): unknown => (isObj(x) ? Object.fromEntries(Object.entries(x).filter(([k, v]) => typeof v !== "number" && k !== "truncated")) : x);

/** One card's lists cut together, and what is true of the rows they keep (null: nothing to say). */
function cutCard(reads: MotorwayReads, lists: readonly ListAt[], metres: (x: Row, extent: boolean) => number | null, reachM: number): { readonly reads: MotorwayReads; readonly reach: Reach | null } {
  const far = new Map<unknown, number | null>();
  const each = (r: unknown, l: ListAt, of: (list: readonly unknown[]) => unknown): unknown => changed(r, l.way, (x) => (Array.isArray(x) ? of(x) : x));
  for (const l of lists) each(reads, l, (list) => list.forEach((x) => far.set(x, isObj(x) ? metres(x, l.extent === true) : null)));
  const placed = [...far].flatMap(([x, m]) => (m === null ? [] : [{ x, m }])).sort((a, b) => a.m - b.m);
  const nearest = placed[0];
  const beyond = nearest !== undefined && nearest.m > reachM ? nearest : null;
  const stays = new Set(beyond === null ? placed.filter((p) => p.m <= reachM).map((p) => p.x) : [beyond.x]);
  const at = (x: unknown): number => far.get(x) ?? Number.MAX_VALUE;
  let cut: unknown = reads;
  for (const l of lists) {
    cut = each(cut, l, (list) => list.filter((x) => far.get(x) === null || stays.has(x)).sort((x, y) => at(x) - at(y)));
    // the towns' list is the answer itself: nothing holds it
    if (l.way.length > 2) cut = changed(cut, l.way.slice(0, -1), withoutFigures);
  }
  const reach = beyond !== null ? { beyondM: beyond.m } : nearest !== undefined && placed.length === far.size ? { beyondM: null } : null;
  return { reads: cut as MotorwayReads, reach };
}

/** The reads of an exit page: as read, but for the road's lists, which are cut to the exit's reach; `near`: what each cut card says of its rows. */
export function nearExitReads(read: MotorwayReads, exit: Junction, junctions: readonly Junction[], reachM: number = EXIT_REACH_M): { readonly reads: MotorwayReads; readonly near: NearCards } {
  const byId = new Map(junctions.map((j) => [j.id, j]));
  const near: Record<string, Reach> = {};
  let reads = read;
  for (const [card, lists] of Object.entries(NEAR_CARDS)) {
    const c = cutCard(reads, lists, (x, extent) => metresOf(x, exit, byId, extent), reachM);
    reads = c.reads;
    if (c.reach !== null) near[card] = c.reach;
  }
  return { reads: changed(reads, LORRY, countedByRows) as MotorwayReads, near };
}

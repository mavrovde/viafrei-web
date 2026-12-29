/**
 * An exit page's part of the lists that hold the whole motorway's rows (viafrei-web#358): the towns, the detours, the Land
 * messages, the lorry networks, the road weather's stations and the speed checks. On the page of one exit they are the rows
 * near it, the nearest first: a list of the whole A5 on each of its seventy exits said the same seventy times. The
 * motorway's own page lists every row.
 *
 * A list with no row within the reach keeps its nearest one, so that the page never says there is none on the road; a row
 * that says no place stays, for nobody can tell that it is far.
 */
import type { BlockRead } from "../../blocks/common.js";
import { pointOf } from "../../blocks/osm-near.js";
import { SETTINGS } from "../../lib/settings.js";
import { metresBetween, type Point } from "../../shared/geo.js";
import { arr, isObj, nonBlank, num, objOf } from "../../shared/json.js";
import type { Row } from "./along-parts.js";
import type { MotorwayReads } from "./page-parts.js";
import type { Junction } from "./route.js";

/** How far from its exit an exit page's lists reach (`WEB_EXIT_REACH_M`). */
export const EXIT_REACH_M = SETTINGS.exitReachM;

/** The cards whose rows are cut to the exit's reach, by their kind. */
export const NEAR_CARDS: readonly string[] = ["cities", "detours", "messages", "lorry", "roadweather", "speed"];

/** The two ends of a row that runs between junctions, by the names the answers give them. */
const ENDS = [["fromJunction", "toJunction"], ["junctionFrom", "junctionTo"]] as const;

/** How far a row lies from the exit: from its own place, else from the junctions it names (nothing for a stretch the exit lies in); null for a row that says neither. */
function metresOf(x: Row, exit: Junction, byId: ReadonlyMap<string, Junction>): number | null {
  const at = pointOf(x["location"]);
  if (at != null) return metresBetween(exit, at);
  const named = (v: unknown): Junction | undefined => byId.get(nonBlank(objOf(v)?.["id"]) ?? "");
  for (const [from, to] of ENDS) {
    const ends = [named(x[from]), named(x[to])].filter((j) => j !== undefined);
    const [a, b] = ends.map((j) => j.order);
    const here = exit.order;
    if (a != null && b != null && here != null && (a - here) * (b - here) <= 0) return 0;
    if (ends.length > 0) return Math.min(...ends.map((j) => metresBetween(exit, j as Point)));
  }
  const one = named(x["junction"]) ?? named(x["exit"]);
  return one === undefined ? null : metresBetween(exit, one);
}

/** The rows of a list near the exit, the nearest first, those that say no place last. */
export function nearRows(list: unknown, exit: Junction, junctions: readonly Junction[], reachM: number = EXIT_REACH_M): readonly unknown[] {
  const byId = new Map(junctions.map((j) => [j.id, j]));
  const rows = arr(list).map((x) => ({ x, m: isObj(x) ? metresOf(x, exit, byId) : null }));
  const placed = rows.filter((r): r is { x: unknown; m: number } => r.m !== null).sort((a, b) => a.m - b.m);
  const near = placed.filter((r) => r.m <= reachM);
  return [...(near.length === 0 ? placed.slice(0, 1) : near), ...rows.filter((r) => r.m === null)].map((r) => r.x);
}

/** An answer's object with every list of it cut, and the total beside a list (`<list>Total`), where there is one, less by the rows cut. */
function cut(data: unknown, near: (list: unknown) => readonly unknown[]): unknown {
  if (!isObj(data)) return data;
  const out: Record<string, unknown> = { ...data };
  for (const [key, list] of Object.entries(data)) {
    if (!Array.isArray(list)) continue;
    const kept = near(list);
    out[key] = kept;
    const total = num(data[`${key}Total`]);
    if (total !== null) out[`${key}Total`] = total - (list.length - kept.length);
  }
  return out;
}

/** The reads of an exit page: as read, but for the road's lists, which are cut to the exit's reach. */
export function nearExitReads(reads: MotorwayReads, exit: Junction, junctions: readonly Junction[]): MotorwayReads {
  const near = (list: unknown): readonly unknown[] => nearRows(list, exit, junctions);
  const over = (r: BlockRead | null | undefined, of: (data: unknown) => unknown): BlockRead | null => (r == null ? null : { ...r, data: of(r.data) });
  const along = (data: unknown): unknown => {
    if (!isObj(data)) return data;
    const lorry = data["lorryNetwork"];
    return {
      ...data,
      messages: cut(data["messages"], near),
      detours: cut(data["detours"], near),
      lorryNetwork: isObj(lorry) ? { ...lorry, blocks: arr(lorry["blocks"]).map((b) => cut(b, near)) } : lorry,
    };
  };
  return {
    ...reads,
    places: over(reads.places, near),
    along: over(reads.along, along),
    roadWeather: over(reads.roadWeather, (d) => cut(d, near)),
    speed: over(reads.speed, (d) => cut(d, near)),
  };
}

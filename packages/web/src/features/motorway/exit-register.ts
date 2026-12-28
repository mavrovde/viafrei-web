/**
 * The exit pages of the motorway register, and the one address of each: the rule the exit pages' robots and the exit
 * sitemap both follow (viafrei-web#358), so that neither can say of a page what the other does not.
 *
 * - **Every named junction has a page that lasts**: its way along the road and the towns, fuel, charging and parking
 *   around its point stand on it whatever the traffic does. So the register alone decides, never a closure or
 *   roadworks reported there now.
 * - **An interchange is one page.** Its points on two or more motorways (one name within `SAME_NAME_M`, or within
 *   `SAME_PLACE_M` whatever their names: the API's rule) are listed once, at the point of the lowest-numbered motorway;
 *   the pages of its other points name that one as their canonical.
 */
import { EXIT_SEGMENT } from "../../lib/motorway.js";
import { metresBetween, type Point } from "../../shared/geo.js";
import { nonBlank, num, objs, str } from "../../shared/json.js";
import { compareMotorways, MOTORWAY_NUMBER } from "../../site/motorways.js";
import { junctionSlug } from "./route.js";

const INTERCHANGE_KINDS: ReadonlySet<string> = new Set(["interchange", "triangle"]);
/** Two interchange points of one name this close are one interchange… */
const SAME_NAME_M = 3_000;
/** …and so are two of any names this close. */
const SAME_PLACE_M = 200;

/** The address of an exit page below its language: its motorway and its segment (`A3`, `exit-115-passau-nord`). */
export type ExitAddress = { readonly road: string; readonly slug: string };
type RegisterPoint = ExitAddress & Point & { readonly name: string; readonly code: number; readonly interchange: boolean };

/** What the register says of its exit pages. */
export type ExitRegister = {
  /** The pages that name themselves, in the register's order: the exit sitemap's. */
  readonly listed: readonly ExitAddress[];
  /** The address the page names as its canonical; null for a page the register does not hold. */
  readonly canonicalOf: (road: string, slug: string) => ExitAddress | null;
  /** The motorways with an exit page. */
  readonly roads: ReadonlySet<string>;
};

/** The location code at the end of a junction's id (`58:1:20000`), which settles two points of one motorway. */
const codeOf = (id: string | null): number => Number(id?.split(":").at(-1) ?? 0) || 0;

function pointsOf(data: unknown): readonly RegisterPoint[] {
  return objs(data).flatMap((m) => {
    const road = str(m["road"]);
    if (road === null || !MOTORWAY_NUMBER.test(road)) return [];
    return objs(m["exits"]).flatMap((j) => {
      const name = nonBlank(j["name"]);
      const lat = num(j["lat"]);
      const lon = num(j["lon"]);
      if (name === null || lat === null || lon === null) return [];
      const slug = junctionSlug({ number: str(j["number"]), name });
      if (!EXIT_SEGMENT.test(slug)) return [];
      return [{ road, slug, name: name.trim(), lat, lon, code: codeOf(str(j["id"])), interchange: INTERCHANGE_KINDS.has(String(j["kind"])) }];
    });
  });
}

const isSameInterchange = (a: RegisterPoint, b: RegisterPoint): boolean => a.road !== b.road && metresBetween(a, b) <= (a.name === b.name ? SAME_NAME_M : SAME_PLACE_M);
const byRoadThenCode = (a: RegisterPoint, b: RegisterPoint): number => compareMotorways(a.road, b.road) || a.code - b.code;

/** Each interchange point's first point: the lowest-numbered motorway's of all the points joined to it, by one step or over others. */
function firstPoints(points: readonly RegisterPoint[]): ReadonlyMap<RegisterPoint, RegisterPoint> {
  const first = new Map<RegisterPoint, RegisterPoint>();
  let open = points.filter((p) => p.interchange).sort(byRoadThenCode);
  // the points are taken lowest first, so the one a group starts from is its first point
  for (let start = open.shift(); start !== undefined; start = open.shift()) {
    const group = [start];
    // the group grows while it is walked: a point joined to one of its points belongs to it
    for (const p of group) {
      first.set(p, start);
      group.push(...open.filter((q) => isSameInterchange(p, q)));
      open = open.filter((q) => !isSameInterchange(p, q));
    }
  }
  return first;
}

const keyOf = (a: ExitAddress): string => `${a.road.toUpperCase()}/${a.slug}`;

/** The register read from `listMotorways` with every junction; null when it names no exit page: an answer gone wrong, never "no exits". */
export function exitRegisterOf(data: unknown): ExitRegister | null {
  const points = pointsOf(data);
  if (points.length === 0) return null;
  const first = firstPoints(points);
  const canonical = new Map<string, ExitAddress>();
  for (const p of points) {
    const own = first.get(p) ?? p;
    // two junctions of a motorway with one number and name share a page; it is its own as soon as one of them is (the
    // A46's exit Hilden beside its crossing with the A3)
    if (own === p || !canonical.has(keyOf(p))) canonical.set(keyOf(p), { road: own.road, slug: own.slug });
  }
  return {
    listed: [...canonical].filter(([key, to]) => keyOf(to) === key).map(([, to]) => to),
    canonicalOf: (road, slug) => canonical.get(keyOf({ road, slug })) ?? null,
    roads: new Set(points.map((p) => p.road)),
  };
}

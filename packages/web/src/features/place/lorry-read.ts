/** The read of the lorry card. */
import type { ApiCache } from "../../api/cache.js";
import { type BlockRead, readBlock, withRows } from "../../blocks/common.js";
import { SETTINGS } from "../../lib/settings.js";
import { isObj, str } from "../../shared/json.js";
import type { Lang } from "../../site/pages.js";
import { atText, cellCentreOf, geodesicMetres, type Point, pointAt } from "./cells.js";
import { PLACE_LIMITS, PLACE_RINGS_M } from "./rules.js";

/**
 * The lorry card's two reads (lorry parks, rest areas) are shared by every point of a cell, as the speed card's: each
 * kind is asked once at the centre of the point's `LORRY_CELL_DEG` cell, within the card's 15 km plus the cell's half
 * diagonal (`LORRY_CELL_MARGIN_M`) and up to `LORRY_CELL_LIMIT` rows. A point keeps the rows within its own 15 km, the
 * nearest `PLACE_LIMITS.lorry` by their distance from the point (then by id, the API's order), each given that
 * distance (`geodesicMetres`, rounded as the API rounds): the rows and figures a read at the point gives.
 *
 * Exact or not used: a row the cell's answer left out (it holds `LORRY_CELL_LIMIT` rows) lies at least as far from the
 * centre as its farthest row, so at least that, less the point's distance from the centre, from the point. When that
 * bound does not prove the point's rows complete, or a row has no location, the kind is read at the point, as before.
 */
export const LORRY_CELL_DEG = SETTINGS.lorryCellMillideg / 1000;

/** At least the cell's half diagonal, rounded up: 2.78 km of latitude and 1.90 km of longitude at 47 degrees north for 0.05 degrees; checked at boot (`cellHalfDiagonalM`). */
export const LORRY_CELL_MARGIN_M = SETTINGS.lorryCellMarginM;

export const LORRY_CELL_LIMIT = SETTINGS.lorryCellLimit;

const LORRY_KINDS = ["truck", "rest_area"] as const;

/** The point's rows off a cell's answer of one lorry kind; null when they cannot be proved to be a point read's rows. */
export function lorryRowsAt(r: BlockRead, point: Point, centre: Point): BlockRead | null {
  if (!Array.isArray(r.data)) return r;
  const rows = r.data.filter(isObj);
  if (rows.length !== r.data.length) return null;
  const placed = rows.map((x) => ({ x, at: pointAt(x) }));
  if (placed.some((p) => p.at === null)) return null;
  const truncated = rows.length >= LORRY_CELL_LIMIT;
  const bound = truncated ? Math.max(...placed.map((p) => geodesicMetres(centre, p.at!))) - geodesicMetres(centre, point) : Number.POSITIVE_INFINITY;
  const id = (x: Readonly<Record<string, unknown>>): string => str(x["id"]) ?? "";
  const near = placed
    .map((p) => ({ x: p.x, m: geodesicMetres(point, p.at!) }))
    .filter((p) => p.m <= PLACE_RINGS_M.lorry)
    .sort((a, b) => a.m - b.m || (id(a.x) < id(b.x) ? -1 : id(a.x) > id(b.x) ? 1 : 0));
  const kept = near.slice(0, PLACE_LIMITS.lorry);
  const exact = kept.length === PLACE_LIMITS.lorry ? kept[kept.length - 1]!.m < bound : PLACE_RINGS_M.lorry < bound;
  if (!exact) return null;
  return withRows(r, kept.map((p) => ({ ...p.x, distanceM: Math.round(p.m) })));
}

/** One lorry kind's read for the point `at`: off its cell's answer when that is exact (`lorryRowsAt`), else at the point. */
async function readLorryKind(cache: ApiCache, lang: Lang, at: string, kind: (typeof LORRY_KINDS)[number], t: { readonly timeoutMs?: number; readonly signal?: AbortSignal }): Promise<BlockRead | null> {
  const atPoint = (): Promise<BlockRead | null> => readBlock(cache, lang, "/v1/parking-options", { at, radius_m: PLACE_RINGS_M.lorry, limit: PLACE_LIMITS.lorry, kind }, t);
  const [lat, lon] = at.split(",").map(Number);
  if (lat === undefined || lon === undefined || !Number.isFinite(lat) || !Number.isFinite(lon)) return atPoint();
  const point = { lat, lon };
  const centre = cellCentreOf(point, LORRY_CELL_DEG);
  const cell = await readBlock(cache, lang, "/v1/parking-options", { at: atText(centre), radius_m: PLACE_RINGS_M.lorry + LORRY_CELL_MARGIN_M, limit: LORRY_CELL_LIMIT, kind }, t);
  // a cell read that failed is the card's error, as a point read that failed is: no second read while the API refuses
  if (cell === null) return null;
  return lorryRowsAt(cell, point, centre) ?? atPoint();
}

/** The lorry card's read: both kinds (`readLorryKind`), merged (`mergedRows`). */
export async function readLorry(cache: ApiCache, lang: Lang, at: string, t: { readonly timeoutMs?: number; readonly signal?: AbortSignal } = {}): Promise<BlockRead | null> {
  const [a, b] = await Promise.all(LORRY_KINDS.map((kind) => readLorryKind(cache, lang, at, kind, t)));
  return mergedRows(a ?? null, b ?? null);
}

/**
 * The lorry card's two reads (lorry parks and rest areas, the main app's "Lkw-Parken und Rastanlagen") as one: their
 * rows nearest first, the credits of both, stale when either is; null when either did not answer with a list, so the
 * card says it could not be read rather than show half of what it names.
 */
export function mergedRows(a: BlockRead | null, b: BlockRead | null): BlockRead | null {
  if (a === null || b === null || !Array.isArray(a.data) || !Array.isArray(b.data)) return null;
  const reads = [a, b];
  const head = a;
  const rows = reads.flatMap((x) => x.data as unknown[]);
  const dist = (x: unknown): number => (isObj(x) && typeof x["distanceM"] === "number" ? x["distanceM"] : Number.POSITIVE_INFINITY);
  const attribution = reads.flatMap((x) => x.meta.attribution).filter((x, i, all) => all.findIndex((y) => y.family === x.family && y.text === x.text) === i);
  return { ...head, data: [...rows].sort((x, y) => dist(x) - dist(y)), meta: { ...head.meta, attribution }, stale: reads.some((x) => x.stale) };
}

/** The read of the speed card. */
import type { ApiCache } from "../../api/cache.js";
import { type BlockRead, readBlock } from "../../blocks/common.js";
import { SETTINGS } from "../../lib/settings.js";
import { isObj } from "../../shared/json.js";
import type { Lang } from "../../site/pages.js";
import { atText, cellCentreOf, geodesicMetres, type Point, pointAt } from "./cells.js";
import { PLACE_LIMITS, PLACE_RINGS_M } from "./rules.js";

/**
 * The speed card's read is shared by every point in one grid cell (`SPEED_CELL_DEG` square, about 2.2 km by 1.4 km):
 * it is asked once at the cell's centre, within the card's ring plus the cell's half diagonal (`SPEED_CELL_MARGIN_M`),
 * so it holds every site within the ring of any point of the cell. Each point then keeps the rows within its own ring
 * (`PLACE_RINGS_M.speed`), by the row's location, so the card lists what a read at the point lists. Neighbouring object
 * pages (the charging sites of one town, a station and its stops) thus ask the API once per cell, not once each. A row
 * without a location cannot be placed in a ring and is not listed. Where the cell holds more sites than the read's
 * limit, the API's choice of rows covers the wider ring, as at the point it covers the point's ring: either is a part.
 */
export const SPEED_CELL_DEG = SETTINGS.speedCellMillideg / 1000;

/** At least the cell's half diagonal, rounded up: 0.01 degrees of latitude (1.11 km) and of longitude at 47 degrees north (0.76 km) by default; checked at boot (`cellHalfDiagonalM`). */
export const SPEED_CELL_MARGIN_M = SETTINGS.speedCellMarginM;

/** {@link speedCellOf} of a "lat,lon" text; the text itself when it is no point. */
export function speedCellAt(at: string): string {
  const [lat, lon] = at.split(",").map(Number);
  return lat === undefined || lon === undefined || !Number.isFinite(lat) || !Number.isFinite(lon) ? at : speedCellOf({ lat, lon });
}

/** The centre of the speed cell `at` lies in, "lat,lon". */
export function speedCellOf(at: Point): string {
  return atText(cellCentreOf(at, SPEED_CELL_DEG));
}

/**
 * The speed read of the cell `at` lies in, with only the rows within the card's ring of `at`. The API orders a block
 * by kind and street, not by distance, so a block the cell's answer filled to its limit may have left out a row within
 * the point's ring; then, or when a row has no location, the point is read as before (its own ring and limit).
 */
export async function readSpeedCell(cache: ApiCache, lang: Lang, at: string, t: { readonly timeoutMs?: number; readonly signal?: AbortSignal } = {}): Promise<BlockRead | null> {
  const atPoint = (): Promise<BlockRead | null> => readBlock(cache, lang, "/v1/speed-cameras", { at, radius_m: PLACE_RINGS_M.speed, limit: PLACE_LIMITS.speed }, t);
  const [lat, lon] = at.split(",").map(Number);
  if (lat === undefined || lon === undefined || !Number.isFinite(lat) || !Number.isFinite(lon)) return atPoint();
  const point = { lat, lon };
  const r = await readBlock(cache, lang, "/v1/speed-cameras", { at: speedCellOf(point), radius_m: PLACE_RINGS_M.speed + SPEED_CELL_MARGIN_M, limit: PLACE_LIMITS.speed }, t);
  if (r === null || !isObj(r.data)) return r;
  const blocks = [r.data["official"], r.data["osm"]];
  if (!blocks.every(Array.isArray)) return r;
  const full = blocks.some((b) => (b as unknown[]).length >= PLACE_LIMITS.speed);
  const unplaced = blocks.some((b) => (b as unknown[]).some((x) => !isObj(x) || pointAt(x) === null));
  if (full || unplaced) return atPoint();
  const within = (v: unknown): unknown => (v as unknown[]).filter((x) => geodesicMetres(point, pointAt(x as Readonly<Record<string, unknown>>)!) <= PLACE_RINGS_M.speed);
  return { ...r, data: { ...r.data, official: within(r.data["official"]), osm: within(r.data["osm"]) } };
}

/** Which stops of the public transport card link their station page. */
import type { ApiCache } from "../../api/cache.js";
import type { BlockRead } from "../../blocks/common.js";
import { OSM_STATION_FAMILY, osmDecidedSlugsOf } from "../../blocks/osm-station-notice.js";
import { readStationIndex } from "../../blocks/station-index.js";
import type { Attribution } from "../../home/germany-now.js";
import { isObj, objs, str } from "../../shared/json.js";
import { isStationSlug } from "../../site/stations.js";

/** The slug of a stop's station page; null for a stop without one. */
export function stationSlugOf(stop: Readonly<Record<string, unknown>>): string | null {
  const slug = str(stop["slug"]);
  return slug !== null && isStationSlug(slug) ? slug : null;
}

/**
 * The held station catalogue the card links its stops' pages against: read only when a stop of `stops` names a station
 * page; undefined when none does, null when it could not be read (the stops are then named, not linked, so the cards
 * never wait on or fail for it).
 */
export async function stationLinksOf(cache: ApiCache, stops: BlockRead | null, timeoutMs?: number): Promise<BlockRead | null | undefined> {
  const named = isObj(stops?.data) && objs(stops.data["stops"]).some((x) => stationSlugOf(x) !== null);
  return named ? readStationIndex(cache, timeoutMs) : undefined;
}

type StationLinks = {
  readonly isLinked: (slug: string) => boolean;
  /** The credit a link to this page owes: that of the OpenStreetMap match which alone decided it; null for any other. */
  readonly owes: (slug: string | null) => Attribution | null;
};
/**
 * The rule of the links: a page the OpenStreetMap match alone decided is linked only where the catalogue credits the
 * match; without a catalogue none is.
 */
export function stationLinks(catalogue: BlockRead | null | undefined): StationLinks {
  if (catalogue === null || catalogue === undefined) return { isLinked: () => false, owes: () => null };
  const decided = osmDecidedSlugsOf(catalogue.data);
  const credit = catalogue.meta.attribution.find((a) => a.family === OSM_STATION_FAMILY) ?? null;
  return { isLinked: (slug) => credit !== null || !decided.has(slug), owes: (slug) => (slug !== null && decided.has(slug) ? credit : null) };
}

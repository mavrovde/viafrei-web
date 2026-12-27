/** The live map's reads of viafrei-api. */
import type { ApiCache } from "../../api/cache.js";
import { apiLangOf } from "../../api/client.js";
import { readBlock } from "../../blocks/common.js";
import { metaOf } from "../../shared/answer-meta.js";
import { withDeadline } from "../../lib/fill.js";
import { isObj } from "../../shared/json.js";
import type { Lang } from "../../site/pages.js";
import type { LiveMapReads } from "./figure.js";
import type { OverlayReads } from "./overlay.js";

type Timeout = { readonly timeoutMs?: number };

const LINES_PATH = "/v1/map/layers/motorways" as const;
const STATES_PATH = "/v1/map/motorway-states" as const;

/** The figure's reads: the lines (null without them) and the states now beside them (null when they fail). */
export async function readLiveMap(cache: ApiCache, lang: Lang, o: Timeout = {}): Promise<LiveMapReads | null> {
  const [lines, states] = await Promise.all([readBlock(cache, lang, LINES_PATH, undefined, o), readBlock(cache, lang, STATES_PATH, undefined, o)]);
  return lines === null ? null : { lines, states };
}

/** The same, or null past `ms`: a late or failed read drops only the live map, and the page draws its base map instead. */
export const readLiveMapWithin = (cache: ApiCache, lang: Lang, ms: number, o: Timeout = {}): Promise<LiveMapReads | null> =>
  withDeadline(readLiveMap(cache, lang, o).catch(() => null), ms, null);

/** The overlay's reads, now or at a past full hour of today; null when the lines or the states are not read, "no-hour" for an hour the API does not offer. */
export async function readOverlay(cache: ApiCache, lang: Lang, hour: number | null, o: Timeout = {}): Promise<OverlayReads | "no-hour" | null> {
  const [lines, a, stations, warn] = await Promise.all([
    readBlock(cache, lang, LINES_PATH, undefined, o),
    cache.get<unknown>(STATES_PATH, hour === null ? undefined : { hour }, { apiLang: apiLangOf(lang), ...o }),
    readBlock(cache, lang, "/v1/map/layers/rail-stations", undefined, o),
    hour === null ? readBlock(cache, lang, "/v1/map/layers/weather-districts", undefined, o) : null,
  ]);
  if (a.state === "not-found") return "no-hour";
  if (lines === null || (a.state !== "fresh" && a.state !== "stale")) return null;
  const e: unknown = a.envelope;
  const meta = isObj(e) && isObj(e["meta"]) ? metaOf(e["meta"]) : null;
  if (meta === null || !isObj(e)) return null;
  return { lines, states: { data: e["data"], meta, heldMs: a.ageMs, stale: a.state === "stale" }, stations, warn, hour };
}

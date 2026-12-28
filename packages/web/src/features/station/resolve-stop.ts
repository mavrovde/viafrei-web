/** What the address of a stop around a station resolves to (#1043). */
import { apiLangFor } from "../../api/client.js";
import { readBlock } from "../../blocks/common.js";
import { logLine } from "../../lib/log.js";
import type { Lang } from "../../site/pages.js";
import { stationAddress, stationPath } from "../../site/stations.js";
import { noStation, type StationApiPath } from "./resolve.js";
import { STATION_NEARBY, STOP_VIEW } from "./rules.js";
import { headerOf, pointOf, sectionsOf } from "./sections.js";
import { stopViewHtml } from "./stop-view.js";
import { boardsOf, hasOddPageKey, isStation, stationStopPath, STOP_KEY, stopOf } from "./stops.js";

/** #1043 (c): a stop around a station on its own address — its view, its names and its addresses. */
type StationStopAnswer =
  | { readonly kind: "unavailable" }
  | { readonly kind: "missing"; readonly gonePath?: `/${string}` }
  /** The station is gone (`StationPageAnswer`), or no stop of a known one's walk holds an old stop address (`OLD_STOP_KEY`): 410, no redirect, no link. */
  | { readonly kind: "gone"; readonly gonePath?: `/${string}` }
  | { readonly kind: "redirect"; readonly to: `/${string}` }
  | { readonly kind: "page"; readonly slug: string; readonly html: string; readonly path: `/${string}`; readonly back: `/${string}`; readonly stop: string; readonly station: string; readonly town: string | null };

/**
 * The stop address the 0.11 site linked: a DELFI quay-level id folded, five parts (`de-08317-33014-1-1`: country,
 * Kreis, stop place, area, quay). Today's views are keyed by the stop place alone (three parts, `STOP_KEY`), so an
 * address of this shape that no stop of the walk holds is gone for good (owner: 410, never a redirect).
 */
const OLD_STOP_KEY = /^[a-z]{2}-\d{5}-[A-Za-z0-9_.]{1,40}-[A-Za-z0-9_.]{1,20}-[A-Za-z0-9_.]{1,20}$/u;

/**
 * A stop around a station, on viafrei-api (row #27): the station's page read (its name, its point, a respelt or moved
 * slug's address), then the one stop within the walk that holds the key (`/v1/stop-boards` with `stop_key`), however far
 * down the station's list it is, with every departure of the window up to the `per_stop` ceiling.
 *
 * An address stays good while its stop place is there (viafrei-web#358): every stop place of the walk is in the
 * `pageKeys` of exactly one stop, so the key of one folded into another stop is a 301 to that stop's page, and the key of
 * the station itself a 301 to the station's page. Which stop that is the API alone says (`StopBoard.slug`), by the rule
 * its stop catalogue leaves it out by, so no address of the sitemaps redirects.
 *
 * A key no stop holds is the 404, an old five-part one (`OLD_STOP_KEY`) the 410, as is every stop of a station that is
 * gone. A stop whose own page key has no valid shape is a 404 with a line in the log. A read that failed or answered in
 * another shape, a stop without its name, its distance or its keys too, says nothing about the address: the 503, never
 * a 404 or a 410.
 */
export async function resolveStationStop(lang: Lang, raw: string, key: string, api: StationApiPath): Promise<StationStopAnswer> {
  const a = stationAddress(raw);
  if (a.kind === "none" || !STOP_KEY.test(key)) return { kind: "missing" };
  if (a.kind === "respell") return { kind: "redirect", to: stationStopPath(lang, a.slug, key) };
  const t = api.timeoutMs === undefined ? {} : { timeoutMs: api.timeoutMs };
  const r = await api.cache.get<unknown>("/v1/stations/{stationId}/page", { stationId: a.slug, departures: 1 }, { apiLang: apiLangFor("/v1/stations/{stationId}/page", lang), essential: true, ...t });
  if (r.state === "not-found") return noStation(r, stationStopPath(lang, a.slug, key));
  if (r.state !== "fresh" && r.state !== "stale") return { kind: "unavailable" };
  const s = sectionsOf((r.envelope as { data?: unknown }).data);
  if (s === null) return { kind: "unavailable" };
  const h = headerOf(s);
  if (h.slug !== null && h.slug !== a.slug) return { kind: "redirect", to: stationStopPath(lang, h.slug, key) };
  const p = pointOf(s);
  if (p === null) return { kind: "missing" };
  const at = `${p.lat.toFixed(5)},${p.lon.toFixed(5)}`;
  const stops = await readBlock(api.cache, lang, "/v1/stop-boards", { at, radius_m: STOP_VIEW.radiusM, per_stop: STOP_VIEW.perStop, duration_min: STOP_VIEW.durationMin, modes: STATION_NEARBY.modes.join(","), stop_key: key }, t);
  const boards = stops === null ? null : boardsOf(stops.data);
  if (stops === null || boards === null) return { kind: "unavailable" };
  const [board] = boards;
  if (board === undefined) return { kind: OLD_STOP_KEY.test(key) ? "gone" : "missing" };
  if (isStation(board, a.slug)) return { kind: "redirect", to: stationPath(lang, a.slug) };
  const stop = stopOf(board);
  // its own key can stand in no address, so no page is ever at it: no reload mends that
  if (hasOddPageKey(board)) {
    logLine(40, { kind: "stop_without_page", key }, "a stop the API holds has a page key of no valid shape: its address is a 404");
    return { kind: "missing" };
  }
  // a name, a distance or the keys are missing: a fault of the answer, which says nothing about the address
  if (stop === null || stop.key === null) return { kind: "unavailable" };
  if (stop.key !== key) return { kind: "redirect", to: stationStopPath(lang, a.slug, stop.key) };
  const html = stopViewHtml(lang, { slug: a.slug, name: h.name }, stops, stop, api.now?.() ?? new Date());
  return { kind: "page", slug: a.slug, html, path: stationStopPath(lang, a.slug, key), back: `${stationPath(lang, a.slug)}#pcard-station-nearby`, stop: stop.name, station: h.name, town: h.city };
}

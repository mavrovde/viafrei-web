/** What the address of a stop around a station resolves to (#1043). */
import { apiLangFor } from "../../api/client.js";
import { readBlock } from "../../blocks/common.js";
import { logLine } from "../../lib/log.js";
import { lastReportedOf, movedOf, type PageAnswer, toldBy } from "../../lib/page-answer.js";
import type { Lang } from "../../site/pages.js";
import { stationAddress, stationPath } from "../../site/stations.js";
import type { StationApiPath } from "./resolve.js";
import { STATION_NEARBY, STOP_VIEW } from "./rules.js";
import { headerOf, pointOf, sectionsOf } from "./sections.js";
import { stopViewHtml } from "./stop-view.js";
import { boardsOf, hasOddPageKey, isStation, stationStopPath, STOP_KEY, stopOf } from "./stops.js";

/** #1043 (c): a stop around a station on its own address — its view, its names and its addresses. */
type StationStopAnswer = PageAnswer<{ readonly slug: string; readonly html: string; readonly back: `/${string}`; readonly stop: string; readonly station: string; readonly town: string | null }>;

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
 * A key no stop holds is unknown when the API says so now (an old copy of the walk says nothing: untold); every stop of
 * a station that is gone is ended with it. A stop whose own page key has no valid shape is unknown, with a line in the
 * log. A read that failed or answered in another shape, a stop without its name, its distance or its keys too, says
 * nothing about the address: untold.
 */
export async function resolveStationStop(lang: Lang, raw: string, key: string, api: StationApiPath): Promise<StationStopAnswer> {
  const a = stationAddress(raw);
  if (a.kind === "none" || !STOP_KEY.test(key)) return { state: "unknown" };
  const t = api.timeoutMs === undefined ? {} : { timeoutMs: api.timeoutMs };
  const r = await api.cache.get<unknown>("/v1/stations/{stationId}/page", { stationId: a.slug, departures: 1 }, { apiLang: apiLangFor("/v1/stations/{stationId}/page", lang), essential: true, ...t });
  if (r.state !== "fresh" && r.state !== "stale") return toldBy(r);
  const s = sectionsOf((r.envelope as { data?: unknown }).data);
  const h = s === null ? null : headerOf(s);
  const moved = movedOf(r, "stop", lang, { slug: a.slug, stop: key }, h?.slug);
  if (moved !== null) return moved;
  if (s === null || h === null) return { state: "untold" };
  const p = pointOf(s);
  if (p === null) return { state: r.state === "stale" ? "untold" : "unknown" };
  const at = `${p.lat.toFixed(5)},${p.lon.toFixed(5)}`;
  const stops = await readBlock(api.cache, lang, "/v1/stop-boards", { at, radius_m: STOP_VIEW.radiusM, per_stop: STOP_VIEW.perStop, duration_min: STOP_VIEW.durationMin, modes: STATION_NEARBY.modes.join(","), stop_key: key }, t);
  const boards = stops === null ? null : boardsOf(stops.data);
  if (stops === null || boards === null) return { state: "untold" };
  const [board] = boards;
  if (board === undefined) return { state: stops.stale ? "untold" : "unknown" };
  if (isStation(board, a.slug)) return { state: "moved", to: stationPath(lang, a.slug) };
  const stop = stopOf(board);
  // its own key can stand in no address, so no page is ever at it: no reload mends that
  if (hasOddPageKey(board)) {
    logLine(40, { kind: "stop_without_page", key }, "a stop the API holds has a page key of no valid shape: its address is a 404");
    return { state: "unknown" };
  }
  // a name, a distance or the keys are missing: a fault of the answer, which says nothing about the address
  if (stop === null || stop.key === null) return { state: "untold" };
  if (stop.key !== key) return { state: "moved", to: stationStopPath(lang, a.slug, stop.key) };
  const html = stopViewHtml(lang, { slug: a.slug, name: h.name }, stops, stop, api.now?.() ?? new Date());
  return { state: "current", ...lastReportedOf(r), slug: a.slug, html, path: stationStopPath(lang, a.slug, key), back: `${stationPath(lang, a.slug)}#pcard-station-nearby`, stop: stop.name, station: h.name, town: h.city };
}

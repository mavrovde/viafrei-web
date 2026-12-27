/** What the address of a stop around a station resolves to (#1043). */
import { apiLangFor } from "../../api/client.js";
import { blockReadOf, readBlock } from "../../blocks/common.js";
import { isObj } from "../../shared/json.js";
import type { Lang } from "../../site/pages.js";
import { stationAddress, stationPath } from "../../site/stations.js";
import { noStation, type StationApiPath } from "./resolve.js";
import { STATION_NEARBY, STOP_VIEW } from "./rules.js";
import { headerOf, pointOf, sectionsOf } from "./sections.js";
import { stopViewHtml } from "./stop-view.js";
import { STOP_KEY } from "./stops.js";

/** #1043 (c): a stop around a station on its own address — its view, its names and its addresses; never indexed. */
type StationStopAnswer =
  | { readonly kind: "unavailable" }
  | { readonly kind: "missing"; readonly gonePath?: `/${string}` }
  /** The station is gone (`StationPageAnswer`), or an old stop address of a known one (`OLD_STOP_KEY`) names no stop of its walk: 410, no redirect, no link. */
  | { readonly kind: "gone"; readonly gonePath?: `/${string}` }
  | { readonly kind: "redirect"; readonly to: `/${string}` }
  | { readonly kind: "page"; readonly slug: string; readonly html: string; readonly path: `/${string}`; readonly back: `/${string}`; readonly stop: string; readonly station: string; readonly town: string | null };

/**
 * The stop address the 0.11 site linked: a DELFI quay-level id folded, five parts (`de-08317-33014-1-1`: country,
 * Kreis, stop place, area, quay). Today's views are keyed by the stop place alone (three parts, `familyOf`), so an
 * address of this shape that names no stop of the walk is gone for good (owner: 410, never a redirect).
 */
export const OLD_STOP_KEY = /^[a-z]{2}-\d{5}-[A-Za-z0-9_.]{1,40}-[A-Za-z0-9_.]{1,20}-[A-Za-z0-9_.]{1,20}$/u;

/** A stop's view address (`/<lang>/station/<slug>/stop/<key>`). */
export const stationStopPath = (lang: Lang, slug: string, key: string): `/${string}` => `${stationPath(lang, slug)}/stop/${key}`;

/**
 * A stop around a station, on viafrei-api (row #27): the station's page read (its name, its point, a respelt or moved
 * slug's address), the stop boards within the walk (`/v1/stop-boards`, every departure of the window up to the
 * `per_stop` ceiling) and the station's own stop place (its board's `stopCode`, left out of the list as on the
 * station's card); the stop is the one whose family the key folds. 404 for a key naming no stop of the walk, 410 for an
 * old five-part address (`OLD_STOP_KEY`) of a known station naming none, and for every stop of a station that is gone.
 * Without the station's own board its stop place is unknown and takes a place among the stops asked, so one of the walk
 * may have fallen off the list: a key found is still the page, a key not found is then the 503, never a 404 or a 410.
 * A station the API says to have no board of its own (its 404 of type `not-found`) is no such case: asking again changes
 * nothing, so a key not found is the 404 or the 410 (prod 2026-12-27: old addresses of such stations answered 503 for
 * good). Its list is the one its card shows, cut alike: a stop past that end is linked nowhere, and is the 404 too.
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
  const n = STATION_NEARBY;
  const boardPath = "/v1/stations/{stationId}/departures";
  const [stops, own] = await Promise.all([
    readBlock(api.cache, lang, "/v1/stop-boards", { at, radius_m: n.stopsM, limit: n.stops + 1, per_stop: STOP_VIEW.perStop, duration_min: STOP_VIEW.durationMin, modes: n.modes.join(",") }, t),
    api.cache.get<unknown>(boardPath, { stationId: a.slug, limit: 1 }, { apiLang: apiLangFor(boardPath, lang), ...t }),
  ]);
  if (stops === null) return { kind: "unavailable" };
  const board = blockReadOf(own);
  const boardUnread = board === null && !(own.state === "not-found" && own.said === true);
  const st = board !== null && isObj(board.data) && isObj(board.data["station"]) ? board.data["station"]["stopCode"] : null;
  const view = stopViewHtml(lang, { slug: a.slug, name: h.name, family: typeof st === "string" ? st : null }, stops, key, api.now?.() ?? new Date());
  if (view === null && boardUnread) return { kind: "unavailable" };
  if (view === null) return { kind: OLD_STOP_KEY.test(key) ? "gone" : "missing" };
  return { kind: "page", slug: a.slug, html: view.html, path: stationStopPath(lang, a.slug, key), back: `${stationPath(lang, a.slug)}#pcard-station-nearby`, stop: view.stop, station: h.name, town: h.city };
}

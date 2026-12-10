/**
 * #1182 on viafrei-api (row #23 of the move off the digest): the stations nearest the visitor's place on the station
 * index — named by the place (the Gemeinde the point lies in or is nearest, `/v1/location`'s `gemeinde.name`), never by a coordinate — read from
 * `GET /v1/stations?at=&radius_m=` (railway stations within `STATION_NEAR_M`, nearest first). The block's shape is the
 * digest's (`STATION_NEAR_OPEN`, the heading, the lead naming the place, one linked row per station with its distance),
 * its credits the answer's own families, and a station named by the OpenStreetMap match carries its ODbL notice (a
 * station so named without its credit is left out).
 */
import { esc } from "@viafrei/design";
import type { ApiCache } from "../api/cache.js";
import { slugOfAgs } from "../lib/place-catalogue.js";
import type { Lang } from "../site/pages.js";
import { isStationSlug, stationPath } from "../site/stations.js";
import { contextOf, creditsOf, readBlock, sourcesFoot, type BlockRead } from "./common.js";
import { BLOCKS_COPY, fill } from "./copy.js";
import { LOCATION_PATH } from "./charging-page.js";
import { namesOsm, osmNoticeOf, osmStationNoticeHtml } from "./osm-station-notice.js";
import { distanceText, placePointOf } from "./place-fuel.js";
import { STATION_NEAR_M, STATION_NEIGHBOURS } from "./station-page.js";

/** The block's root, as the digest wrote it and the near script checks it. */
export const STATION_NEAR_OPEN = '<section class="station-near" id="station-near" aria-labelledby="station-near-t">';

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);

/** A key's point (`lat,lon`, 5 decimals): a point as it is, a Gemeinde by its key or its page's slug at its overview's point. */
async function pointOf(cache: ApiCache, lang: Lang, at: string, timeoutMs: number): Promise<string | null | undefined> {
  const pt = /^pt:(-?\d{1,2}(?:\.\d{1,6})?),(-?\d{1,3}(?:\.\d{1,6})?)$/u.exec(at);
  if (pt !== null) return `${Number(pt[1]).toFixed(5)},${Number(pt[2]).toFixed(5)}`;
  let slug: string | null | undefined = at.startsWith("slug:") ? at.slice("slug:".length) : null;
  if (/^ags:\d{8}$/u.test(at)) slug = await slugOfAgs(cache, at, timeoutMs);
  if (slug === null || slug === undefined) return slug;
  return placePointOf(cache, lang, slug, { timeoutMs });
}

type NearRow = { readonly slug: string; readonly name: string; readonly metres: number; readonly family: string | null };

/** The rows that may be shown: a station page's slug, a name, a distance; one per slug, nearest first, at most so many. */
function rowsOf(read: BlockRead): { readonly rows: readonly NearRow[]; readonly osm: boolean } {
  const osmCredit = osmNoticeOf(true, read.meta);
  let osm = false;
  const rows = (Array.isArray(read.data) ? read.data : []).filter(isObj).flatMap((x): NearRow[] => {
    const slug = typeof x["slug"] === "string" ? x["slug"] : null;
    const name = typeof x["name"] === "string" ? x["name"].trim() : "";
    const metres = typeof x["distanceM"] === "number" && Number.isFinite(x["distanceM"]) ? x["distanceM"] : null;
    if (slug === null || !isStationSlug(slug) || name === "" || metres === null) return [];
    // a station whose page exists by the OpenStreetMap match is shown only with its notice
    if (namesOsm(x["odblDatabases"])) {
      if (osmCredit === "unshowable" || osmCredit === null) return [];
      osm = true;
    }
    return [{ slug, name, metres, family: typeof x["sourceFamily"] === "string" ? x["sourceFamily"] : null }];
  });
  const once = rows.filter((x, i, all) => all.findIndex((y) => y.slug === x.slug) === i).sort((a, b) => a.metres - b.metres);
  return { rows: once.slice(0, STATION_NEIGHBOURS), osm };
}

/** The block for one place: its heading, the lead naming the place, the list (or the "none within" line), its credits. */
export function renderStationNear(lang: Lang, place: string, read: BlockRead): string {
  const c = BLOCKS_COPY[lang].station.index;
  const MARK = "\u0000";
  const line = (s: string): string =>
    esc(fill(s, { km: String(STATION_NEAR_M / 1000), place: MARK }))
      .split(MARK)
      .join(`<span translate="no">${esc(place)}</span>`);
  const { rows, osm } = rowsOf(read);
  const list = rows.map((x) => `<li><a href="${esc(stationPath(lang, x.slug))}" translate="no">${esc(x.name)}</a> <span class="pcard__sub">${esc(distanceText(lang, x.metres))}</span></li>`);
  const body = rows.length === 0 ? `<p class="stpage__lead">${line(c.nearNone)}</p>` : `<p class="stpage__lead">${line(c.nearLead)}</p><ul class="stpage__list">${list.join("")}</ul>`;
  const shown = new Set(rows.map((x) => x.family).filter((f): f is string => f !== null));
  const credits = rows.length === 0 ? "" : sourcesFoot(lang, creditsOf(contextOf(lang, read), read.meta.attribution.filter((a) => shown.has(a.family))));
  const osmCredit = osm ? osmNoticeOf(true, read.meta) : null;
  const notice = osmCredit === null || osmCredit === "unshowable" ? "" : osmStationNoticeHtml(lang, read.meta, osmCredit);
  return `${STATION_NEAR_OPEN}<h2 class="station-top__h" id="station-near-t">${esc(c.nearHead)}</h2>${body}${credits}${notice}</section>`;
}

export type StationNearApi = { readonly kind: "ok"; readonly html: string } | { readonly kind: "missing" } | { readonly kind: "failed" };

/**
 * The block for a place key (`pt:`, `ags:`, `slug:`): "missing" for a key that names no German place (a malformed
 * key, an unknown slug, a point outside every Gemeinde), "failed" when a read did not answer.
 */
export async function stationNearFromApi(cache: ApiCache, lang: Lang, at: string, o: { readonly timeoutMs: number }): Promise<StationNearApi> {
  const point = await pointOf(cache, lang, at, o.timeoutMs);
  if (point === null) return { kind: "missing" };
  if (point === undefined) return { kind: "failed" };
  const t = { timeoutMs: o.timeoutMs };
  const [where, stations] = await Promise.all([
    readBlock(cache, lang, LOCATION_PATH, { at: point }, t),
    readBlock(cache, lang, "/v1/stations", { at: point, radius_m: STATION_NEAR_M, limit: STATION_NEIGHBOURS * 3, railway: true }, t),
  ]);
  if (where === null || stations === null) return { kind: "failed" };
  const g = isObj(where.data) && isObj(where.data["gemeinde"]) ? where.data["gemeinde"]["name"] : null;
  if (typeof g !== "string" || g.trim() === "") return { kind: "missing" };
  return { kind: "ok", html: renderStationNear(lang, g.trim(), stations) };
}

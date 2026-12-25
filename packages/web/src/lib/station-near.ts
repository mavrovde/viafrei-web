/**
 * #1182, the data steward's ruling of 2026-11-08 (point 2, `data-sources` "Stations near the visitor on the station
 * index"): the station catalogue `/<lang>/station` opens, after its search, with the stations nearest the visitor's
 * place — found by the existing location ladder ONLY, exactly as the home and the place bar find it:
 *
 *  - L2, the approximate place from the IP address (`location/server.ts` `motorwayIpCell`): the local DB-IP Lite
 *    file, in memory; never asked for a crawler, `DNT: 1` or `Sec-GPC: 1`; only the cell goes on, to viafrei-api
 *    (`blocks/station-near.ts`: `/v1/location` and `/v1/stations` at the cell); DB-IP's CC BY 4.0 line stands under the block whenever the lookup ran.
 *  - L1 / L3, the browser's position and the remembered choice: what the location island wrote on a click in the
 *    place bar (the ~500 m cell rounded ON THE DEVICE, `location/island.ts`, or a pick), read by the shared near
 *    script (`lib/near-script.ts`), which writes nothing; "Ort vergessen" puts the server's block back.
 *  - No exact position: the page's island runs without the one-shot object lookup (`spot: false`), so nothing on
 *    this page asks `/fragment/spot`.
 *
 * Every answer that may carry a visitor-derived list is `private, no-store` with `Vary: X-Forwarded-For`; the key
 * travels in a POST body, never in a URL, so the access log's request line names no place (`/fragment/station-near`).
 * No consent is asked and none is consulted: nothing here is analytics.
 */
import type { ApiCache } from "../api/cache.js";
import { stationNearFromApi, STATION_NEAR_OPEN, type StationNearApi } from "../blocks/station-near.js";
import { logLine } from "./log.js";
import { isLang } from "../i18n/index.js";
import { cellKey } from "../location/ladder.js";
import { motorwayIpCell } from "../location/server.js";
import type { GeoIp } from "../location/geoip.js";
import type { Lang } from "../site/pages.js";
import { bodyOf } from "./fragment-route.js";
import { geoipCreditHtml } from "./geoip-credit.js";
import { nearScript } from "./near-script.js";
import { emptyAnswer } from "../shared/answers.js";

export { STATION_NEAR_OPEN };

/** The public route the script asks. */
export const STATION_NEAR_ROUTE = "/fragment/station-near";
/** The element the block lands in. */
export const STATION_NEAR_SLOT = "station-near-slot";

/** The headers of every answer that may carry a visitor-derived list (ruling point 2, L2). */
export const STATION_NEAR_HEADERS: Readonly<Record<string, string>> = { "cache-control": "private, no-store", vary: "X-Forwarded-For" };

/** The site's API cache and the read's deadline. */
type StationNearOptions = { readonly cache: ApiCache; readonly timeoutMs: number };

/** The key the API is asked about: an `ags:` or a `slug:` as it is, a `pt:` snapped to its ~500 m cell (never finer), else null. */
export function nearKeyOf(at: string): string | null {
  if (/^ags:\d{8}$/.test(at)) return at;
  if (/^slug:[a-z0-9]+(?:-[a-z0-9]+)*$/.test(at) && at.length <= 90) return at;
  const m = /^pt:(-?\d{1,2}(?:\.\d{1,6})?),(-?\d{1,3}(?:\.\d{1,6})?)$/.exec(at);
  return m === null ? null : cellKey(Number(m[1]), Number(m[2]));
}

type StationNearIp = { readonly html: string | null; readonly usedGeoIp: boolean };

/** The block for a key; a read that threw is a failed block, logged by the route's path alone (never the key: the cell travels in it). */
const nearOf = (o: StationNearOptions, lang: Lang, at: string): Promise<StationNearApi> =>
  stationNearFromApi(o.cache, lang, at, o).catch((err: unknown) => {
    logLine(50, { kind: "station_near", key: STATION_NEAR_ROUTE, err }, "the stations near a place could not be read");
    return { kind: "failed" as const };
  });

/** L2: the block for the visitor's approximate place from the IP address, and whether the lookup ran (its credit). */
export async function stationNearIp(
  headers: { get(n: string): string | null },
  lang: Lang,
  o: StationNearOptions & { readonly geoipFile: string | undefined; readonly geo?: GeoIp | null },
): Promise<StationNearIp> {
  const cell = motorwayIpCell(headers, o);
  if (cell.at === null) return { html: null, usedGeoIp: cell.usedGeoIp };
  const f = await nearOf(o, lang, cell.at);
  return { html: f.kind === "ok" ? f.html : null, usedGeoIp: true };
}

/** The slot (the IP rung's block, or empty and hidden) and DB-IP's line whenever the lookup ran — outside the slot, so a remembered place swapped in keeps it. */
export function stationNearSlotHtml(lang: Lang, ip: StationNearIp): string {
  const slot = `<div class="station-near-slot" id="${STATION_NEAR_SLOT}"${ip.html === null ? " hidden" : ""}>${ip.html ?? ""}</div>`;
  return slot + (ip.usedGeoIp ? geoipCreditHtml(lang) : "");
}

/** The catalogue with the near slot right after its search (before the stations most delayed now); unchanged without a search. */
export function withStationNear(indexHtml: string, slotHtml: string): string {
  const at = /<form class="stpage-search"[\s\S]*?<\/form>/u.exec(indexHtml);
  if (at === null) return indexHtml;
  const end = at.index + at[0].length;
  return `${indexHtml.slice(0, end)}${slotHtml}${indexHtml.slice(end)}`;
}

/** The page's call of the shared near script. */
export function stationNearScript(lang: Lang): string {
  return nearScript({ lang, slot: STATION_NEAR_SLOT, route: STATION_NEAR_ROUTE, shape: STATION_NEAR_OPEN });
}


/** POST `/fragment/station-near`: `{ at, lang }` — the stations nearest a remembered place or a device-rounded cell. */
export async function stationNearRoute(req: Request, o: StationNearOptions): Promise<Response> {
  if (req.method !== "POST") return emptyAnswer(405, STATION_NEAR_HEADERS);
  const b = await bodyOf(req);
  if (b === null || typeof b["lang"] !== "string" || !isLang(b["lang"]) || typeof b["at"] !== "string") return emptyAnswer(400, STATION_NEAR_HEADERS);
  const at = nearKeyOf(b["at"]);
  if (at === null) return emptyAnswer(400, STATION_NEAR_HEADERS);
  const f = await nearOf(o, b["lang"], at);
  if (f.kind === "missing") return emptyAnswer(404, STATION_NEAR_HEADERS);
  if (f.kind !== "ok") return emptyAnswer(502, STATION_NEAR_HEADERS);
  return new Response(f.html, { status: 200, headers: { "content-type": "text/html; charset=utf-8", ...STATION_NEAR_HEADERS, "x-robots-tag": "noindex, nofollow" } });
}

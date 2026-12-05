/**
 * viafrei-web#97: the live map's three routes written from viafrei-api (`WEB_API_SOURCES=map`) — the home's figure,
 * the overlay and the two geometry layers — in the same shape, headers and checks as the digest's pass-through
 * (`live-map.ts`), so the one script makes either live. The CC BY-SA delay layer is not in the API: its route stays
 * the digest's (`mapLayerRoute`).
 */
import { createHash } from "node:crypto";
import type { ApiCache } from "../api/cache.js";
import { HOME_LIVE_MAP_ID, kreiseLayerSvg, liveMapHtml, overlayPayload, railLayerSvg, readLiveMap, readOverlay } from "../blocks/live-map.js";
import { readBlock } from "../blocks/common.js";
import { BLOCKS_COPY } from "../blocks/copy.js";
import { isLang } from "../i18n/index.js";
import { homeMapFold, isGeoLayer, isHomeFigure, isOverlay } from "./live-map.js";

export type MapApi = { readonly cache: ApiCache; readonly timeoutMs: number };

const empty = (status: number, extra: Record<string, string> = {}): Response => new Response(null, { status, headers: { "cache-control": "no-store", ...extra } });

/** A strong ETag of a body this site wrote, in the digest's shape (`"mw-<kind>-<16>"`). */
export const siteEtag = (kind: string, body: string): string => `"mw-${kind}-${createHash("sha256").update(body).digest("base64url").slice(0, 16)}"`;

/** 200 with the body and its ETag, or 304 when the browser holds that tag. */
function send(req: Request, body: string, kind: string, headers: Record<string, string>): Response {
  const etag = siteEtag(kind, body);
  if (req.headers.get("if-none-match") === etag) {
    const rest = Object.fromEntries(Object.entries(headers).filter(([k]) => k !== "content-type"));
    return new Response(null, { status: 304, headers: { ...rest, etag } });
  }
  return new Response(body, { status: 200, headers: { ...headers, etag } });
}

/** GET `/fragment/live-map?lang=<l>` from the API: the national figure under the home's id, in its own fold. */
export async function liveMapFigureFromApi(req: Request, api: MapApi): Promise<Response> {
  if (req.method !== "GET") return empty(405, { allow: "GET" });
  const q = new URL(req.url).searchParams;
  const lang = q.get("lang") ?? "";
  if (!isLang(lang) || [...q.keys()].some((k) => k !== "lang")) return empty(400);
  const x = await readLiveMap(api.cache, lang, { timeoutMs: api.timeoutMs });
  if (x === null) return empty(504);
  const fig = liveMapHtml(lang, x, { id: HOME_LIVE_MAP_ID, frame: null, title: BLOCKS_COPY[lang].lmap.mapTitle, heading: false });
  if (!isHomeFigure(fig)) return empty(502);
  return send(req, homeMapFold(lang, fig), "lm", { "content-type": "text/html; charset=utf-8", "x-robots-tag": "noindex", "cache-control": "no-cache" });
}

/**
 * GET `/fragment/motorway-overlay?lang=<l>[&h=<hour>]` from the API: the overlay now (revalidated on every ask) or at
 * a past full hour of today (kept ten minutes); an hour the API does not offer is a 404, a past hour not read in time a
 * 503 the script retries.
 */
export async function motorwayOverlayFromApi(req: Request, api: MapApi): Promise<Response> {
  if (req.method !== "GET") return empty(405, { allow: "GET" });
  const q = new URL(req.url).searchParams;
  const lang = q.get("lang") ?? "";
  const h = q.get("h");
  if (!isLang(lang) || (h !== null && !/^(?:[0-9]|1[0-9]|2[0-3])$/.test(h)) || [...q.keys()].some((k) => k !== "lang" && k !== "h")) return empty(400);
  const x = await readOverlay(api.cache, lang, h === null ? null : Number(h), { timeoutMs: api.timeoutMs });
  if (x === "no-hour") return empty(404);
  // A past hour the script asked for: a late or failed read is retried by it (503 + Retry-After); now stays 504.
  if (x === null) return h === null ? empty(504) : empty(503, { "retry-after": "1" });
  const body = JSON.stringify(overlayPayload(lang, x));
  if (!isOverlay(body)) return empty(502);
  return send(req, body, "ov", { "content-type": "application/json; charset=utf-8", "x-robots-tag": "noindex", "cache-control": h === null ? "no-cache" : "private, max-age=600" });
}

/** GET `/fragment/map-layer?l=rail|kreise&lang=<l>` from the API: the rail lines with the stations read, the Kreise (the site's asset). */
export async function mapLayerFromApi(req: Request, api: MapApi): Promise<Response> {
  if (req.method !== "GET") return empty(405, { allow: "GET" });
  const q = new URL(req.url).searchParams;
  const lang = q.get("lang") ?? "";
  const l = q.get("l") ?? "";
  if (!isLang(lang) || (l !== "rail" && l !== "kreise") || [...q.keys()].some((k) => k !== "lang" && k !== "l")) return empty(400);
  let body: string;
  if (l === "kreise") body = kreiseLayerSvg();
  else {
    const st = await readBlock(api.cache, lang, "/v1/map/layers/rail-stations", undefined, { timeoutMs: api.timeoutMs });
    if (st === null) return empty(504);
    body = railLayerSvg(lang, st.data);
  }
  if (!isGeoLayer(l, body)) return empty(502);
  return send(req, body, l, { "content-type": "image/svg+xml; charset=utf-8", "x-robots-tag": "noindex", "cache-control": "public, max-age=86400" });
}

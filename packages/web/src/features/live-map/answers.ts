/** The live map's routes: the home's figure, the overlay, the geometry layers and the CC BY-SA delay layer. */
import { createHash } from "node:crypto";
import type { ApiCache } from "../../api/cache.js";
import { readBlock } from "../../blocks/common.js";
import { BLOCKS_COPY } from "../../blocks/copy.js";
import { isLang } from "../../i18n/index.js";
import { logLine } from "../../lib/log.js";
import { emptyAnswer } from "../../shared/answers.js";
import type { Lang } from "../../site/pages.js";
import { saLayerOf } from "./delays.js";
import { liveMapHtml } from "./figure.js";
import { kreiseLayerSvg, railLayerSvg } from "./geometry.js";
import { isGeoLayer, isHomeFigure, isOverlay, isSaLayer } from "./guards.js";
import { homeMapFold } from "./home.js";
import { overlayPayload } from "./overlay.js";
import { readLiveMap, readOverlay } from "./read.js";
import { HOME_LIVE_MAP_ID, MAP_LAYER_MAX_AGE_S, OVERLAY_MAX_AGE_S } from "./rules.js";

type MapApi = { readonly cache: ApiCache; readonly timeoutMs: number };

const HTML = "text/html; charset=utf-8";
const JSON_TYPE = "application/json; charset=utf-8";
const SVG = "image/svg+xml; charset=utf-8";
/** Asked again each time, by its tag. */
const REVALIDATE = "no-cache";
/** A read that did not answer in time and that the script asks again. */
const askAgain = (): Response => emptyAnswer(503, { "retry-after": "1" });

/** An answer the site wrote and may not send (`guards.ts`): said in the log by its layer, never its content. */
function refused(layer: "lm" | "ov" | "sa" | "rail" | "kreise"): Response {
  logLine(50, { kind: "live_map_refused", key: layer, status: 502 }, "a live map answer did not pass its check and was not sent");
  return emptyAnswer(502);
}

/** 200 with the body and its tag, or 304 when the browser holds that tag. */
function send(req: Request, body: string, kind: string, type: string, cacheControl: string): Response {
  const etag = `"mw-${kind}-${createHash("sha256").update(body).digest("base64url").slice(0, 16)}"`;
  const headers = { "x-robots-tag": "noindex", "cache-control": cacheControl, etag };
  if (req.headers.get("if-none-match") === etag) return new Response(null, { status: 304, headers });
  return new Response(body, { status: 200, headers: { "content-type": type, ...headers } });
}

/** The language and the other parameters of a GET that asks for nothing but them; else its refusal. */
function askOf(req: Request, allowed: readonly string[]): { readonly lang: Lang; readonly q: URLSearchParams } | Response {
  if (req.method !== "GET") return emptyAnswer(405, { allow: "GET" });
  const q = new URL(req.url).searchParams;
  const lang = q.get("lang") ?? "";
  return isLang(lang) && [...q.keys()].every((k) => k === "lang" || allowed.includes(k)) ? { lang, q } : emptyAnswer(400);
}

/** GET `/fragment/live-map?lang=<l>`: the national figure under the home's id, in its own fold. */
export async function liveMapFigureFromApi(req: Request, api: MapApi): Promise<Response> {
  const ask = askOf(req, []);
  if (ask instanceof Response) return ask;
  const x = await readLiveMap(api.cache, ask.lang, { timeoutMs: api.timeoutMs });
  if (x === null) return emptyAnswer(504);
  const figure = liveMapHtml(ask.lang, x, { id: HOME_LIVE_MAP_ID, frame: null, title: BLOCKS_COPY[ask.lang].lmap.mapTitle, heading: false });
  return isHomeFigure(figure) ? send(req, homeMapFold(ask.lang, figure), "lm", HTML, REVALIDATE) : refused("lm");
}

/**
 * GET `/fragment/motorway-overlay?lang=<l>[&h=<hour>]`: the overlay now or at a past full hour of today; an hour the API
 * does not offer is a 404. A past hour not read in time is asked again by the script; now is not (504).
 */
export async function motorwayOverlayFromApi(req: Request, api: MapApi): Promise<Response> {
  const ask = askOf(req, ["h"]);
  if (ask instanceof Response) return ask;
  const h = ask.q.get("h");
  if (h !== null && !/^(?:[0-9]|1[0-9]|2[0-3])$/.test(h)) return emptyAnswer(400);
  const x = await readOverlay(api.cache, ask.lang, h === null ? null : Number(h), { timeoutMs: api.timeoutMs });
  if (x === "no-hour") return emptyAnswer(404);
  if (x === null) return h === null ? emptyAnswer(504) : askAgain();
  const body = JSON.stringify(overlayPayload(ask.lang, x));
  return isOverlay(body) ? send(req, body, "ov", JSON_TYPE, h === null ? REVALIDATE : `private, max-age=${String(OVERLAY_MAX_AGE_S)}`) : refused("ov");
}

/** The CC BY-SA delay layer. */
async function delayLayer(req: Request, lang: Lang, api: MapApi): Promise<Response> {
  const r = await readBlock(api.cache, lang, "/v1/map/layers/rail-delays", undefined, { timeoutMs: api.timeoutMs });
  if (r === null) return askAgain();
  const body = saLayerOf(lang, r);
  return body !== null && isSaLayer(body) ? send(req, body, "sa", JSON_TYPE, REVALIDATE) : refused("sa");
}

/** The rail lines with the stations read, or the Kreise (the site's own drawing). */
async function geoLayer(req: Request, lang: Lang, l: "rail" | "kreise", api: MapApi): Promise<Response> {
  const stations = l === "rail" ? await readBlock(api.cache, lang, "/v1/map/layers/rail-stations", undefined, { timeoutMs: api.timeoutMs }) : null;
  if (l === "rail" && stations === null) return emptyAnswer(504);
  const body = l === "rail" ? railLayerSvg(lang, stations?.data) : kreiseLayerSvg();
  return isGeoLayer(l, body) ? send(req, body, l, SVG, `public, max-age=${String(MAP_LAYER_MAX_AGE_S)}`) : refused(l);
}

/** GET `/fragment/map-layer?l=rail|kreise|sa&lang=<l>`. */
export async function mapLayerFromApi(req: Request, api: MapApi): Promise<Response> {
  const ask = askOf(req, ["l"]);
  if (ask instanceof Response) return ask;
  const l = ask.q.get("l");
  if (l === "sa") return delayLayer(req, ask.lang, api);
  return l === "rail" || l === "kreise" ? geoLayer(req, ask.lang, l, api) : emptyAnswer(400);
}

/**
 * viafrei-web#97: the live map's three routes written from viafrei-api — the home's figure,
 * the overlay and the two geometry layers — in the same shape, headers and checks as the digest's pass-through
 * (`live-map.ts`), so the one script makes either live. The CC BY-SA delay layer (`l=sa`) is the API's
 * `getMapRailDelays`, kept apart from every other layer and credited by its own lines (`saLayerOf`).
 */
import { createHash } from "node:crypto";
import type { ApiCache } from "../api/cache.js";
import { HOME_LIVE_MAP_ID, kreiseLayerSvg, liveMapHtml, overlayPayload, railLayerSvg, readLiveMap, readOverlay } from "../blocks/live-map.js";
import { contextOf, readBlock, type BlockRead } from "../blocks/common.js";
import { creditsOf } from "../shared/credit-lines.js";
import { BLOCKS_COPY } from "../blocks/copy.js";
import { escQuoted } from "../shared/html.js";
import { isLang } from "../i18n/index.js";
import type { Lang } from "../site/pages.js";
import { homeMapFold, isGeoLayer, isHomeFigure, isOverlay, isSaLayer } from "./live-map.js";
import { SETTINGS } from "./settings.js";
import { emptyAnswer } from "../shared/answers.js";

/** A picked area's overlay max-age (`WEB_LIVE_MAP_OVERLAY_MAX_AGE_S`), and a base layer's (`WEB_MAP_LAYER_MAX_AGE_S`). */
const OVERLAY_MAX_AGE_S = SETTINGS.liveMapOverlayMaxAgeS;
const MAP_LAYER_MAX_AGE_S = SETTINGS.mapLayerMaxAgeS;

type MapApi = { readonly cache: ApiCache; readonly timeoutMs: number };


/** A strong ETag of a body this site wrote, in the digest's shape (`"mw-<kind>-<16>"`). */
const siteEtag = (kind: string, body: string): string => `"mw-${kind}-${createHash("sha256").update(body).digest("base64url").slice(0, 16)}"`;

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
  if (req.method !== "GET") return emptyAnswer(405, { allow: "GET" });
  const q = new URL(req.url).searchParams;
  const lang = q.get("lang") ?? "";
  if (!isLang(lang) || [...q.keys()].some((k) => k !== "lang")) return emptyAnswer(400);
  const x = await readLiveMap(api.cache, lang, { timeoutMs: api.timeoutMs });
  if (x === null) return emptyAnswer(504);
  const fig = liveMapHtml(lang, x, { id: HOME_LIVE_MAP_ID, frame: null, title: BLOCKS_COPY[lang].lmap.mapTitle, heading: false });
  if (!isHomeFigure(fig)) return emptyAnswer(502);
  return send(req, homeMapFold(lang, fig), "lm", { "content-type": "text/html; charset=utf-8", "x-robots-tag": "noindex", "cache-control": "no-cache" });
}

/**
 * GET `/fragment/motorway-overlay?lang=<l>[&h=<hour>]` from the API: the overlay now (revalidated on every ask) or at
 * a past full hour of today (kept ten minutes); an hour the API does not offer is a 404, a past hour not read in time a
 * 503 the script retries.
 */
export async function motorwayOverlayFromApi(req: Request, api: MapApi): Promise<Response> {
  if (req.method !== "GET") return emptyAnswer(405, { allow: "GET" });
  const q = new URL(req.url).searchParams;
  const lang = q.get("lang") ?? "";
  const h = q.get("h");
  if (!isLang(lang) || (h !== null && !/^(?:[0-9]|1[0-9]|2[0-3])$/.test(h)) || [...q.keys()].some((k) => k !== "lang" && k !== "h")) return emptyAnswer(400);
  const x = await readOverlay(api.cache, lang, h === null ? null : Number(h), { timeoutMs: api.timeoutMs });
  if (x === "no-hour") return emptyAnswer(404);
  // A past hour the script asked for: a late or failed read is retried by it (503 + Retry-After); now stays 504.
  if (x === null) return h === null ? emptyAnswer(504) : emptyAnswer(503, { "retry-after": "1" });
  const body = JSON.stringify(overlayPayload(lang, x));
  if (!isOverlay(body)) return emptyAnswer(502);
  return send(req, body, "ov", { "content-type": "application/json; charset=utf-8", "x-robots-tag": "noindex", "cache-control": h === null ? "no-cache" : `private, max-age=${String(OVERLAY_MAX_AGE_S)}` });
}

/** GET `/fragment/map-layer?l=rail|kreise&lang=<l>` from the API: the rail lines with the stations read, the Kreise (the site's asset). */
export async function mapLayerFromApi(req: Request, api: MapApi): Promise<Response> {
  if (req.method !== "GET") return emptyAnswer(405, { allow: "GET" });
  const q = new URL(req.url).searchParams;
  const lang = q.get("lang") ?? "";
  const l = q.get("l") ?? "";
  if (!isLang(lang) || (l !== "rail" && l !== "kreise" && l !== "sa") || [...q.keys()].some((k) => k !== "lang" && k !== "l")) return emptyAnswer(400);
  if (l === "sa") {
    // the share-alike layer: revalidated on every ask, as before; a read that did not answer is a 503 the script asks again
    const r = await readBlock(api.cache, lang, "/v1/map/layers/rail-delays", undefined, { timeoutMs: api.timeoutMs });
    if (r === null) return emptyAnswer(503, { "retry-after": "1" });
    const sa = saLayerOf(lang, r);
    if (sa === null || !isSaLayer(sa)) return emptyAnswer(502);
    return send(req, sa, "sa", { "content-type": "application/json; charset=utf-8", "x-robots-tag": "noindex", "cache-control": "no-cache" });
  }
  let body: string;
  if (l === "kreise") body = kreiseLayerSvg();
  else {
    const st = await readBlock(api.cache, lang, "/v1/map/layers/rail-stations", undefined, { timeoutMs: api.timeoutMs });
    if (st === null) return emptyAnswer(504);
    body = railLayerSvg(lang, st.data);
  }
  if (!isGeoLayer(l, body)) return emptyAnswer(502);
  return send(req, body, l, { "content-type": "image/svg+xml; charset=utf-8", "x-robots-tag": "noindex", "cache-control": `public, max-age=${String(MAP_LAYER_MAX_AGE_S)}` });
}

const SA_LICENCE = "CC BY-SA 4.0";

/** The dataset the share-alike notice names when no credited text quotes one (the platform's and the API's fallback). */
const SA_DATASET = "DELFI-Realtime SIRI ET";

/**
 * The layer's share-alike notice in the page's language (`lmap.saLicence`): the dataset is the first one a credited
 * attribution text quotes („…“), as the platform and viafrei-api name it. The API's own `data.lines` carries the same
 * notice as plain text in German or English only, so the site writes it from its own copy and the structured credits.
 */
function saNoticeHtml(lang: Lang, texts: readonly string[]): string {
  const db = texts.map((x) => /„([^“]+)“/u.exec(x)?.[1]).find((x) => x !== undefined) ?? SA_DATASET;
  const licence = `<a href="https://creativecommons.org/licenses/by-sa/4.0/" rel="license">${SA_LICENCE}</a>`;
  return `<p class="lmap__sa-licence">${escQuoted(BLOCKS_COPY[lang].lmap.saLicence).replace("{db}", () => `<span lang="de">${escQuoted(db)}</span>`).replace("{licence}", () => licence)}</p>`;
}

/**
 * The CC BY-SA delay layer's payload (LM12) from `getMapRailDelays`: its licence, `[slug, state, label]` per station and
 * its credit block — the share-alike notice, then a line per family the answer credits (`meta.attribution`: the
 * realtime timetables' families and DB's station register), as the platform's layer. A layer drawing no station
 * credits nothing (the API's `lines` is then empty). Null when the answer does not hold: another licence, `lines` no
 * text, stations without a share-alike family to credit them by, or a row that is not a station's page and state.
 */
export function saLayerOf(lang: Lang, r: BlockRead): string | null {
  const d = r.data as { licence?: unknown; lines?: unknown; items?: unknown } | null;
  if (d === null || typeof d !== "object" || d.licence !== SA_LICENCE || typeof d.lines !== "string" || !Array.isArray(d.items)) return null;
  const stations: [string, string, string][] = [];
  for (const it of d.items as unknown[]) {
    const o = (typeof it === "object" && it !== null ? it : {}) as { slug?: unknown; state?: unknown; label?: unknown };
    if (typeof o.slug !== "string" || !/^[a-z0-9-]+$/u.test(o.slug) || (o.state !== "late" && o.state !== "bad") || typeof o.label !== "string") return null;
    stations.push([o.slug, o.state, o.label]);
  }
  if (stations.length === 0) return JSON.stringify({ license: SA_LICENCE, stations, credits: "" });
  const lines = r.meta.attribution;
  if (!lines.some((a) => a.shareAlike)) return null;
  return JSON.stringify({ license: SA_LICENCE, stations, credits: saNoticeHtml(lang, lines.map((a) => a.text)) + creditsOf(contextOf(lang, r), lines) });
}

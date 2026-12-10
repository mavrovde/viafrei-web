/**
 * The motorway index's "near your place" block from viafrei-api (`WEB_API_SOURCES=motorway`): `listMotorways` with
 * `at` (a position on the API's rounded cell grid, or a Gemeinde's `ags:` key) and `radius_m`, the place named by
 * `getLocation` (a position) or `getPlaceOverview` (a place page's slug). Every read is the visitor's own: never stored,
 * never served from the heap (`visitor`), never logged. The block is the one the main app's digest wrote
 * (`renderMotorwayNear`): the heading naming the radius and the place, one row per motorway (its shield, its lamp, its
 * distance), or the line that there is none.
 */
import { esc, motorwayBadge } from "@viafrei/design";
import type { ApiCache } from "../api/cache.js";
import { apiLangOf } from "../api/client.js";
import { PENDING_GET_OPERATIONS } from "../api/pending-operations.js";
import { HOME_COPY } from "../home/copy.js";
import { cellKey } from "../location/ladder.js";
import { isPlaceSlug } from "../site/places.js";
import { MOTORWAY_REGISTER, motorwayPath } from "../site/motorways.js";
import type { Lang } from "../site/pages.js";
import { BLOCKS_COPY, fill } from "./copy.js";
import { lampHtml, type Lamp } from "./motorway-page.js";
import { distanceText } from "./place-fuel.js";

/** One motorway around the place: its road, its distance in metres, its lamp when the API gives one. */
export type NearRow = { readonly road: string; readonly metres: number; readonly lamp: Lamp | null };

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const isLamp = (v: unknown): v is Lamp => v === "red" || v === "amber" || v === "green";

/** The rows of a `listMotorways` answer asked with `at`, in the API's order (nearest first); null for another shape. */
export function nearRowsOf(data: unknown): readonly NearRow[] | null {
  if (!Array.isArray(data)) return null;
  const out: NearRow[] = [];
  for (const x of data as readonly unknown[]) {
    if (!isObj(x) || typeof x["road"] !== "string" || typeof x["distanceM"] !== "number" || !Number.isFinite(x["distanceM"])) return null;
    out.push({ road: x["road"], metres: x["distanceM"], lamp: isLamp(x["lamp"]) ? x["lamp"] : null });
  }
  return out;
}

const shield = (lang: Lang, road: string): string => motorwayBadge(esc(road), { href: MOTORWAY_REGISTER.includes(road) ? motorwayPath(lang, road) : null, label: HOME_COPY[lang].motorwayBadge.replace("{road}", road) });

/** The block: the digest's `renderMotorwayNear`, word for word. */
export function renderMotorwayNearFromApi(lang: Lang, a: { readonly place: string; readonly radiusKm: number; readonly rows: readonly NearRow[] }): string {
  const c = BLOCKS_COPY[lang].mwIndex;
  const d = distanceText(lang, a.radiusKm * 1000);
  const mark = "\u0000";
  const head = (t: string): string => esc(fill(t, { d, place: mark })).replace(mark, `<span translate="no">${esc(a.place)}</span>`);
  const open = `<section class="motorway-near" id="motorway-near" aria-label="${esc(fill(c.near, { d, place: a.place }).replace(/:\s*$/u, ""))}">`;
  if (a.rows.length === 0) return `${open}<p class="motorway__note">${head(c.nearNone)}</p></section>`;
  const lis = a.rows.map((r) => `<li>${shield(lang, r.road)}${r.lamp === null ? "" : ` ${lampHtml(lang, r.lamp)}`} <span class="motorway-index__n">${esc(distanceText(lang, r.metres))}</span></li>`);
  return `${open}<h2 class="motorway__h2">${head(c.near)}</h2><ul class="motorway-index">${lis.join("")}</ul></section>`;
}

/** Where the block is around: the API's `at` and the place's name. */
type Where = { readonly at: string; readonly name: string };
/** What a read gave: the place, "no German place" (404), or no answer in time. */
type WhereAnswer = { readonly kind: "ok"; readonly where: Where } | { readonly kind: "none" } | { readonly kind: "failed" };

const str = (v: unknown): string | null => (typeof v === "string" && v !== "" ? v : null);

/**
 * The place a key names, read from the API: a `pt:` key snapped to its cell and named by the Gemeinde it lies in
 * (`getLocation`; none, or a position that may lie outside Germany, is no German place), a `slug:` by its place page
 * (`getPlaceOverview`, around its Gemeinde's key), an `ags:` key by its Gemeinde (`getPlaceByAgs`, proposed: while the
 * API does not offer it, its 404 is no answer, never "no such place"). Any other key: undefined.
 */
export async function nearWhereOf(cache: ApiCache, lang: Lang, key: string, o: { readonly timeoutMs?: number } = {}): Promise<WhereAnswer | undefined> {
  const opts = { apiLang: apiLangOf(lang), visitor: true, ...o };
  const pt = /^pt:(-?\d{1,2}(?:\.\d{1,6})?),(-?\d{1,3}(?:\.\d{1,6})?)$/u.exec(key);
  if (pt !== null) {
    const at = cellKey(Number(pt[1]), Number(pt[2])).slice("pt:".length);
    const r = await cache.get<unknown>("/v1/location", { at }, opts);
    if (r.state !== "fresh" && r.state !== "stale") return { kind: "failed" };
    const d = r.envelope.data;
    const g = isObj(d) && d["mayLieOutsideGermany"] !== true ? d["gemeinde"] : null;
    const name = isObj(g) ? str(g["name"]) : null;
    return name === null ? { kind: "none" } : { kind: "ok", where: { at, name } };
  }
  if (key.startsWith("slug:")) {
    const slug = key.slice("slug:".length);
    if (!isPlaceSlug(slug)) return { kind: "none" };
    const r = await cache.get<unknown>("/v1/places/{placeId}/overview", { placeId: slug }, opts);
    if (r.state === "not-found") return { kind: "none" };
    if (r.state !== "fresh" && r.state !== "stale") return { kind: "failed" };
    const d = r.envelope.data;
    const place = isObj(d) ? d["place"] : null;
    const g = isObj(d) ? d["gemeinde"] : null;
    const name = isObj(place) ? str(place["name"]) : null;
    const ags = isObj(g) && typeof g["code"] === "string" && /^\d{8}$/u.test(g["code"]) ? g["code"] : null;
    return name === null || ags === null ? { kind: "none" } : { kind: "ok", where: { at: `ags:${ags}`, name } };
  }
  const ags = /^ags:(\d{8})$/u.exec(key)?.[1];
  if (ags !== undefined) {
    const r = await cache.get<unknown>("/v1/places/by-ags/{ags}", { ags }, opts);
    if (r.state === "not-found") return Object.hasOwn(PENDING_GET_OPERATIONS, "/v1/places/by-ags/{ags}") ? { kind: "failed" } : { kind: "none" };
    if (r.state !== "fresh" && r.state !== "stale") return { kind: "failed" };
    const d = r.envelope.data;
    const name = isObj(d) ? str(d["name"]) : null;
    return name === null ? { kind: "none" } : { kind: "ok", where: { at: `ags:${ags}`, name } };
  }
  return undefined;
}

/** The block around a place: 200 with the block, 404 for no German place, 502 for no answer in time; undefined: a key of no known kind. */
export async function motorwayNearFromApi(cache: ApiCache, lang: Lang, key: string, radiusKm: number, o: { readonly timeoutMs?: number } = {}): Promise<{ readonly status: 200; readonly html: string } | { readonly status: 404 | 502 } | undefined> {
  const w = await nearWhereOf(cache, lang, key, o);
  if (w === undefined) return undefined;
  if (w.kind === "none") return { status: 404 };
  if (w.kind === "failed") return { status: 502 };
  const r = await cache.get<unknown>("/v1/motorways", { at: w.where.at, radius_m: radiusKm * 1000 }, { apiLang: apiLangOf(lang), visitor: true, ...o });
  if (r.state !== "fresh" && r.state !== "stale") return { status: 502 };
  const rows = nearRowsOf(r.envelope.data);
  if (rows === null) return { status: 502 };
  return { status: 200, html: renderMotorwayNearFromApi(lang, { place: w.where.name, radiusKm, rows }) };
}

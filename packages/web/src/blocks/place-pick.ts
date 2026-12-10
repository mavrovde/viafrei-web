/**
 * A picked place key from viafrei-api (viafrei-web#103, `WEB_API_SOURCES` `place`): the point a postcode picked in the
 * site search or the sheet (`plz:<five digits>`) stands for, read from the API's postcode read (`listPlaces` kind
 * postcode, at most one row, `PlaceItem.postcode`), its town as the label ("code town", the code alone when no town
 * names it). The digest resolved it at `/internal/place/key?pick=` (`lib/place.ts` `placePointOfPick`), which stays the
 * old source's path.
 *
 * A district (`dst:<geonameid>`, picked in the site search by `PlaceItem.geonameId`) resolves through the district
 * read by GeoNames id (`listPlaces` `geoname_id`, at most one row), its municipality beside its name as the label
 * ("district, municipality"); the contract serves the parameter (viafrei-api #386).
 *
 * A point of interest (`poi:<id>`) has no API read by its key at the contract this site reads (`getPlaceOverview`
 * takes the API's own place id), so it stays the digest's (`digest`) until one is served.
 */
import type { ApiCache } from "../api/cache.js";
import { offerOsmHtml } from "../lib/answer-html.js";
import { placeCardsArea } from "./place-cards.js";
import { FUEL_NONE, placeFuelError, placeFuelRefused, readPlaceFuel, renderPlaceFuel } from "./place-fuel.js";
import { contextOf, creditsOf, readBlock, type BlockRead } from "./common.js";
import type { Lang } from "../site/pages.js";
import { apiLangOf } from "../api/client.js";
import { metaOf } from "../home/germany-now.js";

export type PickApiOptions = { readonly cache: ApiCache; readonly timeoutMs?: number; readonly now?: () => Date };

/**
 * What the API says a picked key stands for: its point ("lat,lon", as the cards read it) and label with the read it
 * came from; `missing` when the API knows no such key (the 404); `failed` when the read did not answer (the 503);
 * `digest` for a key the API has no read for.
 */
export type PickFromApi =
  | { readonly kind: "point"; readonly at: string; readonly label: string; readonly read: BlockRead }
  | { readonly kind: "missing" }
  | { readonly kind: "failed" };

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const finite = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);

const pointOf = (p: Record<string, unknown>): string | null => {
  const loc = p["location"];
  return isObj(loc) && finite(loc["lat"]) && finite(loc["lon"]) ? `${loc["lat"].toFixed(5)},${loc["lon"].toFixed(5)}` : null;
};
const nameOf = (v: unknown): string | null => (typeof v === "string" && v.trim() !== "" ? v.trim() : null);

/** The district a GeoNames id names: the read's row of kind locality that carries that id, else `missing`. */
async function districtFromApi(id: string, lang: Lang, o: PickApiOptions): Promise<PickFromApi> {
  // the read's own bounds (1 to 999999999): a longer key names no district it can answer
  if (id.length > 9) return { kind: "missing" };
  const read = await readBlock(o.cache, lang, "/v1/places", { geoname_id: id, limit: 1 }, o.timeoutMs === undefined ? {} : { timeoutMs: o.timeoutMs });
  if (read === null || !Array.isArray(read.data)) return { kind: "failed" };
  for (const p of read.data) {
    if (!isObj(p) || p["kind"] !== "locality" || p["geonameId"] !== Number(id)) continue;
    const at = pointOf(p);
    const name = nameOf(p["name"]);
    if (at === null || name === null) continue;
    const of = nameOf(p["partOf"]);
    return { kind: "point", at, label: of === null || of === name ? name : `${name}, ${of}`, read };
  }
  return { kind: "missing" };
}

/**
 * A point of interest by its id (Release A, GET /v1/pois/{poiId}): its point, and its name with the place it lies in
 * as the label; `missing` for the API's 404.
 */
async function poiFromApi(id: string, lang: Lang, o: PickApiOptions): Promise<PickFromApi> {
  const a = await o.cache.get<unknown>("/v1/pois/{poiId}", { poiId: id }, { apiLang: apiLangOf(lang), ...(o.timeoutMs === undefined ? {} : { timeoutMs: o.timeoutMs }) });
  if (a.state === "not-found") return { kind: "missing" };
  if (a.state !== "fresh" && a.state !== "stale") return { kind: "failed" };
  const meta = isObj(a.envelope.meta) ? metaOf(a.envelope.meta) : null;
  const p = a.envelope.data;
  if (meta === null || !isObj(p)) return { kind: "failed" };
  const read: BlockRead = { data: p, meta, heldMs: a.state === "stale" ? a.ageMs : 0, stale: a.state === "stale" };
  const at = pointOf(p);
  const name = nameOf(p["name"]);
  if (at === null || name === null) return { kind: "failed" };
  const part = isObj(p["partOf"]) ? nameOf(p["partOf"]["name"]) : null;
  return { kind: "point", at, label: part === null || part === name ? name : `${name}, ${part}`, read };
}

export async function placePointOfPickFromApi(pick: string, lang: Lang, o: PickApiOptions): Promise<PickFromApi> {
  const d = /^dst:([1-9]\d{0,9})$/u.exec(pick);
  if (d !== null) return districtFromApi(d[1]!, lang, o);
  const poi = /^poi:([1-9]\d{0,12})$/u.exec(pick);
  if (poi !== null) return poiFromApi(poi[1]!, lang, o);
  const m = /^plz:(\d{5})$/u.exec(pick);
  if (m === null) return { kind: "missing" };
  const code = m[1]!;
  if (code === "00000") return { kind: "missing" };
  const read = await readBlock(o.cache, lang, "/v1/places", { q: code, kind: "postcode", limit: 1 }, o.timeoutMs === undefined ? {} : { timeoutMs: o.timeoutMs });
  if (read === null || !Array.isArray(read.data)) return { kind: "failed" };
  for (const p of read.data) {
    if (!isObj(p) || p["kind"] !== "postcode" || p["postcode"] !== code) continue;
    const at = pointOf(p);
    if (at === null) continue;
    const town = nameOf(p["name"]);
    return { kind: "point", at, label: town === null || town === code ? code : `${code} ${town}`, read };
  }
  return { kind: "missing" };
}

/**
 * The cards of a picked postcode or district: every card read at its point under its label (`placeCardsArea`), and the
 * pick read's own credit lines inside the cards' frame — its OpenStreetMap line, the licence our adapted figures stand
 * under and the ODbL § 4.6 offer the attribution names (`shareAlikeOffer`). Null when no card read answered.
 * `shows`: a person's request, whose fuel card carries the prices around the point (`pickFuelHtml`).
 */
export async function pickCardsHtml(lang: Lang, p: Extract<PickFromApi, { kind: "point" }>, o: PickApiOptions, shows = false): Promise<string | null> {
  const t = o.timeoutMs === undefined ? {} : { timeoutMs: o.timeoutMs };
  // the fuel card's prices are read beside the cards' reads (`placeCardsArea` awaits both), and the page link of the
  // point's Gemeinde as the digest's pick cards carry it: the pick's own read (a postcode or a district row) names no
  // Gemeinde page, so the point is described once (`/v1/location`, kept like any page's own point)
  const area = await placeCardsArea(o.cache, lang, p.at, p.label, { ...t, ...(o.now === undefined ? {} : { now: o.now() }), fuel: pickFuelHtml(lang, p.at, o, shows) });
  if (area.kind !== "ok") return null;
  const offers = p.read.meta.attribution.filter((a) => a.family === "osm" && a.shareAlike && a.shareAlikeOffer !== null && /^https:\/\//u.test(a.shareAlikeOffer)).map((a) => offerOsmHtml(lang, a.shareAlikeOffer!));
  const credits = `<div class="place__pick-credits">${creditsOf(contextOf(lang, p.read))}${[...new Set(offers)].join("")}</div>`;
  const end = area.html.lastIndexOf("</section>");
  return end < 0 ? area.html + credits : area.html.slice(0, end) + credits + area.html.slice(end);
}

/**
 * The pick's fuel card body (viafrei-web#103): a picked key has no place page, so no slot the page's script could fill
 * by its slug; the island's cards carry the prices instead, as the digest's do. For a person's request (`shows`) the
 * prices around the pick's point (`readPlaceFuel`, the place card's rings and bounds, `listFuelOptions`), the error
 * sentence when they could not be read, `""` (no card) when no station stands around the point; for anyone else the
 * sentence alone, nothing read (data-steward's ruling, as `/fragment/place-fuel`).
 */
export async function pickFuelHtml(lang: Lang, at: string, o: PickApiOptions, shows: boolean): Promise<string> {
  if (!shows) return placeFuelRefused(lang);
  const f = await readPlaceFuel(o.cache, lang, at, o.timeoutMs === undefined ? {} : { timeoutMs: o.timeoutMs });
  if (f === null) return placeFuelError(lang);
  const card = renderPlaceFuel(lang, f, null, o.now?.(), { gradeSwitch: false });
  return card === FUEL_NONE ? "" : card;
}

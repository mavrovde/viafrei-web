/**
 * A picked place key from viafrei-api (viafrei-web#103): the point a postcode picked in the
 * site search or the sheet (`plz:<five digits>`) stands for, read from the API's postcode read (`listPlaces` kind
 * postcode, at most one row, `PlaceItem.postcode`), its town as the label ("code town", the code alone when no town
 * names it).
 *
 * A district (`dst:<geonameid>`, picked in the site search by `PlaceItem.geonameId`) resolves through the district
 * read by GeoNames id (`listPlaces` `geoname_id`, at most one row), its municipality beside its name as the label
 * ("district, municipality"); the contract serves the parameter (viafrei-api #386).
 *
 * A point of interest (`poi:<id>`) has no API read by its key at the contract this site reads (`getPlaceOverview`
 * takes the API's own place id), so it stays the digest's (`digest`) until one is served.
 */
import { unsaidOf } from "../lib/sources-line.js";
import type { ApiCache } from "../api/cache.js";
import { offerOsmHtml } from "../lib/answer-html.js";
import { factsOf } from "../features/facts/facts.js";
import { factsHtml, nowHtml } from "../features/facts/html.js";
import { placeName } from "../features/facts/name.js";
import { groupOf } from "../features/facts/table.js";
import { ruleOf, ruleText } from "../features/facts/rule.js";
import { placeCardsArea } from "../features/place/set.js";
import { FUEL_NONE, placeFuelError, placeFuelRefused, readPlaceFuel, renderPlaceFuel } from "./place-fuel.js";
import { contextOf, readBlock, type BlockRead } from "./common.js";
import { creditsOf } from "../shared/credit-lines.js";
import type { Lang } from "../site/pages.js";
import { apiLangOf } from "../api/client.js";
import { metaOf } from "../shared/answer-meta.js";
import { isNum, isObj, str } from "../shared/json.js";

export type PickApiOptions = { readonly cache: ApiCache; readonly timeoutMs?: number; readonly now?: () => Date };

/**
 * What the API says a picked key stands for: its point ("lat,lon", as the cards read it) and label with the read it
 * came from; `missing` when the API knows no such key (the 404); `failed` when the read did not answer (the 503);
 * `digest` for a key the API has no read for.
 */
type PickFromApi =
  | { readonly kind: "point"; readonly at: string; readonly label: string; readonly read: BlockRead; /** What a point of interest states of itself, as markup. */ readonly facts?: string }
  | { readonly kind: "missing" }
  | { readonly kind: "failed" };

/** The caller's deadline as a read takes it. */
const waitOf = (o: PickApiOptions): { readonly timeoutMs?: number } => (o.timeoutMs === undefined ? {} : { timeoutMs: o.timeoutMs });

const pointOf = (p: Record<string, unknown>): string | null => {
  const loc = p["location"];
  return isObj(loc) && isNum(loc["lat"]) && isNum(loc["lon"]) ? `${loc["lat"].toFixed(5)},${loc["lon"].toFixed(5)}` : null;
};

/** The district a GeoNames id names: the read's row of kind locality that carries that id, else `missing`. */
async function districtFromApi(id: string, lang: Lang, o: PickApiOptions): Promise<PickFromApi> {
  // the read's own bounds (1 to 999999999): a longer key names no district it can answer
  if (id.length > 9) return { kind: "missing" };
  const read = await readBlock(o.cache, lang, "/v1/places", { geoname_id: id, limit: 1 }, waitOf(o));
  if (read === null || !Array.isArray(read.data)) return { kind: "failed" };
  for (const p of read.data) {
    if (!isObj(p) || p["kind"] !== "locality" || p["geonameId"] !== Number(id)) continue;
    const at = pointOf(p);
    const name = str(p["name"]);
    if (at === null || name === null) continue;
    const of = str(p["partOf"]);
    return { kind: "point", at, label: of === null || of === name ? name : `${name}, ${of}`, read };
  }
  return { kind: "missing" };
}

/**
 * A point of interest by its id (Release A, GET /v1/pois/{poiId}): its point, its name with the place it lies in
 * as the label, and its facts; `missing` for the API's 404.
 */
async function poiFromApi(id: string, lang: Lang, o: PickApiOptions): Promise<PickFromApi> {
  const a = await o.cache.get<unknown>("/v1/pois/{poiId}", { poiId: id }, { apiLang: apiLangOf(lang), ...waitOf(o) });
  if (a.state === "not-found") return { kind: "missing" };
  if (a.state !== "fresh" && a.state !== "stale") return { kind: "failed" };
  const meta = metaOf(a.envelope.meta);
  const p = a.envelope.data;
  if (meta === null || !isObj(p)) return { kind: "failed" };
  const read: BlockRead = { data: p, meta, heldMs: a.state === "stale" ? a.ageMs : 0, stale: a.state === "stale" };
  const at = pointOf(p);
  const name = placeName(lang, p);
  if (at === null || name === null) return { kind: "failed" };
  // the town it lies in (`PoiPicked.town`, the Gemeinde its point is inside)
  const part = str(p["town"]);
  // a car park is never named without its rule
  const label = [name, ruleText(lang, ruleOf(p)), part === name ? null : part].filter((t) => t !== null).join(", ");
  const now = o.now?.() ?? new Date();
  const stated = factsOf(p, now, groupOf(p["kind"], p["category"]));
  return { kind: "point", at, label, read, facts: nowHtml(lang, stated, now) + factsHtml(lang, stated, now) };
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
  const read = await readBlock(o.cache, lang, "/v1/places", { q: code, kind: "postcode", limit: 1 }, waitOf(o));
  if (read === null || !Array.isArray(read.data)) return { kind: "failed" };
  for (const p of read.data) {
    if (!isObj(p) || p["kind"] !== "postcode" || p["postcode"] !== code) continue;
    const at = pointOf(p);
    if (at === null) continue;
    const town = str(p["name"]);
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
export async function pickCardsHtml(lang: Lang, p: Extract<PickFromApi, { kind: "point" }>, o: PickApiOptions, shows: boolean): Promise<string | null> {
  // the fuel card's prices are read beside the cards' reads (`placeCardsArea` awaits both), and the page link of the
  // point's Gemeinde as the digest's pick cards carry it: the pick's own read (a postcode or a district row) names no
  // Gemeinde page, so the point is described once (`/v1/location`, kept like any page's own point)
  const area = await placeCardsArea(o.cache, lang, p.at, p.label, { ...waitOf(o), fuel: pickFuelHtml(lang, p.at, o, shows) });
  if (area.kind !== "ok") return null;
  const offers = p.read.meta.attribution.filter((a) => a.family === "osm" && a.shareAlike && a.shareAlikeOffer !== null && /^https:\/\//u.test(a.shareAlikeOffer)).map((a) => offerOsmHtml(lang, a.shareAlikeOffer!));
  const credits = `<div class="place__pick-credits">${unsaidOf(p.read.meta.attribution.length, creditsOf(contextOf(lang, p.read)))}${[...new Set(offers)].join("")}</div>`;
  // the cards always stand in their frame, a section; what the picked place states of itself comes first, right under its name
  const [head, end] = [area.html.indexOf("</h2>") + "</h2>".length, area.html.lastIndexOf("</section>")];
  return area.html.slice(0, head) + ((p.facts ?? "") === "" ? "" : `<div class="pcard__osm">${p.facts ?? ""}</div>`) + area.html.slice(head, end) + credits + area.html.slice(end);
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
  const f = await readPlaceFuel(o.cache, lang, at, waitOf(o));
  if (f === null) return placeFuelError(lang);
  const card = renderPlaceFuel(lang, f, null, o.now?.(), { gradeSwitch: false });
  return card === FUEL_NONE ? "" : card;
}

/**
 * A picked place key from viafrei-api (viafrei-web#103, `WEB_API_SOURCES` `place`): the point a postcode picked in the
 * site search or the sheet (`plz:<five digits>`) stands for, read from the API's postcode read (`listPlaces` kind
 * postcode, at most one row, `PlaceItem.postcode`), its town as the label ("code town", the code alone when no town
 * names it). The digest resolved it at `/internal/place/key?pick=` (`lib/place.ts` `placePointOfPick`), which stays the
 * old source's path.
 *
 * A district (`dst:<geonameid>`) and a point of interest (`poi:<id>`) have no API read by their key at the contract
 * this site reads (`listPlaces` takes a name, `getPlaceOverview` the API's own place id), so they stay the digest's
 * (`digest`) until one is served.
 */
import type { ApiCache } from "../api/cache.js";
import { offerOsmHtml } from "../lib/answer-html.js";
import { placeCardsArea } from "./place-cards.js";
import { contextOf, creditsOf, readBlock, type BlockRead } from "./common.js";
import type { Lang } from "../site/pages.js";

export type PickApiOptions = { readonly cache: ApiCache; readonly timeoutMs?: number; readonly now?: () => Date };

/**
 * What the API says a picked key stands for: its point ("lat,lon", as the cards read it) and label with the read it
 * came from; `missing` when the API knows no such key (the 404); `failed` when the read did not answer (the 503);
 * `digest` for a key the API has no read for.
 */
export type PickFromApi =
  | { readonly kind: "point"; readonly at: string; readonly label: string; readonly read: BlockRead }
  | { readonly kind: "missing" }
  | { readonly kind: "failed" }
  | { readonly kind: "digest" };

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const finite = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);

export async function placePointOfPickFromApi(pick: string, lang: Lang, o: PickApiOptions): Promise<PickFromApi> {
  const m = /^plz:(\d{5})$/u.exec(pick);
  if (m === null) return { kind: "digest" };
  const code = m[1]!;
  if (code === "00000") return { kind: "missing" };
  const read = await readBlock(o.cache, lang, "/v1/places", { q: code, kind: "postcode", limit: 1 }, o.timeoutMs === undefined ? {} : { timeoutMs: o.timeoutMs });
  if (read === null || !Array.isArray(read.data)) return { kind: "failed" };
  for (const p of read.data) {
    if (!isObj(p) || p["kind"] !== "postcode" || p["postcode"] !== code) continue;
    const loc = p["location"];
    if (!isObj(loc) || !finite(loc["lat"]) || !finite(loc["lon"])) continue;
    const town = typeof p["name"] === "string" && p["name"].trim() !== "" ? p["name"].trim() : null;
    const label = town === null || town === code ? code : `${code} ${town}`;
    return { kind: "point", at: `${loc["lat"].toFixed(5)},${loc["lon"].toFixed(5)}`, label, read };
  }
  return { kind: "missing" };
}

/**
 * The cards of a picked postcode: every card read at its point under its label (`placeCardsArea`), and the postcode
 * read's own credit lines inside the cards' frame — its OpenStreetMap line, the licence our adapted figures stand
 * under and the ODbL § 4.6 offer the attribution names (`shareAlikeOffer`). Null when no card read answered.
 */
export async function pickCardsHtml(lang: Lang, p: Extract<PickFromApi, { kind: "point" }>, o: PickApiOptions): Promise<string | null> {
  const area = await placeCardsArea(o.cache, lang, p.at, p.label, { ...(o.timeoutMs === undefined ? {} : { timeoutMs: o.timeoutMs }), ...(o.now === undefined ? {} : { now: o.now() }) });
  if (area.kind !== "ok") return null;
  const offers = p.read.meta.attribution.filter((a) => a.family === "osm" && a.shareAlike && a.shareAlikeOffer !== null && /^https:\/\//u.test(a.shareAlikeOffer)).map((a) => offerOsmHtml(lang, a.shareAlikeOffer!));
  const credits = `<div class="place__pick-credits">${creditsOf(contextOf(lang, p.read))}${[...new Set(offers)].join("")}</div>`;
  const end = area.html.lastIndexOf("</section>");
  return end < 0 ? area.html + credits : area.html.slice(0, end) + credits + area.html.slice(end);
}

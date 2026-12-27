/** Places, areas and points of interest: ONE ranked list for what was typed (viafrei-web#90), split into its kinds. */
import type { BlockRead } from "../../blocks/common.js";
import type { Lang } from "../../site/pages.js";
import type { SourcedHit } from "./hit.js";
import type { SearchedKind } from "./kinds.js";
import { ADDRESS_SUGGEST_LIMIT, DISTRICT_ASK_LIMIT, PLACE_SUGGEST_LIMIT, POI_SUGGEST_LIMIT } from "./limits.js";
import { addressHits, districtHits, placeHits, poiHits, postcodeHits } from "./places.js";
import { type SearchQuery, searchKey } from "./query.js";
import { need, readTyped, type SearchApi } from "./store.js";

export const PLACE_LIST_KINDS = ["place", "area", "poi"] as const satisfies readonly SearchedKind[];
type PlaceKind = (typeof PLACE_LIST_KINDS)[number];

/** Which reads what was typed asks for, besides the Gemeinden and the points of interest. */
export function placeAsks(text: string): { readonly districts: boolean; readonly addresses: boolean; readonly postcode: boolean } {
  const folded = searchKey(text);
  return {
    // three letters at least, not digits alone
    districts: folded.length >= 3 && !/^\d+$/u.test(folded),
    addresses: /\d/u.test(text) && text.length >= 5,
    // five digits alone, as the API's postcode read takes them (never a prefix, never paged)
    postcode: /^\d{5}$/u.test(text.trim()),
  };
}

type PlaceHits = Readonly<Record<"addresses" | "towns" | "postcodes" | "districts" | "pois", readonly SourcedHit[]>>;
/** An address, a Gemeinde named exactly, another thing named exactly, a name begun so, the rest. */
const RANK = { address: 0, town: 1, exact: 2, prefix: 3, rest: 4 } as const;

/**
 * The list's order, at most eight: the addresses an address-shaped query finds, a Gemeinde named exactly, a postcode or
 * a district named exactly, the Gemeinden and districts the name begins, then the points of interest (one named exactly
 * ranks with the exact names while no Gemeinde begins with the text), then every other Gemeinde; stable inside a rank.
 * A postcode is not offered beside an address at it, nor a point of interest bearing a listed Gemeinde's very name; and
 * a query of one word offers a point of interest only by its exact name. So a town's name ("Berlin") lists the town and
 * its districts, never 25 same-named shops.
 */
export function rankPlaces(found: PlaceHits, oneWord: boolean): readonly SourcedHit[] {
  const taken = new Set([...found.addresses, ...found.towns.filter((h) => h.score === 3)].map((h) => h.href));
  const begun = found.towns.filter((h) => h.score === 2);
  const names = new Set(found.towns.filter((h) => h.score >= 2).map((h) => searchKey(h.name)));
  const pois = found.pois.filter((h) => !names.has(searchKey(h.name)) && (!oneWord || h.score === 3));
  const at = (rank: number, hits: readonly SourcedHit[]) => hits.map((h) => ({ h, rank }));
  return [
    ...at(RANK.address, found.addresses),
    ...at(RANK.town, found.towns.filter((h) => h.score === 3)),
    ...at(RANK.exact, found.postcodes.filter((h) => !taken.has(h.href))),
    ...found.districts.map((h) => ({ h, rank: h.score === 3 ? RANK.exact : RANK.prefix })),
    ...at(RANK.prefix, begun),
    ...pois.map((h) => ({ h, rank: h.score === 3 && begun.length === 0 ? RANK.exact : RANK.rest })),
    ...at(RANK.rest, found.towns.filter((h) => h.score < 2)),
  ]
    .sort((a, b) => a.rank - b.rank)
    .slice(0, PLACE_SUGGEST_LIMIT)
    .map((x) => x.h);
}

/**
 * The Gemeinden not answering leave all three kinds missing (the ask fails); the districts, the points of interest, the
 * addresses or the postcode not answering leave that part out and its kind in `missing`, the rest listed.
 */
export async function findPlaces(lang: Lang, q: SearchQuery, o: SearchApi, ms: number): Promise<Readonly<Record<PlaceKind, readonly SourcedHit[]>> & { readonly missing: readonly PlaceKind[] }> {
  const asks = placeAsks(q.text);
  const [towns, districts, pois, addresses, postcodes] = await Promise.all([
    readTyped(o.cache, lang, "/v1/places", { q: q.text, kind: "municipality", limit: PLACE_SUGGEST_LIMIT }, ms),
    asks.districts ? readTyped(o.cache, lang, "/v1/places", { q: q.text, kind: "locality", limit: DISTRICT_ASK_LIMIT }, ms) : null,
    readTyped(o.cache, lang, "/v1/pois", { name: q.text, limit: POI_SUGGEST_LIMIT }, ms),
    asks.addresses ? readTyped(o.cache, lang, "/v1/addresses", { q: q.text, limit: ADDRESS_SUGGEST_LIMIT }, ms) : null,
    asks.postcode ? readTyped(o.cache, lang, "/v1/places", { q: q.text.trim(), kind: "postcode", limit: 1 }, ms) : null,
  ]);
  const hits = (r: BlockRead | null, of: typeof placeHits): readonly SourcedHit[] => (r === null ? [] : of(lang, r, q));
  const found = { towns: placeHits(lang, need(towns), q), districts: hits(districts, districtHits), pois: hits(pois, poiHits), addresses: hits(addresses, addressHits), postcodes: hits(postcodes, postcodeHits) };
  const list = rankPlaces(found, !/\s/u.test(q.text.trim()));
  const areasMissing = (asks.addresses && addresses === null) || (asks.postcode && postcodes === null) || (asks.districts && districts === null);
  const of = (kind: PlaceKind): readonly SourcedHit[] => list.filter((h) => h.kind === kind);
  return { place: of("place"), area: of("area"), poi: of("poi"), missing: [...(areasMissing ? (["area"] as const) : []), ...(pois === null ? (["poi"] as const) : [])] };
}

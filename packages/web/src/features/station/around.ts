/** The card of the places around a station: OpenStreetMap's pharmacies, food, supermarkets, police, cash machines and hotels within a walk. */
import { esc } from "@viafrei/design";
import { type BlockRead, staleHtml } from "../../blocks/common.js";
import { BLOCKS_COPY, fill } from "../../blocks/copy.js";
import { mapPart } from "../../blocks/map-app.js";
import { distanceText } from "../../blocks/place-fuel.js";
import { pagedRows } from "../../lib/card-rows.js";
import { nameHtml } from "../../shared/html.js";
import { arr, isObj, num, str } from "../../shared/json.js";
import type { Lang } from "../../site/pages.js";
import { factsOf, type PlaceFacts } from "../facts/facts.js";
import { factsHtml, nowHtml } from "../facts/html.js";
import { type Called, calledOf, placeNameHtml } from "../facts/name.js";
import { groupOf } from "../facts/table.js";
import { askedFoot, footOf, leadP, STATIC_LIST, staticCard } from "./card-parts.js";
import { STATION_AROUND_M } from "./rules.js";

const STATION_AROUND_PER_KIND = 3;
/** The closed list of kinds, each the OpenStreetMap `category=value` pairs that answer it, and the need that holds them. */
const STATION_POI_KINDS = {
  pharmacy: { pairs: ["amenity=pharmacy", "healthcare=pharmacy"], need: "health" },
  food: { pairs: ["amenity=restaurant", "amenity=fast_food", "amenity=cafe", "shop=bakery"], need: "food" },
  supermarket: { pairs: ["shop=supermarket", "building=supermarket"], need: "groceries" },
  police: { pairs: ["amenity=police"], need: "police" },
  atm: { pairs: ["amenity=atm"], need: "money" },
  hotel: { pairs: ["tourism=hotel", "building=hotel"], need: "lodging" },
} as const;
type StationPoiKind = keyof typeof STATION_POI_KINDS;
const STATION_POI_ORDER: readonly StationPoiKind[] = ["pharmacy", "food", "supermarket", "police", "atm", "hotel"];

export type AroundItem = { readonly kind: StationPoiKind; readonly called: Called; readonly street: string | null; readonly houseNo: string | null; readonly metres: number; readonly lat: number | null; readonly lon: number | null; readonly family: string | null; readonly facts: PlaceFacts };
/** The places of the nearby answer's needs within `STATION_AROUND_M`, by kind, nearest first, at most so many a kind. */
export function aroundItemsOf(data: unknown, now: Date): readonly AroundItem[] | null {
  if (!isObj(data) || !Array.isArray(data["needs"])) return null;
  const needs = data["needs"].filter(isObj);
  return STATION_POI_ORDER.flatMap((kind) => {
    const k = STATION_POI_KINDS[kind];
    const places = arr(needs.find((n) => n["need"] === k.need)?.["places"]).filter(isObj);
    return places
      .flatMap((x): AroundItem[] => {
        const metres = num(x["distanceM"]);
        const pair = str(x["kind"]);
        if (metres === null || metres > STATION_AROUND_M || pair === null || !(k.pairs as readonly string[]).includes(pair)) return [];
        const loc = isObj(x["location"]) ? x["location"] : {};
        return [{ kind, called: calledOf(x), street: str(x["street"]), houseNo: str(x["houseNo"]), metres, lat: num(loc["lat"]), lon: num(loc["lon"]), family: str(x["sourceFamily"]), facts: { ...factsOf(x, now, groupOf(pair)), address: undefined } }];
      })
      .sort((a, b) => a.metres - b.metres)
      .slice(0, STATION_AROUND_PER_KIND);
  });
}

/** The family the places around a station come from (OpenStreetMap's extract). */
export const AROUND_FAMILY = "osm";

/** Around the station: the pharmacies, food, supermarkets, police, cash machines and hotels within a walk, by kind. */
export function aroundCard(lang: Lang, r: BlockRead | null, now: Date): string {
  const k = BLOCKS_COPY[lang].station.around;
  const items = r === null ? null : aroundItemsOf(r.data, now);
  if (r === null || items === null) return staticCard("around", k.title, leadP(k.error));
  // no OpenStreetMap data read around the point: no card, as prod 0.11.7's digest wrote none for an extract not loaded
  // (station-page-html.ts line 167 at v2.6.65, `around.state` "absent": analysis/station-page.ts lines 110 and 173);
  // with the extract read and nothing within the walk, the card says so (line 171)
  if (items.length === 0 && !r.meta.attribution.some((a) => a.family === AROUND_FAMILY)) return "";
  if (items.length === 0) return staticCard("around", k.title, leadP(fill(k.none, { m: STATION_AROUND_M })) + staleHtml(lang, r, now), askedFoot(lang, r, ["osm"]));
  const groups = STATION_POI_ORDER.flatMap((kind) => {
    const xs = items.filter((x) => x.kind === kind);
    if (xs.length === 0) return [];
    const li = xs.map((x) => {
      const addr = x.street === null ? "" : ` · ${nameHtml(x.houseNo === null ? x.street : `${x.street} ${x.houseNo}`)}`;
      return `<li>${placeNameHtml(lang, x.called, { street: true })} <span class="pcard__sub">${esc(distanceText(lang, x.metres))}${addr}${mapPart(lang, x.lat, x.lon)}</span>${nowHtml(lang, x.facts, now)}${factsHtml(lang, x.facts, now)}</li>`;
    });
    return [`<h3 class="stpage__h3">${esc(k.kinds[kind])}</h3>${pagedRows(lang, li, STATIC_LIST)}`];
  });
  return staticCard("around", k.title, leadP(fill(k.lead, { m: STATION_AROUND_M })) + groups.join("") + staleHtml(lang, r, now), footOf(lang, r, items.map((x) => x.family)));
}

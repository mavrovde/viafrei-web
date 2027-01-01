/** The amenities of a parking site as its publisher states them, what OpenStreetMap maps near it, and the chips that filter by them. */
import { esc, mapPoint, osmMapLink, raw } from "@viafrei/design";
import { BLOCKS_COPY, fill, type Plural, pluralWith } from "../../blocks/copy.js";
import { facilityName } from "../../blocks/facility-name.js";
import { type AmenityKey, NEARBY_OSM, nearOf } from "../../blocks/osm-near.js";
import { TAGS } from "../../lib/dates.js";
import { pluralRules } from "../../lib/intl-formats.js";
import { nameHtml } from "../../shared/html.js";
import { arr, isObj, num } from "../../shared/json.js";
import type { Lang } from "../../site/pages.js";
import { placeNameHtml } from "../facts/name.js";

/** The amenity line its publisher states (today's `amenitiesHtml`): the present ones, then the stated "no"s, or "not reported". */
export function amenityHtml(lang: Lang, v: unknown): string {
  const c = BLOCKS_COPY[lang].mw.amenity;
  const order = Object.keys(c.words) as AmenityKey[];
  const present = isObj(v) ? arr(v["present"]).filter((x): x is AmenityKey => typeof x === "string" && x in c.words) : [];
  const absent = isObj(v) ? arr(v["absent"]).filter((x): x is AmenityKey => typeof x === "string" && x in c.no && !present.includes(x as AmenityKey)) : [];
  const words = [...order.filter((x) => present.includes(x)).map((x) => c.words[x]), ...order.filter((x) => absent.includes(x)).map((x) => c.no[x])];
  if (words.length === 0) return `<span class="pcard__sub pcard__amen">${esc(c.none)}</span>`;
  const classes = order.filter((x) => present.includes(x)).map((x) => ` am-${x.replaceAll("_", "-")}`).join("");
  return `<span class="pcard__sub pcard__amen${classes}">${esc(fill(c.head, { list: words.join(" · ") }))}</span>`;
}

/**
 * #891 (steward K1–K6): the map ring's label for a site — the amenities its OWN publisher states as present, as plain
 * words ("Ausstattung laut Herausgeber: WC · Restaurant · Tankstelle"); never a "kein", nothing of OpenStreetMap; null
 * when the publisher states none present.
 */
export function amenityLabel(lang: Lang, v: unknown): string | null {
  const c = BLOCKS_COPY[lang].mw.amenity;
  const present = isObj(v) ? arr(v["present"]).filter((x): x is AmenityKey => typeof x === "string" && x in c.words) : [];
  const words = (Object.keys(c.words) as AmenityKey[]).filter((x) => present.includes(x)).map((x) => c.words[x]);
  return words.length === 0 ? null : fill(c.head, { list: words.join(" · ") });
}

/**
 * #901 D7 (today's `nearbyHtml` with kinds): "In der Nähe laut OpenStreetMap (Luftlinie, Erreichbarkeit nicht geprüft):
 * WC 120 m (Name)", each part linked to its own point at zoom 18 and classed by its kind (`nb-toilet`), which the
 * OpenStreetMap chips key on — never an amenity class (`am-`), so no publisher chip is satisfied by what is merely near.
 */
export function nearbyHtml(lang: Lang, v: unknown): string {
  const near = nearOf(v);
  if (near.length === 0) return "";
  const c = BLOCKS_COPY[lang].mw.amenity;
  const [before = "", after = ""] = c.nearRoad.split("{list}");
  const parts = near.map((n) => {
    // the name as a site name (#449): a German kind word ("WC Rastanlage 12") is no name on a translated page
    const own = facilityName(lang, n.called.name);
    const named = own === null ? "" : nameHtml(own);
    const called = n.called.name === null ? placeNameHtml(lang, n.called, { kind: true }) : named;
    const words = `${esc(`${c.words[n.kind]} ${String(Math.max(10, Math.round(n.metres / 10) * 10))} m`)}${called === "" ? "" : ` (${called})`}`;
    const p = mapPoint(n.lat, n.lon);
    return `<span class="nb-${n.kind.replaceAll("_", "-")}">${p === null ? words : String(osmMapLink({ kind: "point", ...p }, raw(words), 18))}</span>`;
  });
  return `<span class="pcard__sub pcard__near">${before === "" ? "" : esc(before)}${parts.join(esc(" · "))}${after === "" ? "" : esc(after)}</span>`;
}

/** A site's publisher states lorry spaces (`capacityTruck`). */
const statesTruck = (x: Record<string, unknown>): boolean => (num(x["capacityTruck"]) ?? 0) > 0;

/** A site's publisher states any amenity, present or absent (`find_parking`'s `amenity_stated`). */
const statesAny = (x: Record<string, unknown>): boolean => isObj(x["amenities"]) && arr(x["amenities"]["present"]).length + arr(x["amenities"]["absent"]).length > 0;

/** D6's order: what drivers filter on first (#901), then the rest of the vocabulary in its own order. */
const CHIP_LEAD: readonly AmenityKey[] = ["toilet", "shower", "restaurant", "snack", "shop", "fuel", "charging", "security"];

/**
 * #901 D6/D7 (today's `motorwayAmenityChipsHtml` and `motorwayNearChipsHtml`): the publisher's chips — lorry spaces,
 * free now, then each amenity a listed site's own publisher states — with "k of n state an amenity"; and OpenStreetMap's
 * chips, a group of their own, one per kind a listed site has nearby, no count. CSS only (`site.css`,
 * `motorway-page.css`): a checked chip hides every row without its class. Nothing for a group no chip could keep a row in.
 */
export function parkingChipsHtml(lang: Lang, sites: readonly Record<string, unknown>[], free: (x: Record<string, unknown>) => boolean): string {
  const c = BLOCKS_COPY[lang].mw.amenity;
  const m = c.chips;
  const chip = (value: string, word: string): string => `<label class="chip"><input type="checkbox" value="${value}"> ${esc(word)}</label>`;
  const present = new Set(sites.flatMap((x) => (isObj(x["amenities"]) ? arr(x["amenities"]["present"]).filter((a): a is string => typeof a === "string") : [])));
  const order = [...CHIP_LEAD, ...(Object.keys(c.words) as AmenityKey[]).filter((a) => !CHIP_LEAD.includes(a))];
  const am = [
    ...(sites.some(statesTruck) ? [chip("truck", m.truck)] : []),
    ...(sites.some(free) ? [chip("free", m.free)] : []),
    ...order.filter((a) => present.has(a)).map((a) => chip(a, c.words[a])),
  ];
  const k = sites.filter(statesAny).length;
  const n = sites.length;
  const form = pluralRules(TAGS[lang]).select(n);
  const stated = (m.stated as Readonly<Record<string, Plural>>)[`n_${form}`] ?? m.stated.n_other;
  const amHtml = am.length === 0 ? "" : `<fieldset class="chips amchips"><legend>${esc(m.legend)}</legend>${am.join("")}<p>${esc(pluralWith(lang, stated, k, { k, n }))}</p></fieldset>`;
  const near = new Set(sites.flatMap((x) => nearOf(x["nearbyAmenities"]).map((o) => o.kind)));
  const kinds = NEARBY_OSM.filter((a) => near.has(a));
  const nbHtml = kinds.length === 0 ? "" : `<fieldset class="chips nbchips"><legend>${esc(m.nearLegend)}</legend>${kinds.map((a) => chip(a, c.words[a])).join("")}<p>${esc(m.nearHint)}</p></fieldset>`;
  return amHtml + nbHtml;
}

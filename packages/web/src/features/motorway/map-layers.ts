/** The road map's point layers: the parking sites, the chargers and the road-weather stations, each linked to its row. */
import { esc } from "@viafrei/design";
import type { BlockRead } from "../../blocks/common.js";
import { BLOCKS_COPY } from "../../blocks/copy.js";
import { facilityName } from "../../blocks/facility-name.js";
import { junctionNameHtml } from "../../blocks/junction-name.js";
import type { RoadJunction } from "../../blocks/motorway-first.js";
import type { PageYou } from "../../blocks/motorway-you.js";
import { frameOf } from "../map/projection.js";
import { arr, nonBlank, objOf } from "../../shared/json.js";
import type { Lang } from "../../site/pages.js";
import type { PlacedReport } from "./junctions.js";
import { ruleOf, ruleText } from "../facts/rule.js";
import { amenityLabel } from "./parking-amenities.js";

export const svgName = (n: string): string => `<tspan translate="no">${esc(n)}</tspan>`;

/** A junction named in the SVG's words, as {@link junctionNameHtml} names it, its name a `tspan`. */
export const svgJunction = (lang: Lang, n: string): string => junctionNameHtml(lang, n).replace(/<span translate="no">/gu, '<tspan translate="no">').replace(/<\/span>/gu, "</tspan>");

/**
 * What the map is drawn of. A layer whose read did not come draws no mark and says nothing: each site is a row of a card,
 * and that card says that it could not be read.
 */
export type RoadMapInput = {
  readonly lines: BlockRead | null;
  /** A render for a radius: the position, drawn on top with its legend line (and off the road the entry and the way to it). */
  readonly you?: PageYou | null;
  /** Whether the page renders the row of an anchor (`mw-pk3`): a mark links only to a row the page holds (#1085 AC 2). */
  readonly linkable?: (anchor: string) => boolean;
  readonly junctions: readonly RoadJunction[] | null;
  readonly reports: readonly PlacedReport[];
  readonly cond: BlockRead;
  readonly parking?: BlockRead | null;
  readonly charging?: BlockRead | null;
  readonly roadWeather?: BlockRead | null;
  /** The DWD warnings on the road (`listMotorwayWeatherWarnings`): those in force are a mark on the line (M25). */
  readonly warnings?: BlockRead | null;
  /** The towns of the map's context (`getMapTowns`, the overview's): named on the map, credited when drawn. */
  readonly towns?: BlockRead | null;
};

/** A point mark of a service layer: its frame point, the row it links to, the link's name and its publisher's family. */
export type PointMark = { readonly p: { readonly x: number; readonly y: number }; readonly anchor: string; readonly label: string; readonly family: string; readonly amen?: string | null };

function latLonOf(v: unknown): { readonly lat: number; readonly lon: number } | null {
  const o = objOf(v);
  const lat = o?.["lat"];
  const lon = o?.["lon"];
  return typeof lat === "number" && typeof lon === "number" && Number.isFinite(lat) && Number.isFinite(lon) ? { lat, lon } : null;
}

/** The map's point layers (today's M6 marks): the parking sites, the chargers and the road-weather stations, each linked to its row. */
export function pointMarks(lang: Lang, i: RoadMapInput): { readonly parking: PointMark[]; readonly charging: PointMark[]; readonly weather: PointMark[] } {
  const c = BLOCKS_COPY[lang].mw.map;
  const named = (kind: string, n: string | null): string => (n === null ? esc(kind) : `${esc(kind)} · ${svgName(n)}`);
  // a road-weather station named after its junction ("AK Regensburg") says the junction type in the page's words (#449)
  const weatherName = (n: string | null): string => (n === null ? esc(c.weather) : `${esc(c.weather)} · ${svgJunction(lang, n)}`);
  const parking = arr(i.parking?.data).flatMap((v, k) => {
    const o = objOf(v);
    const at = latLonOf(o?.["location"]);
    // a site whose reading is given only after the terms are accepted is never marked (today's `neverMarked`), nor a
    // share-alike database's site (M11: those stand in their own block beside the list, never on the map)
    if (o === null || at === null || o["termsRequired"] === true) return [];
    const family = nonBlank(o["sourceFamily"]) ?? "";
    if (i.parking?.meta.attribution.some((a) => a.family === family && a.shareAlike === true) === true) return [];
    const rule = ruleText(lang, ruleOf(o));
    return [{ p: frameOf(at.lat, at.lon), anchor: `mw-pk${String(k)}`, label: [named(c.parking, facilityName(lang, nonBlank(o["name"]))), ...(rule === null ? [] : [esc(rule)])].join(" · "), family, amen: amenityLabel(lang, o["amenities"]) }];
  });
  const charging = arr(objOf(i.charging?.data)?.["sites"]).flatMap((v, k) => {
    const o = objOf(v);
    const at = latLonOf(o?.["location"]);
    const family = nonBlank(o?.["sourceFamily"]);
    if (o === null || at === null || nonBlank(o["siteId"]) === null || family === null) return [];
    return [{ p: frameOf(at.lat, at.lon), anchor: `mw-ch${String(k)}`, label: named(c.charging, nonBlank(o["name"]) ?? nonBlank(o["operator"])), family }];
  });
  const rw = objOf(i.roadWeather?.data);
  // the card's own rows: a station with its next hour, in its order (`mw-rw<i>`)
  const stations = rw === null || rw["available"] === false ? [] : arr(rw["stations"]).filter((v) => arr(objOf(v)?.["hours"]).length > 0);
  const weather = stations.flatMap((v, k) => {
    const o = objOf(v);
    const at = latLonOf(o?.["location"]);
    return o === null || at === null ? [] : [{ p: frameOf(at.lat, at.lon), anchor: `mw-rw${String(k)}`, label: weatherName(nonBlank(o["name"])), family: "" }];
  });
  return { parking, charging, weather };
}

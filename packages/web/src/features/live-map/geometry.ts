/** The two geometry layers the script puts into the map: the rail with its stations, and the Kreise the weather colours. */
import { esc } from "@viafrei/design";
import { RAIL_INFRAGO } from "../../generated/rail-infrago.js";
import { VG2500_KREISE } from "../../generated/vg2500-kreise.js";
import { arr, isNum, isObj, objs } from "../../shared/json.js";
import type { Lang } from "../../site/pages.js";
import { stationPath } from "../../site/stations.js";
import { oneDecimal } from "../map/path.js";
import { frameOf } from "../map/projection.js";

type Station = { readonly slug: string; readonly name: string; readonly lat: number; readonly lon: number };

/** The features of a map answer's `data`. */
export const featuresOf = (data: unknown): readonly Readonly<Record<string, unknown>>[] => objs(isObj(data) ? data["features"] : null);

/** The stations of the rail-stations answer: a point, a page and a name each. */
export function stationsOf(data: unknown): readonly Station[] {
  return featuresOf(data).flatMap(({ geometry, properties }) => {
    if (!isObj(geometry) || !isObj(properties) || geometry["type"] !== "Point") return [];
    const [lon, lat] = arr(geometry["coordinates"]);
    const { slug, name } = properties;
    if (!isNum(lat) || !isNum(lon) || typeof slug !== "string" || !/^[a-z0-9-]+$/u.test(slug) || typeof name !== "string") return [];
    return [{ slug, name, lat, lon }];
  });
}

/** The rail layer: DB InfraGO's lines, then one dot per station on top, each a link to its page and known by it (`lms-<slug>`). */
export function railLayerSvg(lang: Lang, data: unknown): string {
  const dots = stationsOf(data).map((s) => {
    const p = frameOf(s.lat, s.lon);
    return `<a href="${esc(stationPath(lang, s.slug))}" aria-label="${esc(s.name)}"><circle id="lms-${s.slug}" cx="${oneDecimal(p.x)}" cy="${oneDecimal(p.y)}" r="2.2"/></a>`;
  });
  return `<g class="lmap__rail"><path class="lmap__rail-line" d="${RAIL_INFRAGO.d}"/><g class="lmap__stations">${dots.join("")}</g></g>`;
}

/** Every Kreis, none coloured: the script colours the ones the overlay names. */
export const kreiseLayerSvg = (): string => `<g class="lmap__kreise" aria-hidden="true">${VG2500_KREISE.kreise.map(([ags, , d]) => `<path id="lmk-${ags}" d="${d}"/>`).join("")}</g>`;

/** The card of the connections: the station's town, the motorway junctions and the stations near it. */
import { esc } from "@viafrei/design";
import { type Asked, askedHtml, unreadLine } from "../../blocks/asked.js";
import type { BlockRead } from "../../blocks/common.js";
import { BLOCKS_COPY, fill } from "../../blocks/copy.js";
import { distanceText } from "../../blocks/place-fuel.js";
import { whereaboutsOf } from "../../blocks/whereabouts.js";
import { pagedRows } from "../../lib/card-rows.js";
import { arr, isObj, num, str } from "../../shared/json.js";
import { MOTORWAY_NUMBER, motorwayPath } from "../../site/motorways.js";
import type { Lang } from "../../site/pages.js";
import { placePath } from "../../site/places.js";
import { isStationSlug, stationPath } from "../../site/stations.js";
import { locationMap } from "../place/parts.js";
import { footOf, STATIC_LIST, staticCard } from "./card-parts.js";
import { STATION_NEIGHBOURS } from "./rules.js";
import type { StationHeader } from "./sections.js";

/** The junctions near a station: those of the nearby read (15 km), at most twelve, a numbered motorway's only. */
const STATION_JUNCTIONS = 12;
/** The family of the junctions' location codes (BASt's TMC list). */
export const JUNCTION_FAMILY = "bast_lcl";

/** The motorway junctions the connections card lists: the nearby read's, a numbered motorway's only, nearest first. */
export function junctionsOf(nearby: BlockRead | null): readonly { readonly road: string; /** Null: one without a name. */ readonly name: string | null; readonly no: string | null; readonly metres: number; readonly family: string | null; readonly location: unknown }[] {
  return nearby === null || !isObj(nearby.data) ? [] : arr(nearby.data["junctions"]).filter(isObj).flatMap((j) => {
    const road = str(j["road"]);
    const name = str(j["name"]);
    const metres = num(j["distanceM"]);
    return road === null || metres === null || !MOTORWAY_NUMBER.test(road) ? [] : [{ road, name, no: str(j["number"]), metres, family: str(j["sourceFamily"]), location: j["location"] }];
  }).sort((a, b) => a.metres - b.metres).slice(0, STATION_JUNCTIONS);
}

type Neighbour = { readonly slug: string; readonly name: string; readonly metres: number; readonly family: string | null; readonly location: unknown };
/** The stations near this one, each with a page of its own: itself (by its address or its name) left out, each once, nearest first. */
export function neighboursOf(h: Pick<StationHeader, "slug" | "name">, stations: BlockRead | null): readonly Neighbour[] {
  const rows = arr(stations?.data).filter(isObj).flatMap((x): Neighbour[] => {
    const slug = str(x["slug"]);
    const name = str(x["name"]);
    const metres = num(x["distanceM"]);
    if (slug === null || !isStationSlug(slug) || slug === h.slug || name === null || name === h.name || metres === null) return [];
    return [{ slug, name, metres, family: str(x["sourceFamily"]), location: x["location"] }];
  });
  return rows.filter((x, i) => rows.findIndex((y) => y.slug === x.slug) === i).sort((a, b) => a.metres - b.metres).slice(0, STATION_NEIGHBOURS);
}

/**
 * The connections: the town the station lies in (its place page), the motorway junctions near it (each its motorway's
 * page) and the stations near it (each its page), each list by the rule of what was asked. Nothing to say, no card; each part credits its own answer's lines.
 */
export function connectionsCard(lang: Lang, h: StationHeader, location: BlockRead | null, nearby: Asked, stations: Asked): string {
  const k = BLOCKS_COPY[lang].station.connections;
  const parts: string[] = [];
  const feet: string[] = [];
  const town = location === null ? null : whereaboutsOf(location.data).town;
  if (location !== null && town !== null && town.slug !== null) {
    parts.push(`<p class="stpage__block"><strong>${esc(k.place)}</strong>: <a href="${esc(placePath(lang, town.slug))}" translate="no">${esc(town.name)}</a></p>`);
    feet.push(footOf(lang, location, [town.family]));
  }
  const junctions = junctionsOf(nearby ?? null);
  parts.push(askedHtml(nearby, `<h3 class="stpage__h3">${esc(k.motorways)}</h3>${unreadLine(lang)}`, () => ""));
  if (nearby && junctions.length > 0) {
    const li = junctions.map((x) => {
      const no = x.no === null ? "" : ` (${esc(x.no)})`;
      // the link is a proper name, kept from translation: what is said of a missing one stands after it
      const [name, unsaid] = x.name === null ? ["", ` · ${esc(BLOCKS_COPY[lang].facts.unnamed.details)}`] : [` · ${esc(x.name)}`, ""];
      return `<li><a href="${esc(motorwayPath(lang, x.road))}" translate="no">${esc(x.road)}${name}${no}</a>${unsaid} <span class="pcard__sub">${esc(fill(k.km, { km: (x.metres / 1000).toFixed(1) }))}${locationMap(lang, x.location)}</span></li>`;
    });
    parts.push(`<h3 class="stpage__h3">${esc(k.motorways)}</h3>${pagedRows(lang, li, STATIC_LIST)}`);
    feet.push(footOf(lang, nearby, junctions.map((x) => x.family)));
  }
  const near = neighboursOf(h, stations ?? null);
  parts.push(askedHtml(stations, `<h3 class="stpage__h3">${esc(k.stations)}</h3>${unreadLine(lang)}`, () => ""));
  if (stations && near.length > 0) {
    const li = near.map((x) => `<li><a href="${esc(stationPath(lang, x.slug))}" translate="no">${esc(x.name)}</a> <span class="pcard__sub">${esc(distanceText(lang, x.metres))}${locationMap(lang, x.location)}</span></li>`);
    parts.push(`<h3 class="stpage__h3">${esc(k.stations)}</h3>${pagedRows(lang, li, STATIC_LIST)}`);
    feet.push(footOf(lang, stations, near.map((x) => x.family)));
  }
  if (parts.every((p) => p === "")) return "";
  return staticCard("connections", k.title, parts.join(""), [...new Set(feet)].join(""));
}

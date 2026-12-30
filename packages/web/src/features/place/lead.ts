/** The lead of a place's page: its Land, the motorways, stations and towns next to it (viafrei-web#358). */
import { esc } from "@viafrei/design";
import type { BlockRead } from "../../blocks/common.js";
import { leadHtml, listSentence } from "../../blocks/lead.js";
import { distanceText } from "../../blocks/place-fuel.js";
import { SETTINGS } from "../../lib/settings.js";
import { isObj, num, objs, str } from "../../shared/json.js";
import { landName, landPath } from "../../shared/lands.js";
import { motorwayPath } from "../../site/motorways.js";
import type { Lang } from "../../site/pages.js";
import { stationPath } from "../../site/stations.js";
import { motorwayLines } from "./motorways.js";
import { nearTownsHtml } from "./neighbours.js";
import { stationLinks, stationSlugOf } from "./station-links.js";

/** How many neighbours of a kind a lead names (`WEB_LEAD_NEIGHBOURS`). */
const NAMED = SETTINGS.leadNeighbours;

type Near = { readonly href: string; readonly name: string; readonly metres: number };
/** The nearest stations with a page, each once. */
function stationsNear(lang: Lang, stops: BlockRead | null, catalogue: BlockRead | null | undefined): readonly Near[] {
  const { isLinked } = stationLinks(catalogue);
  const rows = isObj(stops?.data) ? objs(stops.data["stops"]) : [];
  return rows
    .flatMap((x): Near[] => {
      const [slug, name, metres] = [stationSlugOf(x), str(x["name"]), num(x["distanceM"])];
      return slug === null || name === null || metres === null || !isLinked(slug) ? [] : [{ href: stationPath(lang, slug), name, metres }];
    })
    .filter((x, i, all) => all.findIndex((y) => y.href === x.href) === i)
    .sort((a, b) => a.metres - b.metres);
}

type PlaceLeadReads = { readonly nearby: BlockRead | null; readonly stops: BlockRead | null; readonly neighbours?: BlockRead | null };
/** `ags`: the place's official key, whose first two digits are its Land's; null while it is not known. */
export function placeLeadHtml(lang: Lang, reads: PlaceLeadReads, o: { readonly ags: string | null; readonly stations?: BlockRead | null }): string {
  const code = o.ags?.slice(0, 2) ?? "";
  const land = landPath(lang, code);
  const near = (x: Near): string => `<a href="${esc(x.href)}" translate="no">${esc(x.name)}</a> (${esc(distanceText(lang, x.metres))})`;
  const roads = isObj(reads.nearby?.data) ? motorwayLines(lang, reads.nearby.data).map((l) => ({ href: motorwayPath(lang, l.road), name: l.road, metres: l.metres })) : [];
  return leadHtml([
    listSentence(lang, "town", land === null ? [] : [`<a href="${esc(land)}" translate="no">${esc(landName(lang, code))}</a>`]),
    listSentence(lang, "motorways", roads.slice(0, NAMED).map(near)),
    listSentence(lang, "stations", stationsNear(lang, reads.stops, o.stations).slice(0, NAMED).map(near)),
    nearTownsHtml(lang, reads.neighbours ?? null),
  ]);
}

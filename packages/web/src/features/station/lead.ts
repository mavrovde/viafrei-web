/** The lead of a station page: its address, its tracks, the motorways and the stations next to it (viafrei-web#358). */
import { esc } from "@viafrei/design";
import { leadHtml, listSentence } from "../../blocks/lead.js";
import { distanceText } from "../../blocks/place-fuel.js";
import { SETTINGS } from "../../lib/settings.js";
import { nameHtml } from "../../shared/html.js";
import { arr, str } from "../../shared/json.js";
import { motorwayPath } from "../../site/motorways.js";
import type { Lang } from "../../site/pages.js";
import { stationPath } from "../../site/stations.js";
import { junctionsOf, neighboursOf } from "./connections.js";
import type { StationFacts } from "./facts.js";
import type { StationReads } from "./read.js";
import { headerOf, platformsOf, type StationSections } from "./sections.js";

/** How many neighbours of a kind a lead names (`WEB_LEAD_NEIGHBOURS`). */
const NAMED = SETTINGS.leadNeighbours;

/** The tracks of its platforms, each once, in the register's order. */
const tracksOf = (s: StationSections): readonly string[] => [...new Set(platformsOf(s).flatMap((p) => arr(p["tracks"]).flatMap((t) => str(t) ?? [])))];

export function stationLeadHtml(lang: Lang, s: StationSections, facts: StationFacts, reads: Pick<StationReads, "nearby" | "stations">): string {
  const town = [facts.zip, facts.city].filter((x) => x !== null).join(" ");
  const address = [facts.street, town, facts.land].filter((x): x is string => typeof x === "string" && x !== "");
  const junctions = junctionsOf(reads.nearby ?? null);
  const roads = junctions.filter((j, i) => junctions.findIndex((x) => x.road === j.road) === i).slice(0, NAMED);
  const stations = neighboursOf(headerOf(s), reads.stations ?? null).slice(0, NAMED);
  return leadHtml([
    listSentence(lang, "address", address.length === 0 ? [] : [nameHtml(address.join(", "))]),
    listSentence(lang, "tracks", tracksOf(s).map(nameHtml)),
    listSentence(lang, "motorways", roads.map((j) => `<a href="${esc(motorwayPath(lang, j.road))}" translate="no">${esc(j.road)}</a> (${esc(distanceText(lang, j.metres))})`)),
    listSentence(lang, "stations", stations.map((x) => `<a href="${esc(stationPath(lang, x.slug))}" translate="no">${esc(x.name)}</a> (${esc(distanceText(lang, x.metres))})`)),
  ]);
}

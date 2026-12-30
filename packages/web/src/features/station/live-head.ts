/** The head of the live part: the chips, the modes served, the lines here. */
import type { BlockRead } from "../../blocks/common.js";
import { arr, isObj, str } from "../../shared/json.js";
import type { Lang } from "../../site/pages.js";
import { chipsHtml } from "./chips.js";
import { chipsOf } from "./figures.js";
import { type LineGroup, lineGroupsOf, linesHereHtml, servedHtml, servedOf } from "./lines-here.js";
import type { StationReads } from "./read.js";
import type { StationHeader, StationSections } from "./sections.js";

/** The modes the station's own records name (its entries of `listStations`, by its EVA number or its page); null when the read failed. */
function recordModesOf(stations: BlockRead | null, h: StationHeader): readonly string[] | null {
  if (stations === null || !Array.isArray(stations.data)) return null;
  const own = stations.data.filter(isObj).filter((x) => (h.eva !== null && str(x["eva"]) === h.eva) || (h.slug !== null && str(x["slug"]) === h.slug));
  return own.flatMap((x) => arr(x["modes"]).flatMap((m) => (typeof m === "string" ? [m] : [])));
}

/** The lines here: the interchange's groups; "error" when the train board was asked and failed; null when not asked. */
function lineGroupsRead(h: StationHeader, trains: BlockRead | null | undefined): readonly LineGroup[] | null | "error" {
  if (h.eva === null || trains === undefined) return null;
  if (trains === null || !isObj(trains.data)) return "error";
  return lineGroupsOf(trains.data);
}

/** The head of the live part (today's order): the chips, the modes served, the lines here. */
export function liveHeadHtml(lang: Lang, s: StationSections, h: StationHeader, reads: StationReads): string {
  const groups = lineGroupsRead(h, reads.trains);
  const served = servedOf(recordModesOf(reads.stations ?? null, h), groups === "error" ? null : groups, h.eva !== null);
  return chipsHtml(lang, chipsOf(reads.page, s, reads.lifts, reads.board)) + servedHtml(lang, served) + linesHereHtml(lang, h.slug, groups);
}

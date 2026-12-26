/** The card of the sources the page's static part credits. */
import { esc } from "@viafrei/design";
import { type BlockRead, contextOf, mustShow } from "../../blocks/common.js";
import { BLOCKS_COPY, fill } from "../../blocks/copy.js";
import { OSM_STATION_FAMILY, osmStationNoticeHtml } from "../../blocks/osm-station-notice.js";
import type { Attribution } from "../../home/germany-now.js";
import { berlinDayOf, calendarDay } from "../../lib/dates.js";
import { creditsOf } from "../../shared/credit-lines.js";
import { arr } from "../../shared/json.js";
import type { Lang } from "../../site/pages.js";
import { AROUND_FAMILY } from "./around.js";
import { staticCard } from "./card-parts.js";
import { JUNCTION_FAMILY, junctionsOf } from "./connections.js";
import type { StationSections } from "./sections.js";

/**
 * The families the sources card credits, as prod 0.11.7's digest chose them (analysis/station-page.ts lines 130–145 at
 * v2.6.65): the station's record (the header's sources: DB StaDa, or the timetable's for a station StaDa does not
 * list), the platform inventory when its section answered, OpenStreetMap when the around card stands on its extract,
 * and the BASt location codes when the connections card lists a junction. Every other part credits its own sources on
 * its own card (the board, the lifts, the alerts, the stops, the town), as there.
 */
export function staticSources(s: StationSections, around: string, nearby: BlockRead | null): ReadonlySet<string> {
  const of = (id: string): string[] => arr(s[id]?.["sources"]).filter((x): x is string => typeof x === "string");
  return new Set([...of("header"), ...of("platforms"), ...(around === "" ? [] : [AROUND_FAMILY]), ...(junctionsOf(nearby).length > 0 ? [JUNCTION_FAMILY] : [])]);
}

/**
 * The sources (today's `sourcesCard`): every source the page's answers credit, each with its licence line and, where
 * the answer states its data instant, its Stand (the calendar day). Only the families of the reads that answered.
 */
export function sourcesCard(lang: Lang, reads: readonly (BlockRead | null | undefined)[], osm: Attribution | null = null, only: ReadonlySet<string> | null = null): string {
  const c = BLOCKS_COPY[lang].station;
  // the match's family is credited once, as its notice with the offer, last (today's order)
  const seen = new Set<string>(osm === null ? [] : [OSM_STATION_FAMILY]);
  // a line the sources component keeps in view (`mustShow`: ALWAYS_SHOWN, `credit--…`, `credit__note`) is marked: where the
  // desktop folds this card (owner 2026-12-11 "Fold everything needed"), it stands in view beside the data it credits (FS4)
  const li = (html: string): string => `<li${mustShow(html) ? ' class="stpage__keep"' : ""}>${html}</li>`;
  const lines = reads.flatMap((r) => {
    if (r === null || r === undefined) return [];
    return r.meta.attribution.flatMap((a) => {
      if (seen.has(a.family) || a.family === "tankerkoenig" || (only !== null && !only.has(a.family))) return [];
      seen.add(a.family);
      const day = r.meta.freshness?.find((f) => f.family === a.family)?.dataAsOf ?? null;
      const t = day === null || Number.isNaN(Date.parse(day)) ? "" : `<span class="stpage__stand">${esc(fill(c.page.stand, { t: calendarDay(berlinDayOf(new Date(day)), lang) }))}</span>`;
      return [li(`${creditsOf(contextOf(lang, r), [a])}${t}`)];
    });
  });
  const page = reads[0];
  const notice = osm === null || page === null || page === undefined ? "" : li(osmStationNoticeHtml(lang, page.meta, osm));
  return staticCard("sources", c.sources.title, `<p class="stpage__lead">${esc(c.sources.lead)}</p><ul class="stpage__sources">${lines.join("")}${notice}</ul>`);
}

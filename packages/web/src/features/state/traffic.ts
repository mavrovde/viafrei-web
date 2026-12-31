/** The roads of a Land page: the counts with their time, the longest jams, the motorways with reports, the week ahead, the closures that last, the method and the credits. */
import { esc, raw, sectionHead } from "@viafrei/design";
import { type Asked, askedHtml } from "../../blocks/asked.js";
import { berlinWhen } from "../../blocks/common.js";
import { BLOCKS_COPY, fill } from "../../blocks/copy.js";
import { isQuiet, NO_REPORTS, reportsText, saidOr } from "../../blocks/quiet.js";
import { mapLink } from "../../blocks/map-app.js";
import { distanceText } from "../../blocks/place-fuel.js";
import { showsOriginal } from "../../i18n/original.js";
import { pagedRows } from "../../lib/card-rows.js";
import { fillHtml, nameHtml } from "../../shared/html.js";
import { motorwayPath } from "../../site/motorways.js";
import type { Lang } from "../../site/pages.js";
import { hoursHtml } from "../motorway/timeline.js";
import { countsText, type LandNow, landNowOf, type RoadCounts, total } from "./counts.js";
import { landName } from "../../shared/lands.js";
import { cutNote, failedP, foot, honestP, link, methodP, roadFamilies, standText, subhead } from "./parts.js";
import type { ListRead, StateReads } from "./read.js";
import { STATE_LIMITS } from "./rules.js";
import { byRoad, longClosures, longestJams, type Report } from "./situations.js";
import { weekBlock } from "./week.js";

/** A report's row: its motorway, what is said of it, its place on the map. */
const rowHtml = (lang: Lang, x: Report, parts: readonly string[]): string =>
  `<li>${[link(motorwayPath(lang, x.road), x.road), ...parts, mapLink(lang, x.lat, x.lon)].filter((p) => p !== "").join(" · ")}</li>`;

/** The counts in words, or what else is known, or that nothing is reported (`blocks/quiet.ts`), with the answer's time (`time`). */
function summaryHtml(lang: Lang, land: string, now: LandNow, time: string): string {
  const stand = `<span class="statepage__stand">${esc(time)}</span>`;
  const gapNote = BLOCKS_COPY[lang].gap.note;
  const counts = now.counts === null ? "" : countsText(lang, now.counts);
  if (counts !== "") return `<p class="statepage__counts">${esc(counts)} · ${stand}</p>${now.gap ? honestP(gapNote) : ""}`;
  const known = now.known(lang);
  const said = saidOr(lang, known, "");
  const line = `<p class="statepage__none">${isQuiet(lang, known) ? fillHtml(BLOCKS_COPY[lang].state.nothing, { land: nameHtml(land) }) : esc(said)} ${stand}</p>`;
  return line + (known.gap && said !== gapNote ? honestP(gapNote) : "");
}

/** The longest jams: the publisher's words on the German page, the length, the delay and the start on every one. */
function jamsBlock(lang: Lang, r: ListRead | null, now: Date): string {
  const t = BLOCKS_COPY[lang].state;
  if (r === null) return subhead(t.longestJams) + failedP(t.sectionFailed);
  const jams = longestJams(r);
  if (jams.length === 0) return cutNote(lang, r);
  const rows = jams.map((j) => {
    const words = showsOriginal(lang) ? [j.headline, j.subtitle].flatMap((x) => (x === null ? [] : [`<span lang="de">${esc(x)}</span>`])) : [];
    return rowHtml(lang, j, [
      ...words,
      j.lengthM === null ? "" : esc(distanceText(lang, j.lengthM)),
      j.delayMin === null || j.delayMin <= 0 ? "" : esc(fill(t.delay, { min: Math.round(j.delayMin) })),
      j.since === null ? "" : esc(fill(t.since, { t: berlinWhen(lang, j.since, now) })),
    ]);
  });
  return `${subhead(t.longestJams)}<ol class="statepage__jams">${rows.join("")}</ol>${cutNote(lang, r)}`;
}

/** Today's strip of the Land's jams, with the rule that placed them; nothing when no hour was observed. */
function timelineBlock(lang: Lang, r: Asked, now: LandNow): string {
  const jams = reportsText(lang, { ...NO_REPORTS, jams: now.counts?.jams ?? 0 });
  const strip = hoursHtml(lang, r, { gap: now.known(lang).gap, others: jams }, failedP(BLOCKS_COPY[lang].state.sectionFailed), "st-tl");
  return strip === "" || r === null ? strip : strip + methodP(BLOCKS_COPY[lang].state.timelineNote);
}

/** The motorways with a report, the most closed first, then by their jams, all their reports and the road. */
export const busiestRoads = (roads: readonly RoadCounts[]): readonly RoadCounts[] =>
  roads.filter((r) => total(r) > 0).sort((a, b) => b.closures - a.closures || b.jams - a.jams || total(b) - total(a) || byRoad(a.road, b.road));

function roadsBlock(lang: Lang, roads: readonly RoadCounts[]): string {
  const rows = busiestRoads(roads).map((r) => `<li>${link(motorwayPath(lang, r.road), r.road)} · ${esc(countsText(lang, r))}</li>`);
  return rows.length === 0 ? "" : subhead(BLOCKS_COPY[lang].state.motorways) + pagedRows(lang, rows, '<ul class="statepage__roads">');
}

/** The long closures' block: nothing when there are none. */
export const longBlock = (lang: Lang, r: Asked<ListRead>, now: Date): string =>
  askedHtml(r, subhead(BLOCKS_COPY[lang].state.longHead) + failedP(BLOCKS_COPY[lang].state.sectionFailed), (a) => longHtml(lang, a, now));

function longHtml(lang: Lang, r: ListRead, now: Date): string {
  const t = BLOCKS_COPY[lang].state;
  const rows = longClosures(r, now).map((c) => {
    // the publisher's title on the German page; without one ViaFrei's own word, else the page's word for a closure
    const own = c.headline === null ? (c.own(lang) ?? (showsOriginal(lang) ? BLOCKS_COPY[lang].entries.kinds.closure : null)) : null;
    const published = showsOriginal(lang) && c.headline !== null ? `<span lang="de">${esc(c.headline)}</span>` : "";
    return rowHtml(lang, c, [own === null ? published : esc(own), esc(fill(t.since, { t: berlinWhen(lang, c.since, now) }))]);
  });
  return rows.length === 0 ? cutNote(lang, r) : `${subhead(t.longHead)}<ol class="statepage__long">${rows.join("")}</ol>${cutNote(lang, r)}`;
}

export function trafficCard(lang: Lang, code: string, reads: StateReads, now: Date): string {
  const t = BLOCKS_COPY[lang].state;
  const land = landName(lang, code);
  const state = landNowOf(reads.roads, now, [reads.jams]);
  const head = String(sectionHead({ id: "state-traffic-h", title: raw(esc(t.roads)), count: state.counts === null ? null : total(state.counts) }));
  const body =
    state.roads === null
      ? failedP(t.sectionFailed)
      : summaryHtml(lang, land, state, standText(lang, reads.roads, now)) +
        jamsBlock(lang, reads.jams, now) +
        timelineBlock(lang, reads.timeline, state) +
        roadsBlock(lang, state.roads) +
        weekBlock(lang, code, reads.week ?? null, now) +
        longBlock(lang, reads.long, now);
  // GSC 2026-12-21: the road pages were reached through the sitemap alone; the Land's part of the road hub
  // (`/road?land=<key>`, noindex, follow) is linked from its Land page whatever the read answered
  const roadHub = `<p><a href="${esc(`/${lang}/road?land=${code}`)}">${fillHtml(t.roadsAll, { land: nameHtml(land) })}</a></p>`;
  const tail = honestP(t.federal) + roadHub + methodP(fill(t.method, { km: STATE_LIMITS.gemeindeKm })) + foot(lang, reads.roads, roadFamilies(reads.roads));
  return `<section class="statepage__card" id="state-traffic">${head}${body}${tail}</section>`;
}

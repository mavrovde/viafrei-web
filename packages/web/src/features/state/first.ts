/** The first block of a Land page (`#page-first`): the lamp and the counted sentence with its time, the top items and one jump per section. */
import { esc, type JumpLink, jumpLinks, PAGE_HEAD_COPY, raw, statusLine, type TopItem, topItems } from "@viafrei/design";
import { berlinWhen } from "../../blocks/common.js";
import { BLOCKS_COPY, fill } from "../../blocks/copy.js";
import { isObj, objs } from "../../shared/json.js";
import { motorwayPath } from "../../site/motorways.js";
import type { Lang } from "../../site/pages.js";
import { countsText, type LandNow, landNowOf, total } from "./counts.js";
import { landName } from "../../shared/lands.js";
import { link, standText } from "./parts.js";
import type { StateReads } from "./read.js";
import { STATE_LIMITS, SWEEP } from "./rules.js";
import { longestJams, type Report, reportsOf } from "./situations.js";
import { topWarnings, warningCount, warningsOf } from "./warnings.js";

/** An item's key of the "since your last visit" marks: a report without its publisher's title is told by its id and start, never by a word many share; null (no mark) when it has neither. */
export function topKey(severity: string, s: Pick<Report, "id" | "since" | "headline" | "road">): string | null {
  const untitled = s.id === "" && s.since === null ? null : `${s.id}|${s.since?.toISOString() ?? ""}`;
  const name = s.headline ?? untitled;
  return name === null ? null : `${severity}|${s.road}|${name}`;
}

/** The first block's sentence: the counts in the Land, nothing on its roads, an old answer or none. */
export function firstSentence(lang: Lang, land: string, now: LandNow): string {
  const h = PAGE_HEAD_COPY[lang];
  if (!now.listing) return now.roads === null ? h.error : h.stale;
  const text = now.counts === null ? "" : countsText(lang, now.counts);
  if (text === "" && now.gap) return BLOCKS_COPY[lang].gap.note;
  return fill(BLOCKS_COPY[lang].state.firstLine, { land, counts: text === "" ? h.now.nothing : text });
}

/** The Autobahn GmbH's reports the block names: the closures in force, the longest jams, the first roadworks. */
export function topReports(reads: Pick<StateReads, "roads" | "jams">, now: Date): Readonly<Record<"closures" | "jams" | "roadworks", readonly Report[]>> {
  const own = reportsOf(reads.roads).filter((s) => s.family === SWEEP);
  return {
    closures: own.filter((x) => x.kind === "closure" && x.stands(now) === "in_force"),
    jams: longestJams(reads.jams),
    roadworks: own.filter((x) => x.kind === "roadworks").slice(0, STATE_LIMITS.topRoadworks),
  };
}

function jamItem(lang: Lang, j: Report, now: Date): TopItem {
  const h = PAGE_HEAD_COPY[lang];
  const minutes = j.delayMin === null || j.delayMin <= 0 ? null : j.delayMin;
  const delay = minutes === null ? "" : ` · ${esc(fill(BLOCKS_COPY[lang].state.delay, { min: Math.round(minutes) }))}`;
  const when = j.since === null ? null : raw(esc(fill(h.since, { t: berlinWhen(lang, j.since, now) })));
  return { severity: "jam", what: raw(esc(h.what.jam)), where: raw(link(motorwayPath(lang, j.road), j.road) + delay), when, key: topKey("jam", j), length: minutes };
}

function roadItems(lang: Lang, reads: StateReads, now: Date): readonly TopItem[] {
  const top = topReports(reads, now);
  const item = (severity: "closure" | "roadworks", s: Report): TopItem => ({ severity, what: raw(esc(PAGE_HEAD_COPY[lang].what[severity])), where: raw(link(motorwayPath(lang, s.road), s.road)), key: topKey(severity, s) });
  return [...top.closures.map((s) => item("closure", s)), ...top.jams.map((j) => jamItem(lang, j, now)), ...top.roadworks.map((s) => item("roadworks", s))];
}

export function stateFirstHtml(lang: Lang, code: string, reads: StateReads, now: Date): string {
  const t = BLOCKS_COPY[lang].state;
  const h = PAGE_HEAD_COPY[lang];
  const land = landNowOf(reads.roads, now);
  const warnings = reads.weather?.stale === false ? warningsOf(reads.weather) : null;
  const items: readonly TopItem[] = [
    ...(land.listing ? roadItems(lang, reads, now) : []),
    ...topWarnings(warnings ?? []).map((w): TopItem => ({ severity: "info", what: raw(esc(t.weather)), where: raw(esc(fill(t.weatherRow, { level: w.level, n: w.cells }))) })),
  ];
  const towns = isObj(reads.facts?.data) ? objs(reads.facts.data["cities"]).length : 0;
  const jumps: readonly JumpLink[] = [
    { target: "state-traffic", label: raw(esc(t.roads)), count: land.counts === null ? null : total(land.counts) },
    { target: "state-rail", label: raw(esc(t.rail)), count: null },
    { target: "state-weather", label: raw(esc(t.weather)), count: warningCount(reads.weather, warnings) },
    { target: "state-cities", label: raw(esc(t.cities)), count: towns },
    { target: "state-facts", label: raw(esc(t.facts)), count: null },
  ];
  const sentence = firstSentence(lang, landName(lang, code), land);
  const status = statusLine({ lamp: land.lamp, lampWord: raw(esc(h.lamp[land.lamp])), sentence: raw(esc(sentence)), stand: raw(esc(standText(lang, reads.roads, now))), id: "state-status" });
  return `<div class="pagefirst" id="page-first">${String(status)}${String(topItems(items, raw(esc(h.top))))}${String(jumpLinks(jumps, raw(esc(h.jumps))))}</div><!--/page-first-->`;
}

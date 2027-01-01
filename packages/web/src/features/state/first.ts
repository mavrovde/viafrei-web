/** The first block of a Land page (`#page-first`): the lamp and the counted sentence with its time, the top items and one jump per section. */
import { esc, type JumpLink, jumpLinks, PAGE_HEAD_COPY, raw, statusLine, type TopItem, topItems } from "@viafrei/design";
import { berlinWhen } from "../../blocks/common.js";
import { BLOCKS_COPY, fill } from "../../blocks/copy.js";
import { leadHtml, listSentence } from "../../blocks/lead.js";
import { saidOr } from "../../blocks/quiet.js";
import { TAGS } from "../../lib/dates.js";
import { numberFormat } from "../../lib/intl-formats.js";
import { SETTINGS } from "../../lib/settings.js";
import { nameHtml } from "../../shared/html.js";
import { isObj, objs } from "../../shared/json.js";
import { motorwayPath } from "../../site/motorways.js";
import type { Lang } from "../../site/pages.js";
import { type LandNow, landNowOf, total } from "./counts.js";
import { landName } from "../../shared/lands.js";
import { neighbourLinks, townLink, townsOf } from "./facts.js";
import { link, standText } from "./parts.js";
import type { StateReads } from "./read.js";
import { STATE_LIMITS, SWEEP } from "./rules.js";
import { byRoad, longestJams, type Report, reportsOf } from "./situations.js";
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
  const known = now.known(lang);
  // the note on a missing source is a sentence of its own, everything else is said of the Land
  const { note } = BLOCKS_COPY[lang].gap;
  const said = saidOr(lang, known, h.now.nothing);
  return said === note ? note : fill(BLOCKS_COPY[lang].state.firstLine, { land, counts: said });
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

/** The motorway, linked, and between which junctions, or else in or near which town. */
const whereOf = (lang: Lang, s: Report): string => [link(motorwayPath(lang, s.road), s.road), s.stretch === null ? s.town(lang) : nameHtml(s.stretch)].filter((x) => x !== "").join(" · ");
const sinceHtml = (lang: Lang, s: Report, now: Date): ReturnType<typeof raw> | null => (s.since === null || s.since > now ? null : raw(esc(fill(PAGE_HEAD_COPY[lang].since, { t: berlinWhen(lang, s.since, now) }))));

/** How many motorways each sentence of the lead names, those with the most first. */
const ROADS_NAMED = SETTINGS.leadRoads;
/** The lead: which motorways of the Land have the most closures, jams and roadworks now, then what stays on a quiet day: its largest towns and the Länder it borders. */
function landLeadHtml(lang: Lang, land: LandNow, facts: StateReads["facts"]): string {
  const known = isObj(facts?.data) ? facts.data : {};
  const roads = land.listing ? (land.roads ?? []) : [];
  const most = (kind: "closures" | "jams" | "roadworks"): readonly string[] =>
    roads.filter((r) => r[kind] > 0).sort((a, b) => b[kind] - a[kind] || byRoad(a.road, b.road)).map((r) => `${link(motorwayPath(lang, r.road), r.road)} (${esc(numberFormat(TAGS[lang]).format(r[kind]))})`);
  return leadHtml([listSentence(lang, "closures", most("closures"), ROADS_NAMED), listSentence(lang, "jams", most("jams"), ROADS_NAMED), listSentence(lang, "works", most("roadworks"), ROADS_NAMED), listSentence(lang, "cities", townsOf(known["cities"]).map((c) => townLink(lang, c)), SETTINGS.leadTowns), listSentence(lang, "landsBeside", neighbourLinks(lang, known["neighbours"]))]);
}

function jamItem(lang: Lang, j: Report, now: Date): TopItem {
  const h = PAGE_HEAD_COPY[lang];
  const minutes = j.delayMin === null || j.delayMin <= 0 ? null : j.delayMin;
  const delay = minutes === null ? "" : ` · ${esc(fill(BLOCKS_COPY[lang].state.delay, { min: Math.round(minutes) }))}`;
  return { severity: "jam", what: raw(esc(h.what.jam)), where: raw(whereOf(lang, j) + delay), when: sinceHtml(lang, j, now), key: topKey("jam", j), length: minutes };
}

function roadItems(lang: Lang, reads: StateReads, now: Date): readonly TopItem[] {
  const top = topReports(reads, now);
  const item = (severity: "closure" | "roadworks", s: Report): TopItem => ({ severity, what: raw(esc(PAGE_HEAD_COPY[lang].what[severity])), where: raw(whereOf(lang, s)), when: sinceHtml(lang, s, now), key: topKey(severity, s) });
  return [...top.closures.map((s) => item("closure", s)), ...top.jams.map((j) => jamItem(lang, j, now)), ...top.roadworks.map((s) => item("roadworks", s))];
}

export function stateFirstHtml(lang: Lang, code: string, reads: StateReads, now: Date): string {
  const t = BLOCKS_COPY[lang].state;
  const h = PAGE_HEAD_COPY[lang];
  const land = landNowOf(reads.roads, now, [reads.jams]);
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
  return `<div class="pagefirst" id="page-first">${String(status)}${String(topItems(items, raw(esc(h.top))))}${landLeadHtml(lang, land, reads.facts)}${String(jumpLinks(jumps, raw(esc(h.jumps))))}</div><!--/page-first-->`;
}

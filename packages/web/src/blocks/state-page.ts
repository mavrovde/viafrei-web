/**
 * A Land page and the index of the sixteen from the API (viafrei-web#13), written in the
 * main app's Land fragment contract (`renderStatePage` / `renderStateIndex` in its digest) so `StatePage.astro` and
 * `StatesPage.astro` render them unchanged: the root carries the head (`data-title`, `data-description`, `data-land`,
 * `data-land-name`, `data-lastmod`, read and stripped by `stateHeadOf`), the first block (`#page-first`, lifted by
 * `liftPlaceFirst`: the lamp, the counted sentence, the top items, the jumps), the lead, then the cards in the main
 * app's order — roads, rail and public transport, weather, charging/parking/lorries, fuel (a plain link), towns, facts.
 *
 * The reads, each by the Land's code (01 to 16):
 *   - `listStateRoadConditions` on the Land's motorways: the lamp, the Stand and the situations; its `roads`
 *     (the Autobahn GmbH situations by road and kind) gives the counts. The page stands or falls with this read.
 *   - the same, jams only: the longest jams.
 *   - the same, closures in force for more than a day (`min_age_h=24`, "Land long closures"): the oldest
 *     five, the main app's "Full closures for more than a day".
 *   - `getNationalSummary`: the Land's regional punctuality and its kreisfreie Städte (their links
 *     `AreaPunctuality.slug`).
 *   - `listStateServiceAlerts`, `listStateWeatherWarnings`.
 *   - `getStateFacts`: the area, the capitals, the neighbours and the largest towns with their lamps.
 * A read that fails says so in its card; nothing is guessed. No fuel figure is read or written (MF1): the fuel card is
 * a plain link to the fuel page.
 */
import { limitsUnsaidHtml } from "./work-facts.js";
import { pagedRows } from "../lib/card-rows.js";
import { esc, jumpLinks, landNameOf, PAGE_HEAD_COPY, raw, sectionHead, statusLamp, statusLine, topItems, type JumpLink, type StatusLamp, type TopItem } from "@viafrei/design";
import type { ApiCache } from "../api/cache.js";
import { standOf as answerStand, type Attribution } from "../home/germany-now.js";
import { TAGS } from "../lib/dates.js";
import { numberFormat } from "../lib/intl-formats.js";
import { motorwayPath } from "../site/motorways.js";
import { pathFor, type Lang } from "../site/pages.js";
import { isPlaceSlug, placePath } from "../site/places.js";
import { STATES, statePath } from "../site/states.js";
import { atOf, berlinWhen, contextOf, creditsOf, lacksSources, oldWarningsOf, readBlock, sourcesFoot, lampOn, staleHtml, staleSourcesHtml, type BlockRead, readAt } from "./common.js";
import { BLOCKS_COPY, fill } from "./copy.js";
import { stateHead } from "./heads.js";
import { eventHtml } from "./weather-words.js";
import { entryHtml, familiesOfSituation, headlinedOf, lampedNow, ownHeadline, phaseOf, publishedHeadline, type RowNow, rowNow, sourcesOfSituation, type Situation } from "./entry.js";
import { mapLink } from "./map-app.js";
import { timelineHtml } from "./motorway-page.js";
import { LIVE_MAP_READ_MS, STATE_LIVE_MAP_ID, liveMapHtml, readLiveMapWithin, type LiveMapReads } from "./live-map.js";
import { extentOf, mapCard, stateFrame, stateIndexMapHtml, type IndexLand } from "./state-map.js";
import { distanceText } from "./place-fuel.js";
import { AFFECTED_PATH, stationChips, stationTopRows } from "./station-top.js";
import { isStationSlug, stationPath } from "../site/stations.js";
import { showsOriginal } from "../i18n/original.js";

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const str = (v: unknown): string | null => (typeof v === "string" && v.trim() !== "" ? v.trim() : null);
const num = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? v : null);
const arr = (v: unknown): readonly unknown[] => (Array.isArray(v) ? v : []);

/** The main app's figures: the jams and alerts a Land page lists, the towns its rail section names and the fewest trips one needs. */
export const STATE_LIMITS = { long: 5, longAgeH: 24, situations: 100, jams: 5, alerts: 5, railCities: 5, railMinTrips: 20, topRoadworks: 5, topWarnings: 2, gemeindeKm: 20, week: 5, weekDays: 7, stations: 5, affected: 50 } as const;
/** The Autobahn GmbH's short-term plans (AkD): a plan, said "geplant", never "läuft". */
const AKD_FAMILY = "roadworks_akd";

/** A Land's official code from its slug (the sixteen are in AGS order); null for no Land. */
export function stateCodeOf(slug: string): string | null {
  const i = STATES.findIndex((s) => s.slug === slug);
  return i < 0 ? null : String(i + 1).padStart(2, "0");
}

const landName = (lang: Lang, code: string): string => landNameOf(lang, code) ?? code;

/** The API's lamp as the page's: yellow is amber; anything else unknown. */
export function lampOf(v: unknown): StatusLamp {
  if (v === "red" || v === "amber" || v === "green") return v;
  return v === "yellow" ? "amber" : "unknown";
}

export type KindCounts = { readonly closures: number; readonly jams: number; readonly warnings: number; readonly roadworks: number };
type RoadCounts = KindCounts & { readonly road: string };
const KINDS = ["closures", "jams", "warnings", "roadworks"] as const;
const total = (c: KindCounts): number => c.closures + c.jams + c.warnings + c.roadworks;

function countsOf(v: unknown): KindCounts | null {
  if (!isObj(v)) return null;
  const n = KINDS.map((k) => num(v[k]));
  return n.every((x): x is number => x !== null && x >= 0) ? { closures: n[0] ?? 0, jams: n[1] ?? 0, warnings: n[2] ?? 0, roadworks: n[3] ?? 0 } : null;
}

/** The `roads` of a Land's answer; null when the answer does not carry it (an answer recorded before group 1). */
export function roadsOf(data: unknown): readonly RoadCounts[] | null {
  if (!isObj(data) || !Array.isArray(data["roads"])) return null;
  return data["roads"].flatMap((r) => {
    const c = countsOf(r);
    const road = isObj(r) ? str(r["road"]) : null;
    return c === null || road === null ? [] : [{ road, ...c }];
  });
}

/** The Land's counts: the sum of its roads. */
export function landCountsOf(roads: readonly RoadCounts[]): KindCounts {
  return roads.reduce<KindCounts>((a, r) => ({ closures: a.closures + r.closures, jams: a.jams + r.jams, warnings: a.warnings + r.warnings, roadworks: a.roadworks + r.roadworks }), { closures: 0, jams: 0, warnings: 0, roadworks: 0 });
}

/** The main app's `stateCountsText`: "Vollsperrungen: 1, Staus: 2", zeros left out; empty when nothing is in force. */
export function countsText(lang: Lang, c: KindCounts): string {
  const t = BLOCKS_COPY[lang].state;
  const nf = numberFormat(TAGS[lang], {});
  return KINDS.filter((k) => c[k] > 0)
    .map((k) => fill(t[k], { n: nf.format(c[k]) }))
    .join(", ");
}

/** A template with some slots filled by markup: the text escaped, the slots as given. */
function fillHtml(template: string, slots: Readonly<Record<string, string>>): string {
  return template
    .split(/(\{\w+\})/u)
    .map((part) => {
      const m = /^\{(\w+)\}$/u.exec(part);
      return m?.[1] !== undefined && m[1] in slots ? (slots[m[1]] ?? "") : esc(part);
    })
    .join("");
}

const nameSpan = (s: string): string => `<span translate="no">${esc(s)}</span>`;
const link = (href: string, text: string): string => `<a href="${esc(href)}" translate="no">${esc(text)}</a>`;

/** The credit lines of the families a card shows, from its answer's attribution, each text once. */
function foot(lang: Lang, r: BlockRead, families: ReadonlySet<string> | null): string {
  const list: Attribution[] = [];
  for (const a of r.meta.attribution) if ((families === null || families.has(a.family)) && !list.some((x) => x.text === a.text)) list.push(a);
  return list.length === 0 ? "" : `${staleSourcesHtml(lang, r, list)}<footer class="statepage__src">${sourcesFoot(lang, creditsOf(contextOf(lang, r), list))}</footer>`;
}

/** The sources of a Land's facts: the two registers they have come from so far; where the answer credits another in their place, every line of it. */
const FACT_REGISTERS = ["bkg_gvisys", "destatis_gv"] as const;
const factFamilies = (r: BlockRead): ReadonlySet<string> | null => (FACT_REGISTERS.every((f) => r.meta.attribution.some((a) => a.family === f)) ? new Set(FACT_REGISTERS) : null);
const AUTOBAHN = new Set(["autobahn", "bkg_gvisys"]);
/** The sources of a Land's road figures: the motorways' sweep, the districts' register, and every source of a report the answer lists. */
const roadFamilies = (r: BlockRead): ReadonlySet<string> => new Set([...AUTOBAHN, ...situationsOf(r).map((x) => x.family)]);

/** One situation of the answer, read for the page. */
type Sit = { readonly id: string; readonly kind: string; readonly road: string; readonly family: string; readonly headline: string | null; /** ViaFrei's own word where the publisher gave no headline, by the page's language. */ readonly own: (lang: Lang) => string | null; readonly subtitle: string | null; readonly lengthM: number | null; readonly delayMin: number | null; readonly since: Date | null; /** Whether it is in force (`rowNow`). */ readonly stands: (now: Date) => RowNow; readonly lat: number | null; readonly lon: number | null };

function situationsOf(r: BlockRead | null): readonly Sit[] {
  if (r === null || !isObj(r.data)) return [];
  return arr(r.data["situations"]).flatMap((x) => {
    if (!isObj(x)) return [];
    const road = str(x["road"]);
    const kind = str(x["kind"]);
    if (road === null || kind === null) return [];
    const said = headlinedOf(x, kind);
    // the words of a phase are true from its own start: a closure of a phase that has not begun, or is over, is none in force
    const phase = phaseOf(x);
    const from = phase === null ? Date.parse(str(isObj(x["validity"]) ? x["validity"]["from"] : null) ?? "") : (phase.from?.getTime() ?? Number.NaN);
    const stands = (now: Date): RowNow => rowNow(x, now);
    const at = isObj(x["location"]) ? x["location"] : {};
    return [{ id: str(x["id"]) ?? "", kind, road, family: str(x["sourceFamily"]) ?? "", headline: str(publishedHeadline(said)), own: (lang) => ownHeadline(lang, said), subtitle: str(x["subtitle"]), lengthM: num(x["lengthM"]), delayMin: num(x["delayMin"]), since: Number.isNaN(from) ? null : new Date(from), stands, lat: num(at["lat"]), lon: num(at["lon"]) }];
  });
}

/** The Autobahn GmbH's jams of the jams read, longest first (the main app's "longest jams"). */
export function longestJams(r: BlockRead | null): readonly Sit[] {
  return situationsOf(r)
    .filter((s) => s.kind === "jam" && s.family === "autobahn")
    .sort((a, b) => (b.lengthM ?? -1) - (a.lengthM ?? -1) || (b.delayMin ?? -1) - (a.delayMin ?? -1) || a.road.localeCompare(b.road, "de", { numeric: true }))
    .slice(0, STATE_LIMITS.jams);
}

/**
 * The Land's full closures in force for more than a day, the oldest first, then by road and id, five shown (the main
 * app's `stateLongClosuresOf`). The API keeps the closures in force for at least a day (`min_age_h`); the site judges
 * the start again with its own clock, so a kept answer never shows a closure younger than a day.
 */
export function longClosures(r: BlockRead | null, now: Date): readonly Sit[] {
  const before = now.getTime() - STATE_LIMITS.longAgeH * 3_600_000;
  return situationsOf(r)
    .filter((s) => s.kind === "closure" && s.since !== null && s.since.getTime() <= before && s.stands(now) === "in_force")
    .sort((a, b) => a.since!.getTime() - b.since!.getTime() || a.road.localeCompare(b.road, "de", { numeric: true }) || a.id.localeCompare(b.id))
    .slice(0, STATE_LIMITS.long);
}

/** The long closures' block: nothing when there are none or the read failed (the main app's `longBlock` says nothing either). */
export function longBlock(lang: Lang, r: BlockRead | null, now: Date): string {
  const rows = longClosures(r, now);
  if (rows.length === 0) return "";
  const t = BLOCKS_COPY[lang].state;
  const items = rows.map((c) => {
    // the publisher's title on the German page; without one ViaFrei's own word, else the page's word for a closure
    const own = c.headline === null ? (c.own(lang) ?? (showsOriginal(lang) ? BLOCKS_COPY[lang].entries.kinds.closure : null)) : null;
    const words = own !== null ? ` · ${esc(own)}` : showsOriginal(lang) && c.headline !== null ? ` · <span lang="de">${esc(c.headline)}</span>` : "";
    const map = mapLink(lang, c.lat, c.lon);
    const mapPart = map === "" ? "" : ` · ${map}`;
    return `<li>${link(motorwayPath(lang, c.road), c.road)}${words} · ${esc(fill(t.since, { t: berlinWhen(lang, c.since!, now) }))}${mapPart}</li>`;
  });
  return `<h3>${esc(t.longHead)}</h3><ol class="statepage__long">${items.join("")}</ol>`;
}

/** Every read a Land page makes; null for a read that failed with nothing kept. */
export type StateReads = {
  readonly roads: BlockRead;
  readonly jams: BlockRead | null;
  readonly national: BlockRead | null;
  readonly alerts: BlockRead | null;
  readonly weather: BlockRead | null;
  readonly facts: BlockRead | null;
  /** The Land's motorway roadworks that begin in the next seven days (`horizon_days=7&starting=true`: each by its next window). */
  readonly week?: BlockRead | null;
  /** The Land's stations ranked by what affects them now (`listAffectedStations` with `state`, its most). */
  readonly stations?: BlockRead | null;
  /** Every motorway with the Länder it runs through (`listMotorways`, the motorway index's read): the map's links. */
  readonly motorways?: BlockRead | null;
  /** The Land's motorway closures in force for at least a day (`min_age_h`). */
  readonly long?: BlockRead | null;
  /** Today's jams placed in the Land, hour by hour (`getStateTimeline`). */
  readonly timeline?: BlockRead | null;
  /** viafrei-web#97: the live map's reads, when they answered within the page's budget for its map (`LIVE_MAP_READ_MS`). */
  readonly live?: LiveMapReads | null;
};

type Warn = { readonly event: string | null; readonly level: number; readonly cells: number };
function warningsOf(r: BlockRead | null): readonly Warn[] | null {
  if (r === null || !isObj(r.data) || !Array.isArray(r.data["events"])) return null;
  return r.data["events"].flatMap((e) => {
    if (!isObj(e)) return [];
    const level = num(e["level"]);
    const cells = num(e["cells"]);
    return level === null || cells === null ? [] : [{ event: str(e["event"]), level, cells }];
  });
}

/** When an answer stands: its freshest delivering source's instant (`answerStand`), else the time it was written at. */
const whenOf = (lang: Lang, r: BlockRead, now: Date): string => {
  const s = answerStand(r.meta);
  return berlinWhen(lang, s === null ? atOf(r) : new Date(s.at), now);
};
const standOf = (lang: Lang, r: BlockRead, now: Date): string => fill(BLOCKS_COPY[lang].state.stand, { t: whenOf(lang, r, now) });

/** An item's key of the "since your last visit" marks: a report without its publisher's title is told by its id and start, never by a word many share; null (no mark) when it has neither. */
function topKey(severity: string, s: Sit): string | null {
  const untitled = s.id === "" && s.since === null ? null : `${s.id}|${s.since?.toISOString() ?? ""}`;
  const name = s.headline ?? untitled;
  return name === null ? null : `${severity}|${s.road}|${name}`;
}

/** The top items of the roads: the Autobahn closures, the longest jams with their delay, the first roadworks. */
function roadTopItems(lang: Lang, reads: StateReads, now: Date): TopItem[] {
  const t = BLOCKS_COPY[lang].state;
  const h = PAGE_HEAD_COPY[lang];
  const items: TopItem[] = [];
  const sits = situationsOf(reads.roads).filter((s) => s.family === "autobahn");
  for (const s of sits.filter((x) => x.kind === "closure" && x.stands(now) === "in_force")) items.push({ severity: "closure", what: raw(esc(h.what.closure)), where: raw(link(motorwayPath(lang, s.road), s.road)), key: topKey("closure", s) });
  for (const j of longestJams(reads.jams)) {
    const minutes = j.delayMin === null || j.delayMin <= 0 ? null : j.delayMin;
    const delay = minutes === null ? "" : ` · ${esc(fill(t.delay, { min: Math.round(minutes) }))}`;
    items.push({ severity: "jam", what: raw(esc(h.what.jam)), where: raw(link(motorwayPath(lang, j.road), j.road) + delay), when: j.since === null ? null : raw(esc(fill(h.since, { t: berlinWhen(lang, j.since, now) }))), key: topKey("jam", j), length: minutes });
  }
  for (const s of sits.filter((x) => x.kind === "roadworks").slice(0, STATE_LIMITS.topRoadworks)) items.push({ severity: "roadworks", what: raw(esc(h.what.roadworks)), where: raw(link(motorwayPath(lang, s.road), s.road)), key: topKey("roadworks", s) });
  return items;
}

/** The first block's sentence: the counts in the Land, nothing on its roads, an old answer or none. */
function firstSentence(lang: Lang, land: string, roads: unknown, counts: ReturnType<typeof landCountsOf> | null, listing: boolean, gap: boolean): string {
  const h = PAGE_HEAD_COPY[lang];
  if (!listing) return roads === null ? h.error : h.stale;
  const text = counts === null ? "" : countsText(lang, counts);
  if (text === "" && gap) return BLOCKS_COPY[lang].gap.note;
  return fill(BLOCKS_COPY[lang].state.firstLine, { land, counts: text === "" ? h.now.nothing : text });
}

/** The first block: the Land's lamp and counted sentence with its Stand, the top items and one jump chip per section. */
export function stateFirstHtml(lang: Lang, code: string, reads: StateReads, now: Date): string {
  const t = BLOCKS_COPY[lang].state;
  const h = PAGE_HEAD_COPY[lang];
  const land = landName(lang, code);
  const data = lampedNow(reads.roads.data, now, readAt(reads.roads));
  const roads = roadsOf(data);
  const listing = roads !== null && !reads.roads.stale;
  const counts = roads === null ? null : landCountsOf(roads);
  const lamp: StatusLamp = listing && isObj(data) ? lampOf(data["lamp"]) : "unknown";
  const sentence = firstSentence(lang, land, roads, counts, listing, lacksSources(reads.roads));
  const items: TopItem[] = listing ? roadTopItems(lang, reads, now) : [];
  const warns = reads.weather?.stale === false ? warningsOf(reads.weather) : null;
  for (const w of [...(warns ?? [])].filter((x) => x.level >= 2).sort((a, b) => b.level - a.level).slice(0, STATE_LIMITS.topWarnings)) items.push({ severity: "info", what: raw(esc(t.weather)), where: raw(esc(fill(t.weatherRow, { level: w.level, n: w.cells }))) });
  const cities = isObj(reads.facts?.data) ? arr(reads.facts.data["cities"]).filter(isObj).length : 0;
  const jumps: JumpLink[] = [
    { target: "state-traffic", label: raw(esc(t.roads)), count: counts === null ? null : total(counts) },
    { target: "state-rail", label: raw(esc(t.rail)), count: null },
    { target: "state-weather", label: raw(esc(t.weather)), count: warns === null || (warns.length === 0 && reads.weather !== null && oldWarningsOf(reads.weather) !== null) ? null : warns.length },
    { target: "state-cities", label: raw(esc(t.cities)), count: cities },
    { target: "state-facts", label: raw(esc(t.facts)), count: null },
  ];
  return (
    `<div class="pagefirst" id="page-first">` +
    String(statusLine({ lamp, lampWord: raw(esc(h.lamp[lamp])), sentence: raw(esc(sentence)), stand: raw(esc(standOf(lang, reads.roads, now))), id: "state-status" })) +
    String(topItems(items, raw(esc(h.top)))) +
    String(jumpLinks(jumps, raw(esc(h.jumps)))) +
    `</div><!--/page-first-->`
  );
}

/** Today's strip of the Land's jams, with the rule that placed them; nothing when the read failed or no hour was observed. */
function timelineBlock(lang: Lang, r: BlockRead | null): string {
  const strip = r === null ? "" : timelineHtml(lang, r.data, "st-tl");
  return strip === "" ? "" : `${strip}<p class="statepage__method">${esc(BLOCKS_COPY[lang].state.timelineNote)}</p>`;
}

/**
 * The map: the Land framed by the facts answer's extent. viafrei-web#97: with the live map's reads in time, THE live map
 * cropped to that frame (the main app's `stateMapHtml` with its live data); otherwise, or when no motorway is in the
 * frame, the base map with a dot per motorway item with a position. None without the extent.
 */
function stateMapCard(lang: Lang, code: string, reads: StateReads): string {
  const extent = extentOf(reads.facts?.data);
  if (extent !== null && reads.live !== undefined && reads.live !== null) {
    const title = `${landName(lang, code)}: ${BLOCKS_COPY[lang].lmap.mapTitle}`;
    const fig = liveMapHtml(lang, reads.live, { id: STATE_LIVE_MAP_ID, frame: stateFrame(extent), title, heading: false });
    if (fig !== "") return `<section class="statepage__card" id="state-map"><h2>${esc(PAGE_HEAD_COPY[lang].map)}</h2>${fig}${mapRoads(lang, code, reads.motorways ?? null)}</section>`;
  }
  const points = situationsOf(reads.roads).flatMap((s) => (s.lat === null || s.lon === null ? [] : [{ kind: s.kind, lat: s.lat, lon: s.lon }]));
  return mapCard(lang, landName(lang, code), extentOf(reads.facts?.data), points, foot(lang, reads.roads, roadFamilies(reads.roads)), mapRoads(lang, code, reads.motorways ?? null));
}

/**
 * viafrei-web#100: the Land's motorways under the map, each a link to its page, in road order: every motorway the
 * register says runs through the Land (`states`), credited with the rows' families (every family when a row names
 * none). Nothing when the read failed or names none; the map stands without it.
 */
export function mapRoads(lang: Lang, code: string, r: BlockRead | null): string {
  if (r === null || !Array.isArray(r.data)) return "";
  const rows = r.data.flatMap((x) => {
    if (!isObj(x)) return [];
    const road = str(x["road"]);
    return road !== null && arr(x["states"]).includes(code) ? [{ road, family: str(x["sourceFamily"]) }] : [];
  });
  if (rows.length === 0) return "";
  rows.sort((a, b) => a.road.localeCompare(b.road, "de", { numeric: true }));
  const t = BLOCKS_COPY[lang].state;
  const items = rows.map((x) => `<li>${link(motorwayPath(lang, x.road), x.road)}</li>`).join("");
  return `<h3>${fillHtml(t.mapRoads, { land: nameSpan(landName(lang, code)) })}</h3><ul class="statepage__maproads">${items}</ul>${foot(lang, r, rows.some((x) => x.family === null) ? null : new Set(rows.map((x) => x.family ?? "")))}`;
}

/** Roads: the counts with their Stand, the longest jams, the motorways with reports, the method and the credits. */
export function trafficCard(lang: Lang, code: string, reads: StateReads, now: Date): string {
  const t = BLOCKS_COPY[lang].state;
  const land = landName(lang, code);
  const roads = roadsOf(lampedNow(reads.roads.data, now, readAt(reads.roads)));
  const counts = roads === null ? null : landCountsOf(roads);
  const head = `<section class="statepage__card" id="state-traffic">${String(sectionHead({ id: "state-traffic-h", title: raw(esc(t.roads)), count: counts === null ? null : total(counts) }))}`;
  // GSC 2026-12-21: the road pages were reached through the sitemap alone; the Land's part of the road hub
  // (`/road?land=<key>`, noindex, follow) is linked from its Land page whatever the read answered
  const roadHub = `<p><a href="${esc(`/${lang}/road?land=${code}`)}">${fillHtml(t.roadsAll, { land: nameSpan(land) })}</a></p>`;
  const tail = `<p class="statepage__honest">${esc(t.federal)}</p>${roadHub}<p class="statepage__method">${esc(fill(t.method, { km: STATE_LIMITS.gemeindeKm }))}</p>${foot(lang, reads.roads, roadFamilies(reads.roads))}</section>`;
  if (roads === null || counts === null) return `${head}<p class="statepage__failed">${esc(t.sectionFailed)}</p>${tail}`;
  const stand = `<span class="statepage__stand">${esc(standOf(lang, reads.roads, now))}</span>`;
  const ct = countsText(lang, counts);
  const gap = lacksSources(reads.roads);
  const summary = ct === "" ? `<p class="statepage__none">${gap ? esc(BLOCKS_COPY[lang].gap.note) : fillHtml(t.nothing, { land: nameSpan(land) })} ${stand}</p>` : `<p class="statepage__counts">${esc(ct)} · ${stand}</p>${gap ? `<p class="statepage__honest">${esc(BLOCKS_COPY[lang].gap.note)}</p>` : ""}`;
  const jamRows = longestJams(reads.jams).map((j) => {
    const words = showsOriginal(lang) ? [j.headline, j.subtitle].filter((x): x is string => x !== null).map((x) => `<span lang="de">${esc(x)}</span>`) : [];
    const facts = [
      ...(j.lengthM === null ? [] : [esc(distanceText(lang, j.lengthM))]),
      ...(j.delayMin === null || j.delayMin <= 0 ? [] : [esc(fill(t.delay, { min: Math.round(j.delayMin) }))]),
      ...(j.since === null ? [] : [esc(fill(t.since, { t: berlinWhen(lang, j.since, now) }))]),
    ];
    const map = mapLink(lang, j.lat, j.lon);
    const parts = [...words, ...facts, ...(map === "" ? [] : [map])].map((x) => ` · ${x}`).join("");
    return `<li>${link(motorwayPath(lang, j.road), j.road)}${parts}</li>`;
  });
  let jams = "";
  if (reads.jams === null) jams = `<h3>${esc(t.longestJams)}</h3><p class="statepage__failed">${esc(t.sectionFailed)}</p>`;
  else if (jamRows.length > 0) jams = `<h3>${esc(t.longestJams)}</h3><ol class="statepage__jams">${jamRows.join("")}</ol>`;
  const listed = roads.filter((r) => total(r) > 0).sort((a, b) => b.closures - a.closures || b.jams - a.jams || total(b) - total(a) || a.road.localeCompare(b.road, "de", { numeric: true }));
  const roadItems = listed.map((r) => `<li>${link(motorwayPath(lang, r.road), r.road)} · ${esc(countsText(lang, r))}</li>`);
  const list = listed.length === 0 ? "" : `<h3>${esc(t.motorways)}</h3>${pagedRows(lang, roadItems, '<ul class="statepage__roads">')}`;
  return `${head}${summary}${jams}${timelineBlock(lang, reads.timeline ?? null)}${list}${weekBlock(lang, code, reads.week ?? null, now)}${longBlock(lang, reads.long ?? null, now)}${tail}`;
}

/**
 * The main app's week block: the Land's motorway roadworks that begin after now and within seven days, the
 * earliest first, every one (the first five open, the rest in a fold); each the shared entry (its start in the
 * entry's own words); the AkD plans' note under a list that holds one. A read that
 * failed says so; none says none.
 */
export function weekBlock(lang: Lang, code: string, r: BlockRead | null, now: Date): string {
  const t = BLOCKS_COPY[lang].state;
  const head = `<h3>${esc(t.weekHead)}</h3>`;
  if (r === null || !isObj(r.data) || !Array.isArray(r.data["situations"])) return `${head}<p class="statepage__failed">${esc(t.sectionFailed)}</p>`;
  const until = now.getTime() + STATE_LIMITS.weekDays * 86_400_000;
  const starts = (x: Situation): number => Date.parse(x.validity.from);
  const mine = (r.data["situations"].filter(isObj) as unknown as readonly Situation[])
    .filter((x) => x.kind === "roadworks" && isObj(x.validity) && starts(x) > now.getTime() && starts(x) <= until)
    .sort((a, b) => starts(a) - starts(b) || roadOf(a).localeCompare(roadOf(b), "de", { numeric: true }) || a.id.localeCompare(b.id));
  if (mine.length === 0) return `${head}<p class="statepage__none">${fillHtml(t.weekNone, { land: nameSpan(landName(lang, code)) })}</p>`;
  // every planned works is listed (2026-12-15: five, the rest only counted): the first five open, the rest in a fold
  const shown = mine;
  const rows = shown.map((x) => {
    const road = roadOf(x);
    const shield = road === "" ? "" : `${link(motorwayPath(lang, road), road)} `;
    return `<li>${shield}${entryHtml(lang, { situation: x, sources: sourcesOfSituation(r.meta.attribution, x) }, now)}</li>`;
  });
  const open = rows.slice(0, STATE_LIMITS.week);
  const rest = rows.slice(STATE_LIMITS.week);
  const list = `<ul class="statepage__week">${open.join("")}</ul>${rest.length === 0 ? "" : `<details class="pcard__more statepage__more"><summary class="pcard__moresum">${esc(fill(BLOCKS_COPY[lang].mw.cards.showAll, { n: rows.length }))}</summary><ul class="statepage__week">${rest.join("")}</ul></details>`}`;
  const note = shown.some((x) => x.sourceFamily === AKD_FAMILY) ? `<p class="statepage__method">${esc(t.akd.note)}</p>` : "";
  return `${head}${list}${limitsUnsaidHtml(lang, shown)}${note}${foot(lang, r, new Set(shown.flatMap(familiesOfSituation)))}`;
}
const roadOf = (x: Situation): string => {
  const road = (x as unknown as { road?: unknown }).road;
  return typeof road === "string" ? road : "";
};

/**
 * The main app's stations block: the Land's stations most affected now — cancelled and late departures of the
 * next hour, alerts, lifts out — ranked within the Land (the read's `state`; each row's district checked again), five
 * shown, each a link to its page with the home block's chips, credited with the families of the rows shown
 * (viafrei-web#100). A read that failed says so; none says none.
 */
export function stationsBlock(lang: Lang, code: string, r: BlockRead | null): string {
  const t = BLOCKS_COPY[lang].state;
  const head = `<h3>${esc(t.stationsHead)}</h3>`;
  // GSC 2026-12-21: the station pages were reached through the sitemap alone ("URL is unknown"); the Land's whole
  // station list (`/station?land=<key>`, noindex, follow) is linked from its Land page whatever the read answered
  const all = `<p><a href="${esc(`${pathFor("stations", lang)}?land=${code}`)}">${fillHtml(t.stationsAll, { land: nameSpan(landName(lang, code)) })}</a></p>`;
  if (r === null || !Array.isArray(r.data)) return `${head}<p class="statepage__failed">${esc(t.sectionFailed)}</p>${all}`;
  const inLand = r.data.filter((x): x is Record<string, unknown> => isObj(x) && (str(x["districtCode"]) ?? "").startsWith(code));
  const shown = inLand
    .flatMap((x) => stationTopRows([x]).map((row) => ({ row, families: Array.isArray(x["families"]) ? x["families"].flatMap((f) => (typeof f === "string" ? [f] : [])) : null })))
    .filter((x) => x.row.cancelled + x.row.late > 0)
    .slice(0, STATE_LIMITS.stations);
  const rows = shown.map((x) => x.row);
  // A row that names no families (an answer before the field) credits every family of the answer: never fewer. The
  // "none" answer is read from every family's figures, so it credits them all.
  const families = shown.some((x) => x.families === null) ? null : new Set(shown.flatMap((x) => x.families ?? []));
  if (rows.length === 0) return `${head}<p class="statepage__none">${fillHtml(t.stationsNone, { land: nameSpan(landName(lang, code)) })}</p>${all}${foot(lang, r, null)}`;
  const li = rows.map((x) => {
    const name = `<span class="sttop__n" translate="no">${esc(x.name)}</span><span class="sttop__c">${stationChips(lang, x)}</span>`;
    const entry = x.slug !== null && isStationSlug(x.slug) ? `<a class="sttop" href="${esc(stationPath(lang, x.slug))}">${name}</a>` : `<span class="sttop">${name}</span>`;
    return `<li>${entry}</li>`;
  });
  return `${head}<ol class="statepage__stations">${li.join("")}</ol>${all}${foot(lang, r, families)}`;
}

const pct = (late: number, trips: number): number => (trips > 0 ? Math.round((late / trips) * 100) : 0);

type Punct = { readonly level: string; readonly code: string; readonly name: string | null; readonly trips: number; readonly late: number; readonly family: string; readonly slug: string | null };
function punctualityOf(r: BlockRead | null): readonly Punct[] | null {
  if (r === null || !isObj(r.data) || !Array.isArray(r.data["punctuality"])) return null;
  return r.data["punctuality"].flatMap((p) => {
    if (!isObj(p)) return [];
    const level = str(p["level"]);
    const code = str(p["code"]);
    const trips = num(p["trips"]);
    return level === null || code === null || trips === null ? [] : [{ level, code, name: str(p["name"]), trips, late: num(p["late"]) ?? 0, family: str(p["sourceFamily"]) ?? "", slug: str(p["slug"]) }];
  });
}

/** The alerts that name a stop in the Land: the publisher's words on the German page, the lines, the end; the rest counted. */
function alertsBlock(lang: Lang, code: string, r: BlockRead | null, now: Date): string {
  const t = BLOCKS_COPY[lang].state;
  const head = `<h3>${esc(t.alertsHead)}</h3>`;
  if (r === null || !isObj(r.data) || !Array.isArray(r.data["alerts"])) return `${head}<p class="statepage__failed">${esc(t.sectionFailed)}</p>`;
  const all = r.data["alerts"].filter(isObj);
  if (all.length === 0) return `${head}<p class="statepage__none">${fillHtml(t.alertsNone, { land: nameSpan(landName(lang, code)) })}</p>`;
  const shown = all.slice(0, STATE_LIMITS.alerts);
  const item = (x: Record<string, unknown>): string => {
    const lines = arr(x["lines"]).filter((l): l is string => typeof l === "string").slice(0, 6);
    const lineHtml = lines.length === 0 ? "" : fillHtml(t.alert.alertLines, { lines: lines.map((l) => `<span translate="no">${esc(l)}</span>`).join(", ") });
    const until = Date.parse(str(x["until"]) ?? "");
    const untilHtml = Number.isNaN(until) ? "" : esc(fill(t.alert.alertUntil, { t: berlinWhen(lang, new Date(until), now) }));
    const words = showsOriginal(lang) ? `<span lang="de">${esc(str(x["header"]) ?? "")}</span>` : `<strong>${esc(t.alert.alert)}</strong>`;
    return `<li>${[words, lineHtml, untilHtml].filter((f) => f !== "").join(" · ")}</li>`;
  };
  const totalN = num(r.data["total"]) ?? all.length;
  const more = totalN > shown.length ? `<p class="statepage__more">${esc(fill(t.alert.alertsMore, { n: totalN - shown.length }))}</p>` : "";
  const german = showsOriginal(lang) || t.alert.germanOnly === "" ? "" : `<p class="statepage__method">${esc(t.alert.germanOnly)}</p>`;
  const families = new Set(shown.flatMap((x) => arr(x["sourceFamilies"]).filter((f): f is string => typeof f === "string")));
  return `${head}<ul class="statepage__alerts">${shown.map(item).join("")}</ul>${more}${german}${foot(lang, r, families)}`;
}

/** Rail and public transport: the Land's punctuality, its most-late kreisfreie Städte, then the alerts. */
export function railCard(lang: Lang, code: string, reads: StateReads, now: Date): string {
  const t = BLOCKS_COPY[lang].state;
  const head = `<section class="statepage__card" id="state-rail"><h2>${esc(t.rail)}</h2>`;
  const alerts = alertsBlock(lang, code, reads.alerts, now);
  const rows = punctualityOf(reads.national);
  if (rows === null || reads.national === null) return `${head}<p class="statepage__failed">${esc(t.railFailed)}</p>${stationsBlock(lang, code, reads.stations ?? null)}${alerts}</section>`;
  const land = rows.find((r) => r.level === "land" && r.code === code) ?? null;
  // the ruling answers the nation and at most ten cities, the Länder withheld: no Land row is no line, never "no trip" (a
  // trip-less answer, no row at all, is the one "none"); a Land row, if the API ever answers one, is said as itself
  const none = `<p class="statepage__none">${esc(t.railNone)}</p>`;
  let line: string;
  if (land === null) line = rows.length === 0 ? none : "";
  else if (land.trips === 0) line = none;
  else line = `<p class="statepage__counts">${esc(fill(t.railLine, { late: land.late, trips: land.trips }))}</p>`;
  const share = (r: Punct): number => (r.trips > 0 ? r.late / r.trips : 0);
  const cities = rows
    .filter((r) => r.level === "city" && r.code.startsWith(code) && r.trips >= STATE_LIMITS.railMinTrips)
    .sort((a, b) => share(b) - share(a) || b.trips - a.trips || a.code.localeCompare(b.code))
    .slice(0, STATE_LIMITS.railCities);
  const cityRows = cities.map((c) => {
    const name = c.name ?? c.code;
    const named = c.slug !== null && isPlaceSlug(c.slug) ? link(placePath(lang, c.slug), name) : nameSpan(name);
    return `<li>${named} · ${esc(fill(t.railCity, { late: c.late, trips: c.trips }))} (${String(pct(c.late, c.trips))} %)</li>`;
  });
  const list = cityRows.length === 0 ? "" : `<h3>${esc(t.railCities)}</h3><ol class="statepage__railcities">${cityRows.join("")}</ol>`;
  const families = new Set([...(land === null ? [] : [land.family]), ...cities.map((c) => c.family)]);
  return `${head}${line}${list}${foot(lang, reads.national, families)}${stationsBlock(lang, code, reads.stations ?? null)}${alerts}</section>`;
}

/** The DWD warnings in force in the Land, highest level first; none, stale and failed each said as itself. */
export function weatherCard(lang: Lang, code: string, r: BlockRead | null, now: Date): string {
  const t = BLOCKS_COPY[lang].state;
  const head = `<section class="statepage__card" id="state-weather"><h2>${esc(t.weather)}</h2>`;
  const rows = warningsOf(r);
  if (r === null || rows === null) return `${head}<p class="statepage__failed">${esc(t.weatherFailed)}</p></section>`;
  const old = oldWarningsOf(r);
  const oldLine = old === null ? "" : `<p class="statepage__failed">${esc(t.weatherStale)}</p>`;
  // a kept copy past its life lists nothing; warnings the API itself calls old stand under the sentence that says so
  if (r.stale) return `${head}${oldLine}${staleHtml(lang, r, now)}</section>`;
  if (old !== null && rows.length === 0) return `${head}${oldLine}${foot(lang, r, null)}</section>`;
  if (rows.length === 0) return `${head}<p class="statepage__none">${fillHtml(t.weatherNone, { land: nameSpan(landName(lang, code)) })}</p>${foot(lang, r, null)}</section>`;
  const items = [...rows]
    .sort((a, b) => b.level - a.level)
    .map((x) => {
      const name = eventHtml(lang, x.event);
      const event = name === "" ? "" : `${name} · `;
      return `<li class="statepage__warn statepage__warn--${String(Math.min(4, x.level))}">${event}${esc(fill(t.weatherRow, { level: x.level, n: x.cells }))}</li>`;
    });
  return `${head}${oldLine}${pagedRows(lang, items, '<ul class="statepage__warnings">')}${foot(lang, r, null)}</section>`;
}

/** Charging, parking and lorries: where they stand instead (no figure per Land). */
export function elsewhereCard(lang: Lang): string {
  const t = BLOCKS_COPY[lang].state;
  return `<section class="statepage__card" id="state-elsewhere"><h2>${esc(t.elsewhere)}</h2><ul class="statepage__honestlist"><li>${esc(t.chargingLine)}</li><li>${esc(t.parkingLine)}</li><li>${esc(t.lorryLine)}</li></ul></section>`;
}

/** MF1: no price, no count, no MTS-K line — a plain link to the fuel page. */
export function fuelCard(lang: Lang): string {
  return `<section class="statepage__card" id="state-fuel"><p><a href="/${lang}/fuel">${esc(BLOCKS_COPY[lang].state.fuel)}</a></p></section>`;
}

type Town = { readonly name: string; readonly slug: string | null; readonly lamp: StatusLamp | null; readonly counts: KindCounts | null };
function townsOf(v: unknown): readonly Town[] {
  return arr(v).flatMap((c) => {
    if (!isObj(c)) return [];
    const name = str(c["name"]);
    return name === null ? [] : [{ name, slug: str(c["slug"]), lamp: c["lamp"] === null || c["lamp"] === undefined ? null : lampOf(c["lamp"]), counts: countsOf(c["counts"]) }];
  });
}
const townLink = (lang: Lang, c: Town): string => (c.slug !== null && isPlaceSlug(c.slug) ? link(placePath(lang, c.slug), c.name) : nameSpan(c.name));

/** The largest towns, each with its lamp and counts; no card when the answer holds none. */
export function citiesCard(lang: Lang, r: BlockRead | null): string {
  if (r === null || !isObj(r.data)) return "";
  const towns = townsOf(r.data["cities"]).map((x) => ({ ...x, lamp: x.lamp === null ? null : (lampOn(r, x.lamp) ?? "unknown") }));
  if (towns.length === 0) return "";
  const t = BLOCKS_COPY[lang].state;
  const words = PAGE_HEAD_COPY[lang].lamp;
  const lamped = towns.some((c) => c.lamp !== null);
  const row = (c: Town): string => {
    if (c.lamp === null) return `<li>${townLink(lang, c)}</li>`;
    const ct = c.counts === null ? "" : countsText(lang, c.counts);
    const counts = ct === "" ? "" : ` · ${esc(ct)}`;
    return `<li class="statepage__city statepage__city--${c.lamp}">${String(statusLamp(raw(esc(words[c.lamp]))))}${townLink(lang, c)}${counts}</li>`;
  };
  const families = new Set(lamped ? ["bkg_gvisys", "autobahn"] : ["bkg_gvisys"]);
  const method = lamped ? `<p class="statepage__method">${esc(t.citiesNote)}</p>` : "";
  return `<section class="statepage__card" id="state-cities"><h2>${esc(t.cities)}</h2>${pagedRows(lang, towns.map(row), '<ul class="statepage__cities">')}${method}${foot(lang, r, families)}</section>`;
}

const CITY_STATES: ReadonlySet<string> = new Set(["02", "04", "11"]);

/** The area, the capitals (a city-state's own town) and the neighbours, each a link. */
export function factsCard(lang: Lang, code: string, r: BlockRead | null): string {
  const t = BLOCKS_COPY[lang].state;
  const head = `<section class="statepage__card" id="state-facts"><h2>${esc(t.facts)}</h2>`;
  const area = isObj(r?.data) ? num(r.data["areaKm2"]) : null;
  if (r === null || !isObj(r.data) || area === null) return `${head}<p class="statepage__failed">${esc(t.sectionFailed)}</p></section>`;
  const nf = numberFormat(TAGS[lang], { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const capitals = townsOf(r.data["capitals"]).map((c) => townLink(lang, c)).join(", ");
  const neighbours = arr(r.data["neighbours"])
    .filter((x): x is string => typeof x === "string" && /^(0[1-9]|1[0-6])$/u.test(x))
    .map((n) => link(statePath(lang, STATES[Number(n) - 1]?.slug ?? ""), landName(lang, n)))
    .join(", ");
  const capitalWord = CITY_STATES.has(code) ? t.cityState : t.capital;
  return (
    `${head}<ul class="statepage__facts">` +
    `<li>${esc(fill(t.area, { area: nf.format(area) }))}</li>` +
    (capitals === "" ? "" : `<li>${esc(capitalWord)}: ${capitals}</li>`) +
    (neighbours === "" ? "" : `<li>${esc(t.neighbours)}: ${neighbours}</li>`) +
    `</ul>${foot(lang, r, factFamilies(r))}</section>`
  );
}

/** The day the page last changed: its answer's Stand (UTC day, as the main app's `data-lastmod`). */
const dayOf = (r: BlockRead): string => {
  const s = answerStand(r.meta);
  return (s === null ? atOf(r) : new Date(s.at)).toISOString().slice(0, 10);
};

/** The Land page's fragment, its head on the root; null for no Land. */
export function renderStatePage(lang: Lang, slug: string, reads: StateReads, now: Date): string | null {
  const code = stateCodeOf(slug);
  return code === null ? null : renderStateFragment(lang, slug, code, reads, now);
}

/**
 * The Land page's head, as the root's attributes: its title, description, robots, Land and the day it last changed.
 * Written from the page's own read alone (the Land's motorways, `roads`), so the page's head leaves before its cards are
 * read (`lib/state-page.ts`, `resolveStatePageStreamed`) and is the same head the whole fragment carries.
 */
export function stateHeadAttrs(lang: Lang, slug: string, code: string, roads: BlockRead): string {
  const land = landName(lang, code);
  // the search head (`heads.ts`, seo-heads-spec 2026-12-22): the Land, its capital and largest towns; the H1 stays the page's
  const { title, description } = stateHead(lang, code, land);
  return (
    ` data-title="${esc(title)}" data-description="${esc(description)}" data-robots="index, follow"` +
    ` data-land="${esc(slug)}" data-land-name="${esc(land)}" data-lastmod="${dayOf(roads)}"`
  );
}

/** The Land page's fragment for a Land already known: its slug and its two-digit code (`stateCodeOf(slug)`). */
export function renderStateFragment(lang: Lang, slug: string, code: string, reads: StateReads, now: Date): string {
  const t = BLOCKS_COPY[lang].state;
  const land = landName(lang, code);
  const head = stateHeadAttrs(lang, slug, code, reads.roads);
  return (
    `<section class="statepage" id="statepage"${head}>` +
    stateFirstHtml(lang, code, reads, now) +
    `<p class="lead statepage__intro">${fillHtml(t.lead, { land: nameSpan(land) })}</p>` +
    stateMapCard(lang, code, reads) +
    trafficCard(lang, code, reads, now) +
    railCard(lang, code, reads, now) +
    weatherCard(lang, code, reads.weather, now) +
    elsewhereCard(lang) +
    fuelCard(lang) +
    citiesCard(lang, reads.facts) +
    factsCard(lang, code, reads.facts) +
    `</section>`
  );
}

type Timeout = { readonly timeoutMs?: number };
const motorwaysOf = (code: string, more: Readonly<Record<string, string | number>> = {}) => ({ state: code, road_class: "motorway", limit: STATE_LIMITS.situations, ...more });

/** The page's reads but the first, in parallel. */
export async function readStateParts(cache: ApiCache, lang: Lang, code: string, o: Timeout = {}): Promise<Omit<StateReads, "roads">> {
  const [jams, national, alerts, weather, facts, week, stations, long, timeline, motorways, live] = await Promise.all([
    readBlock(cache, lang, "/v1/states/{state}/road-conditions", motorwaysOf(code, { kinds: "jam" }), o),
    readBlock(cache, lang, "/v1/germany", {}, o),
    readBlock(cache, lang, "/v1/states/{state}/service-alerts", { state: code, limit: STATE_LIMITS.alerts }, o),
    readBlock(cache, lang, "/v1/states/{state}/weather", { state: code }, o),
    readBlock(cache, lang, "/v1/states/{state}/facts", { state: code }, o),
    readBlock(cache, lang, "/v1/states/{state}/road-conditions", motorwaysOf(code, { kinds: "roadworks", horizon_days: STATE_LIMITS.weekDays, starting: "true" }), o),
    readBlock(cache, lang, AFFECTED_PATH, { limit: STATE_LIMITS.affected, state: code }, o),
    readBlock(cache, lang, "/v1/states/{state}/road-conditions", motorwaysOf(code, { kinds: "closure", min_age_h: STATE_LIMITS.longAgeH }), o),
    readBlock(cache, lang, "/v1/states/{state}/timeline", { state: code }, o),
    readBlock(cache, lang, "/v1/motorways", undefined, o),
    readLiveMapWithin(cache, lang, LIVE_MAP_READ_MS, o),
  ]);
  return { jams, national, alerts, weather, facts, week, stations, long, timeline, motorways, live };
}

/**
 * The Land's motorways read: the page stands or falls with it, so it is the page's own read (`first`), started before
 * every card read when calls queue; in the card lane it waited behind other pages' cards and failed at its deadline.
 */
export function readStateRoads(cache: ApiCache, lang: Lang, code: string, o: Timeout = {}): Promise<BlockRead | null> {
  return readBlock(cache, lang, "/v1/states/{state}/road-conditions", motorwaysOf(code), { ...o, first: true });
}

/** The index row's read: the lamp and the counts of one Land's motorways (one situation asked, the counts are before the limit). */
export function readStateRow(cache: ApiCache, lang: Lang, code: string, o: Timeout = {}): Promise<BlockRead | null> {
  return readBlock(cache, lang, "/v1/states/{state}/road-conditions", { state: code, road_class: "motorway", limit: 1 }, o);
}

/** The index of the sixteen, each a link with its lamp in words and its counts; null when no Land was read. */
export function renderStateIndex(lang: Lang, rows: readonly (BlockRead | null)[], now: Date): string | null {
  const read = rows.filter((r): r is BlockRead => r !== null);
  const first = read[0];
  if (first === undefined) return null;
  const t = BLOCKS_COPY[lang].state;
  const words = PAGE_HEAD_COPY[lang].lamp;
  const lands: IndexLand[] = [];
  const items = STATES.map((s, i) => {
    const r = rows[i] ?? null;
    const roads = r === null || r.stale ? null : roadsOf(r.data);
    const lamp: StatusLamp = r === null || r.stale || !isObj(r.data) ? "unknown" : lampOf(r.data["lamp"]);
    const code = String(i + 1).padStart(2, "0");
    lands.push({ href: statePath(lang, s.slug), name: landName(lang, code), assetName: landName("de", code), lamp });
    const ct = roads === null ? null : countsText(lang, landCountsOf(roads));
    let what = "";
    if (ct !== null) {
      const counts = ct === "" ? t.indexNothing : ct;
      what = ` · <span class="stateindex__counts">${esc(counts)}</span>`;
    }
    return `<li class="stateindex__row stateindex__row--${lamp}">${String(statusLamp(null))}${link(statePath(lang, s.slug), landName(lang, code))} · <span class="stateindex__lamp">${esc(words[lamp])}</span>${what}</li>`;
  }).join("");
  const newest = read.reduce((a, r) => (atOf(r) > atOf(a) ? r : a), first);
  const indexTitle = `${t.indexTitle} – ViaFrei`;
  return (
    `<section class="stateindex" id="stateindex" data-title="${esc(indexTitle)}" data-description="${esc(fill(t.indexDescription, { stand: whenOf(lang, newest, now) }))}" data-robots="index, follow" data-path="/${lang}/states">` +
    `<p class="lead">${esc(t.indexLead)}</p>${stateIndexMapHtml(lang, lands)}<ul class="stateindex__list">${items}</ul>` +
    `<p class="statepage__method">${esc(fill(t.method, { km: STATE_LIMITS.gemeindeKm }))}</p>` +
    foot(lang, newest, roadFamilies(newest)) +
    `</section>`
  );
}

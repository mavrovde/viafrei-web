/**
 * The city's measured traffic in a place's roads card (viafrei-web#306, `listCityTraffic`): per source the state of the
 * streets it measures (how many segments in each state, then the nearest that do not flow), and the newest count of each
 * counting site with the usual count of its hour. The one place that reads this answer.
 *
 * An answer without a measured street or a count says why it is empty: nothing measured here now, or a source that did not
 * answer. What is never said: that traffic is free where a source lists only what does not flow; a street name the publisher does
 * not give (the row then says its class and distance); a comparison where the history is too short (the row says so); a
 * count without the interval it was counted in.
 */
import { esc } from "@viafrei/design";
import { numberFormat } from "../lib/intl-formats.js";
import { TAGS } from "../lib/dates.js";
import type { Lang } from "../site/pages.js";
import { berlinWhen, instant, leavesOut, type BlockRead } from "./common.js";
import { ageHtml, blockHtml, clockOf, credits, failedBlock, headHtml, joined, lineHtml, noteHtml, radiusText, rowsHtml, whereHtml, wordOf, type Obj } from "./context-block.js";
import { BLOCKS_COPY, fill, pluralWith } from "./copy.js";
import { showsOriginal } from "../i18n/original.js";
import { isObj, num, objs, str } from "../shared/json.js";
import { nameHtml } from "../shared/html.js";

/** The catalogue's word of each state, for a publisher's word it does not hold ("unknown" has its own). */
const LEVEL_WORD: Readonly<Record<string, string>> = { free: "fließender Verkehr", heavy: "dichter Verkehr", congested: "zäher Verkehr", standstill: "gestauter Verkehr" };
/** Fifteen minutes: the interval the counting caveat speaks of. */
const QUARTER_MS = 900_000;
const ID = { traffic: "pcard-city-traffic", counts: "pcard-city-counts" } as const;

const wordsOf = (lang: Lang) => BLOCKS_COPY[lang].place.city;
const figure = (lang: Lang, n: number): string => numberFormat(TAGS[lang]).format(n);

/** A state in the page's words: the publisher's word where the catalogue holds it, else the level's; null for a level not known. */
function levelText(lang: Lang, x: Obj): string | null {
  const w = wordsOf(lang).traffic;
  if (x["level"] === "unknown") return w.unknown;
  return wordOf(w.classes, str(x["word"])) ?? wordOf(w.classes, wordOf(LEVEL_WORD, str(x["level"])));
}

/** The class of a street without a name: the publisher's German on the German page, elsewhere its code's word; "" without a code. */
function classText(lang: Lang, x: Obj): string {
  const own = showsOriginal(lang) ? str(x["streetClass"]) : null;
  return own ?? wordOf(wordsOf(lang).traffic.streetClass, str(x["streetClassCode"])) ?? "";
}

function segmentRow(lang: Lang, x: Obj, now: Date): string | null {
  const state = levelText(lang, x);
  if (state === null) return null;
  const street = str(x["street"]);
  const speed = num(x["speed"]);
  const since = instant(x["since"]);
  const parts = [
    street === null ? esc(classText(lang, x)) : nameHtml(street),
    esc(state),
    speed === null ? "" : esc(`${figure(lang, speed)} km/h`),
    since === null ? "" : esc(fill(BLOCKS_COPY[lang].road.since, { t: berlinWhen(lang, since, now) })),
  ];
  return `<li>${joined(parts)}${whereHtml(lang, x)}</li>`;
}

/** One source's measured state: its head, how many segments per state, the nearest that do not flow, its measuring time. */
function stateHtml(lang: Lang, s: Obj, radiusM: number, id: string, now: Date): string {
  const w = wordsOf(lang).traffic;
  if (instant(s["measuredUtc"]) === null) return "";
  const levels = objs(s["counts"]).flatMap((x) => {
    const word = levelText(lang, x);
    const n = num(x["count"]);
    return word === null || n === null ? [] : [`${figure(lang, n)} × ${word}`];
  });
  const listsAll = s["listsAll"] === true;
  // a source that lists every segment and lists none here measures the streets and holds no value now: said, not left out
  if (levels.length === 0 && listsAll) return headHtml(id, w.title) + noteHtml(w.noneListed) + ageHtml(lang, [s["measuredUtc"]], now);
  const rows = objs(s["segments"]).flatMap((x) => segmentRow(lang, x, now) ?? []);
  return (
    headHtml(id, fill(w.head, { km: numberFormat(TAGS[lang], { maximumFractionDigits: 1 }).format(radiusM / 1000) })) +
    (levels.length === 0 ? "" : noteHtml(`${w.segments}: ${levels.join(" · ")}`)) +
    rowsHtml(lang, rows, id) +
    (listsAll ? "" : noteHtml(w.noFree)) +
    ageHtml(lang, [s["measuredUtc"]], now)
  );
}

/** Where a counted direction leads: the publisher's German on the German page, elsewhere its code's compass word; null without a code. */
function directionText(lang: Lang, d: Obj): string | null {
  const own = showsOriginal(lang) ? str(d["direction"]) : null;
  const heads = wordOf(wordsOf(lang).counts.compass, str(d["directionCode"]));
  return own ?? (heads === null ? null : `→ ${heads}`);
}

/** The directions that were counted, each with its usual count where the answer has one. */
function directionsText(lang: Lang, x: Obj): string {
  const w = wordsOf(lang).counts;
  const said = objs(x["directions"]).flatMap((d) => {
    const n = num(d["vehicles"]);
    const word = directionText(lang, d);
    const usual = num(d["usualVehicles"]);
    if (n === null || word === null) return [];
    const beside = usual === null ? "" : ` (${w.usually} ${figure(lang, usual)})`;
    return [`${word} ${figure(lang, n)}${beside}`];
  });
  return said.length === 0 ? "" : `${w.byDirection}: ${said.join(", ")}`;
}

/** The month a profile was measured in ("06/2025"), which is its age. */
const monthText = (v: string | null): string => (v !== null && /^\d{4}-(?:0[1-9]|1[0-2])$/u.test(v) ? `${v.slice(5)}/${v.slice(0, 4)}` : "");

/** What kind of day, hour and month a usual count stands for. */
function usualWhen(lang: Lang, u: Obj): string {
  const from = str(u["fromTime"]);
  const to = str(u["toTime"]);
  const hours = from === null || to === null ? "" : `${from}–${to}`;
  const said = [wordOf(wordsOf(lang).counts.days, str(u["dayKind"])) ?? "", hours, monthText(str(u["month"]))].filter((p) => p !== "");
  return said.length === 0 ? "" : ` (${said.join(", ")})`;
}

/** The count now as a share of the usual one of its hour, or the usual one alone where nothing is compared; else why there is none; "" when the answer says neither. */
function usualText(lang: Lang, x: Obj): string {
  const w = wordsOf(lang).counts;
  const u = isObj(x["usual"]) ? x["usual"] : null;
  if (u === null) return wordOf({ too_little_history: w.little, too_old: w.old, no_value_for_hour: w.noValue }, str(x["usualMissing"])) ?? "";
  const n = num(u["vehicles"]);
  if (n === null) return "";
  const share = num(x["vehicles"]) === null ? null : num(x["percentOfUsual"]);
  if (share === null) return `${w.usually} ${figure(lang, n)}${usualWhen(lang, u)}`;
  // the hour is the count's own, said beside it; a monthly profile's month is its age
  const usual = [figure(lang, n), monthText(str(u["month"]))].filter((p) => p !== "").join(", ");
  return fill(w.share, { p: numberFormat(TAGS[lang], { style: "percent" }).format(share / 100), u: usual });
}

/** How many whole minutes were counted; 0 without an interval, or for a shorter one. */
const minutesOf = (at: Interval | null): number => (at === null ? 0 : Math.round((at.to.getTime() - at.from.getTime()) / 60_000));

/** What was counted and when (the interval is the count's age): the whole cross-section, the heavy vehicles among them; or that not every direction, or nothing, is counted now. */
function countedText(lang: Lang, x: Obj, now: Date): string {
  const w = wordsOf(lang).counts;
  const n = num(x["vehicles"]);
  const at = intervalOf(x);
  const when = at === null ? "" : ` (${berlinWhen(lang, at.from, now)}–${clockOf(lang, at.to)})`;
  if (n === null) return `${objs(x["directions"]).some((d) => num(d["vehicles"]) !== null) ? w.noTotal : w.noCount}${when}`;
  const heavy = num(x["heavyVehicles"]);
  const vehicles = pluralWith(lang, w.total, n, { n: figure(lang, n) });
  const minutes = minutesOf(at);
  const during = minutes < 1 ? vehicles : pluralWith(lang, w.during, minutes, { v: vehicles, n: figure(lang, minutes) });
  const ofThem = heavy === null ? "" : `, ${pluralWith(lang, w.heavy, heavy, { n: figure(lang, heavy) })}`;
  return `${during}${ofThem}${when}`;
}

type Interval = { readonly from: Date; readonly to: Date };
/** The interval a site was counted in; null when nothing is counted now. */
function intervalOf(x: Obj): Interval | null {
  const from = instant(x["countedFrom"]);
  const to = instant(x["countedTo"]);
  return from === null || to === null ? null : { from, to };
}

/** A site, a line each: where it is, what was counted, how that compares with the usual, the directions. */
function countRow(lang: Lang, x: Obj, now: Date): string {
  const name = str(x["name"]);
  const street = str(x["street"]);
  const place = [name === null ? "" : nameHtml(name), street === null || name?.includes(street) === true ? "" : nameHtml(street)];
  const lines = [countedText(lang, x, now), usualText(lang, x), directionsText(lang, x)];
  return `<li>${joined(place)}${whereHtml(lang, x)}${lines.map((t) => lineHtml(lang, t)).join("")}</li>`;
}

/** The counting sites: their counts beside the usual ones, never added up (one vehicle passes several). */
function countsHtml(lang: Lang, rows: readonly Obj[], total: number, now: Date): string {
  if (rows.length === 0) return "";
  const w = wordsOf(lang).counts;
  const quarter = rows.map(intervalOf).some((at) => at !== null && at.to.getTime() - at.from.getTime() === QUARTER_MS);
  const median = rows.some((x) => isObj(x["usual"]) && x["usual"]["basis"] === "recorded_counts" && num(x["usual"]["vehicles"]) !== null);
  return (
    headHtml(ID.counts, w.head) +
    rowsHtml(lang, rows.map((x) => countRow(lang, x, now)), ID.counts) +
    (total > rows.length ? noteHtml(fill(w.more, { n: figure(lang, total - rows.length) })) : "") +
    (median ? noteHtml(w.median) : "") +
    (quarter ? noteHtml(w.caveat) : "")
  );
}

const familiesOf = (x: Obj): readonly unknown[] => (Array.isArray(x["sourceFamilies"]) ? x["sourceFamilies"] : []);

/** Why the answer holds nothing: a source is left out of it, or none measures here now, which says nothing about the traffic; "" for one that holds something. */
function emptyHtml(lang: Lang, r: BlockRead, data: Obj, radiusM: number): string {
  if (objs(data["states"]).length > 0 || objs(data["counts"]).length > 0) return "";
  const w = wordsOf(lang).traffic;
  return `<div>${headHtml(ID.traffic, w.title)}${noteHtml(leavesOut(r) ? BLOCKS_COPY[lang].gap.partial : fill(w.noMeasure, { d: radiusText(lang, radiusM) }))}</div>`;
}

/** The blocks after the roads card's own rows; "" while the API does not offer them. */
export function cityTrafficHtml(lang: Lang, r: BlockRead | null | undefined, now: Date): string {
  if (r === undefined) return "";
  const radiusM = r !== null && isObj(r.data) ? num(r.data["radiusM"]) : null;
  if (r === null || !isObj(r.data) || radiusM === null) return failedBlock(lang, ID.traffic, wordsOf(lang).traffic.title);
  const shown = objs(r.data["states"])
    .filter((s) => credits(r, s["sourceFamily"]))
    .map((s, i) => ({ family: String(s["sourceFamily"]), html: stateHtml(lang, s, radiusM, i === 0 ? ID.traffic : `${ID.traffic}-${String(i + 1)}`, now) }))
    .filter((x) => x.html !== "");
  const counts = objs(r.data["counts"]).filter((x) => familiesOf(x).length > 0 && familiesOf(x).every((f) => credits(r, f)));
  return (
    emptyHtml(lang, r, r.data, radiusM) +
    blockHtml(lang, r, now, shown.map((x) => x.html).join(""), new Set(shown.map((x) => x.family))) +
    blockHtml(lang, r, now, countsHtml(lang, counts, num(r.data["countsTotal"]) ?? 0, now), new Set(counts.flatMap((x) => familiesOf(x).map(String))))
  );
}

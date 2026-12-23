/**
 * The city's measured traffic in a place's roads card (viafrei-web#306, `listCityTraffic`): per source the state of the
 * streets it measures (how many segments in each state, then the nearest that do not flow), and the newest count of each
 * counting site with the usual count of its hour. The one place that reads this answer.
 *
 * What is never said: that traffic is free where a source lists only what does not flow; a street name the publisher does
 * not give (the row then says its class and distance); a comparison where the history is too short (the row says so); a
 * count without the interval it was counted in.
 */
import { esc } from "@viafrei/design";
import { listFormat, numberFormat } from "../lib/intl-formats.js";
import { TAGS } from "../lib/dates.js";
import type { Lang } from "../site/pages.js";
import { berlinWhen, instant, type BlockRead } from "./common.js";
import { ageHtml, blockHtml, clockOf, credits, failedBlock, headHtml, isObj, joined, nameHtml, noteHtml, num, objs, rowsHtml, str, whereHtml, wordOf, type Obj } from "./context-block.js";
import { BLOCKS_COPY, fill } from "./copy.js";

/** The catalogue's word of each state, for a publisher's word it does not hold ("unknown" has its own). */
const LEVEL_WORD: Readonly<Record<string, string>> = { free: "fließender Verkehr", heavy: "dichter Verkehr", congested: "zäher Verkehr", standstill: "gestauter Verkehr" };
/** Fifteen minutes: the interval the counting caveat speaks of. */
const QUARTER_MS = 900_000;
const ID = { traffic: "pcard-city-traffic", counts: "pcard-city-counts" } as const;

const wordsOf = (lang: Lang) => BLOCKS_COPY[lang].place.city;
const figure = (lang: Lang, n: number): string => numberFormat(TAGS[lang]).format(n);
const listed = (lang: Lang, parts: readonly string[]): string => listFormat(TAGS[lang], { style: "narrow", type: "unit" }).format(parts);

/** A state in the page's words: the publisher's word where the catalogue holds it, else the level's; null for a level not known. */
function levelText(lang: Lang, x: Obj): string | null {
  const w = wordsOf(lang).traffic;
  if (x["level"] === "unknown") return w.unknown;
  return wordOf(w.classes, str(x["word"])) ?? wordOf(w.classes, wordOf(LEVEL_WORD, str(x["level"])));
}

/** The class of a street without a name: the publisher's German on the German page, elsewhere its code's word; "" without a code. */
function classText(lang: Lang, x: Obj): string {
  const own = lang === "de" ? str(x["streetClass"]) : null;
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
  // a source that lists every segment and lists none here has nothing to say
  if (levels.length === 0 && listsAll) return "";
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
  const own = lang === "de" ? str(d["direction"]) : null;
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

/** The usual count of the hour, and the count now as a share of it; else why there is none; "" when the answer says neither. */
function usualText(lang: Lang, x: Obj): string {
  const w = wordsOf(lang).counts;
  const u = isObj(x["usual"]) ? x["usual"] : null;
  if (u === null) return wordOf({ too_little_history: w.little, too_old: w.old, no_value_for_hour: w.noValue }, str(x["usualMissing"])) ?? "";
  const n = num(u["vehicles"]);
  if (n === null) return "";
  const share = num(x["vehicles"]) === null ? null : num(x["percentOfUsual"]);
  const compared = share === null ? "" : `: ${fill(w.share, { p: numberFormat(TAGS[lang], { style: "percent" }).format(share / 100) })}`;
  return `${w.usually} ${figure(lang, n)}${usualWhen(lang, u)}${compared}`;
}

/** What was counted: the whole cross-section, the heavy vehicles among them; or that not every direction, or nothing, is counted now. */
function countedText(lang: Lang, x: Obj): string {
  const w = wordsOf(lang).counts;
  const n = num(x["vehicles"]);
  if (n === null) return objs(x["directions"]).some((d) => num(d["vehicles"]) !== null) ? w.noTotal : w.noCount;
  const heavy = num(x["heavyVehicles"]);
  return listed(lang, [fill(w.total, { n: figure(lang, n) }), ...(heavy === null ? [] : [fill(w.heavy, { n: figure(lang, heavy) })])]);
}

/** The interval a site was counted in; null when nothing is counted now. */
function intervalOf(x: Obj): { readonly from: Date; readonly to: Date } | null {
  const from = instant(x["countedFrom"]);
  const to = instant(x["countedTo"]);
  return from === null || to === null ? null : { from, to };
}

function countRow(lang: Lang, x: Obj, now: Date): string {
  const at = intervalOf(x);
  const name = str(x["name"]);
  const street = str(x["street"]);
  const parts = [
    name === null ? "" : nameHtml(name),
    street === null || name?.includes(street) === true ? "" : nameHtml(street),
    esc(countedText(lang, x)),
    // the interval counted is the count's age
    at === null ? "" : esc(`${berlinWhen(lang, at.from, now)}–${clockOf(lang, at.to)}`),
    esc(usualText(lang, x)),
    esc(directionsText(lang, x)),
  ];
  return `<li>${joined(parts)}${whereHtml(lang, x)}</li>`;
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

/** The blocks under the roads card's sources; "" while the API does not offer them, and for a place no source measures or counts. */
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
    blockHtml(lang, r, now, shown.map((x) => x.html).join(""), new Set(shown.map((x) => x.family))) +
    blockHtml(lang, r, now, countsHtml(lang, counts, num(r.data["countsTotal"]) ?? 0, now), new Set(counts.flatMap((x) => familiesOf(x).map(String))))
  );
}

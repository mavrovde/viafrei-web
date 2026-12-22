/**
 * The longest stretch of a motorway without a fast charger, and its charging sites by power class (0.11.7's
 * `chargingExtrasHtml`), derived from the two reads the page already makes: the sites of `listMotorwayCharging`, each at
 * its junction, and the road's junctions with their kilometre (`listMotorways`). Only for the whole road and all its
 * sites: a filtered list, a stretch or a position would make "the longest" and "none" false.
 */
import { esc } from "@viafrei/design";
import { TAGS } from "../lib/dates.js";
import { numberFormat } from "../lib/intl-formats.js";
import type { Lang } from "../site/pages.js";
import { BLOCKS_COPY, fill } from "./copy.js";
import { junctionNameHtml, wholeJunction } from "./junction-name.js";
import type { RoadJunction } from "./motorway-first.js";
import { distanceText } from "./place-fuel.js";

/** A fast charger: at least this power, kW (0.11.7's `FAST_KW`); under `SLOW_KW` the lowest class. */
const FAST_KW = 150;
const SLOW_KW = 50;
/** The API answers at most this many sites of a road: a full answer may lack one, so it proves no stretch without. */
export const CHARGING_SITES_MAX = 250;

type Obj = Readonly<Record<string, unknown>>;
const isObj = (v: unknown): v is Obj => typeof v === "object" && v !== null && !Array.isArray(v);
const kwOf = (x: Obj): number | null => (typeof x["maxPowerKw"] === "number" && Number.isFinite(x["maxPowerKw"]) && x["maxPowerKw"] > 0 ? x["maxPowerKw"] : null);

/** The place in the road's order of the junction a site stands at; null when the list does not hold it. */
function orderOf(js: readonly RoadJunction[], j: Obj): number | null {
  const same = js.findIndex((x) => x.id === j["id"]);
  const k = same >= 0 ? same : js.findIndex((x) => x.name === j["name"] && x.number === (j["number"] ?? null));
  return k < 0 ? null : k;
}

export type LongestGap = { readonly from: RoadJunction; readonly to: RoadJunction; readonly km: number };

/**
 * The longest way between two neighbours of: the road's two ends and the junctions a fast charger stands at. "none" when
 * no site whose power is known is fast. Both are said of the sites listed alone, and of those whose power (and junction)
 * is known: the API lists the sites nearest the road's points, not every one, and a site of unknown power, or one at no
 * junction, may stand inside the stretch. Null when even that cannot be said: no site's power is known, no fast one stands
 * at a junction, a full answer, a junction the list does not hold, no kilometre.
 */
export function longestGapOf(js: readonly RoadJunction[], sites: readonly Obj[]): LongestGap | "none" | null {
  if (js.length < 2 || sites.length === 0 || sites.length >= CHARGING_SITES_MAX) return null;
  const known = sites.map((x) => ({ x, kw: kwOf(x) })).filter((s) => s.kw !== null);
  if (known.length === 0) return null;
  const fast = known.filter(({ kw }) => kw !== null && kw >= FAST_KW).map(({ x }) => x);
  if (fast.length === 0) return "none";
  const at = fast.flatMap((x) => (isObj(x["junction"]) ? [orderOf(js, x["junction"])] : []));
  if (at.length === 0 || at.includes(null)) return null;
  const stops = [...new Set([0, ...at.filter((k) => k !== null), js.length - 1])].sort((a, b) => a - b).map((k) => js[k]!);
  let longest: LongestGap | null = null;
  for (const [i, to] of stops.entries()) {
    const from = stops[i - 1];
    if (from === undefined) continue;
    // an end without its kilometre leaves a way unmeasured: no other can then be called the longest
    if (typeof from.km !== "number" || typeof to.km !== "number") return null;
    const km = Math.abs(to.km - from.km);
    if (km > 0 && (longest === null || km > longest.km)) longest = { from, to, km };
  }
  return longest;
}

/** The gap in the page's words, its two junctions named as names; "" when it cannot be said. */
function gapText(lang: Lang, g: LongestGap | "none" | null): string {
  const c = BLOCKS_COPY[lang].mw.chargingGap;
  if (g === null) return "";
  if (g === "none") return esc(fill(c.gapNone, { kw: FAST_KW }));
  const name = (j: RoadJunction): string => junctionNameHtml(lang, wholeJunction(j));
  return esc(fill(c.gap, { kw: FAST_KW, km: distanceText(lang, g.km * 1000), a: "\u0000a", b: "\u0000b" }))
    .replace("\u0000a", () => name(g.from))
    .replace("\u0000b", () => name(g.to));
}

/** The block under the charging card's list, or "" for a road without a site. */
export function chargingGapHtml(lang: Lang, js: readonly RoadJunction[], sites: readonly Obj[]): string {
  if (sites.length === 0) return "";
  const c = BLOCKS_COPY[lang].mw.chargingGap;
  const gap = gapText(lang, longestGapOf(js, sites));
  const n = { slow: 0, fast: 0, hpc: 0, unknown: 0 };
  for (const x of sites) {
    const kw = kwOf(x);
    n[kw === null ? "unknown" : kw >= FAST_KW ? "hpc" : kw >= SLOW_KW ? "fast" : "slow"] += 1;
  }
  const classes = (["slow", "fast", "hpc", "unknown"] as const).filter((k) => n[k] > 0).map((k) => `${c[k]}: ${numberFormat(TAGS[lang]).format(n[k])}`);
  return (
    `<div class="motorway__chgap"><h3 class="motorway__h">${esc(fill(c.head, { kw: FAST_KW }))}</h3>` +
    (gap === "" ? "" : `<p>${gap}</p>`) +
    `<p>${esc(fill(c.classes, { list: classes.join(" · ") }))}</p><p class="motorway__note">${esc(c.derived)}</p></div>`
  );
}

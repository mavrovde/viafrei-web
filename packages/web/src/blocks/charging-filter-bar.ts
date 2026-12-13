/**
 * The charging filter bar over a list of charging sites, in today's markup (the main app's `chargingFilterBarHtml`,
 * `chargingSummaryHtml`, `chargingFilterSummaryHtml` and `chargingNoMatchHtml`): a GET form in the topic filter's chip
 * look whose choices live in the address (`ev_op`, `ev_kw`, `ev_plug`, `ev_free`), offering only what the circle's
 * sites hold, with the circle's summary line over it and, under a choice, what the filter kept and hid and why.
 *
 * It filters the sites `listChargingOptions` answered for the whole circle, by what each site's points publish: the
 * operator's published name, each point's power and its plugs, and the last status report. The terms of use
 * (`ev_term`) are not offered: no released answer states which terms a site's points state, so the bar cannot say
 * which of them the circle holds.
 */
import { esc } from "@viafrei/design";
import type { Lang } from "../site/pages.js";
import { BLOCKS_COPY, fill, pluralWith } from "./copy.js";
import { distanceText } from "./place-fuel.js";
import { berlinWhen } from "./common.js";

type Row = Readonly<Record<string, unknown>>;
const isObj = (v: unknown): v is Row => typeof v === "object" && v !== null && !Array.isArray(v);
const arr = (v: unknown): readonly unknown[] => (Array.isArray(v) ? v : []);
const num = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? v : null);
const str = (v: unknown): string | null => (typeof v === "string" && v.trim() !== "" ? v.trim() : null);

/** The four power bands (today's `POWER_BANDS`): AC up to 22.2 kW, DC below 50, DC below 150, HPC from 150. */
export const POWER_BANDS = ["ac", "mid", "fast", "hpc"] as const;
export type PowerBand = (typeof POWER_BANDS)[number];
/** The plugs the bar offers, in today's order, each by its own name except Type 2, which the page spells. */
export const CONNECTORS = ["ccs2", "type2", "chademo", "mcs"] as const;
export type Connector = (typeof CONNECTORS)[number];
const CONNECTOR_NAME: Readonly<Record<Connector, string | null>> = { ccs2: "CCS2", type2: null, chademo: "CHAdeMO", mcs: "MCS" };
/** The key of "operator not stated". */
export const NO_OPERATOR_KEY = "-";
const BAND_CLASS: Readonly<Record<PowerBand, string>> = { ac: "AC", mid: "DC", fast: "DC", hpc: "HPC" };

export type ChargingFilter = { readonly operators: readonly string[]; readonly bands: readonly PowerBand[]; readonly plugs: readonly Connector[]; readonly freeNow: boolean };
export const NO_CHARGING_FILTER: ChargingFilter = { operators: [], bands: [], plugs: [], freeNow: false };
export const isChargingFiltered = (f: ChargingFilter): boolean => f.operators.length > 0 || f.bands.length > 0 || f.plugs.length > 0 || f.freeNow;

/** The band of a power, or null for none or zero (today's `powerBandOf`). */
export function powerBandOf(kw: number | null): PowerBand | null {
  if (kw === null || kw <= 0) return null;
  if (kw <= 22.2) return "ac";
  if (kw < 50) return "mid";
  if (kw < 150) return "fast";
  return "hpc";
}

/** A plug as a point's answer names it ("CCS2", "Typ 2", "Type 2", "CHAdeMO", "MCS"); null for any other. */
export function connectorOf(name: unknown): Connector | null {
  const k = (str(name) ?? "").toLowerCase().replaceAll(" ", "");
  if (k === "ccs2" || k === "ccs") return "ccs2";
  if (k === "typ2" || k === "type2") return "type2";
  if (k === "chademo" || k === "mcs") return k;
  return null;
}

/** The words that never name a brand: legal forms and generic words (today's `OPERATOR_STOP_WORDS`). */
export const OPERATOR_STOP_WORDS: readonly string[] = [
  "gmbh", "mbh", "kgaa", "ohg", "gbr", "und", "haftungsbeschränkt",
  "stadtwerke", "energie", "energieversorgung", "mobility", "mobilität",
  "deutschland", "germany", "charging", "service", "services", "solution",
  "solutions", "ladestation", "ladestationen", "holding", "gesellschaft",
  "für", "der", "die", "das", "the", "emobility", "recharge", "inc", "ltd",
  "cokg", "gmbhcokg",
];

/** The two-letter words that do name a brand (today's `OPERATOR_SHORT_BRANDS`): "BP Europa SE", "GP JOULE Connect GmbH". */
export const OPERATOR_SHORT_BRANDS: readonly string[] = ["bp", "gp"];

/** The characters a key word is made of; everything else separates words. */
const WORD_SPLIT = /[^a-z0-9äöüß]+/u;

/** Whether a word names a brand: three letters or more, or a short brand, and no stop word. */
const brandWord = (w: string): boolean => (w.length >= 3 || OPERATOR_SHORT_BRANDS.includes(w)) && !OPERATOR_STOP_WORDS.includes(w);

/**
 * An operator's brand key (today's `operatorKey`): lower-cased, dots removed, split on anything not a letter or digit,
 * the first word that names a brand kept. "EnBW mobility+ AG", "EnBW ODR AG" and "ENBW" are `enbw`; "IONITY GmbH" is
 * `ionity`; "Tesla Germany GmbH" is `tesla`. "-" (operator not stated) when the name is absent or all stop words.
 */
export function operatorKeyOf(name: unknown): string {
  const words = (str(name) ?? "").toLowerCase().replaceAll(".", "").split(WORD_SPLIT);
  return words.find(brandWord)?.slice(0, 40) ?? NO_OPERATOR_KEY;
}
/** An operator key as the address may carry it: "-", a short brand, or 3 to 40 key characters (today's `OP_VALUE`). */
const OP_VALUE = /^(?:-|bp|gp|[a-z0-9äöüß]{3,40})$/u;

/** Each value of an address key, split at commas, trimmed, at most 16. */
function valuesOf(q: URLSearchParams, key: string): readonly string[] {
  return q
    .getAll(key)
    .filter((v) => v.length <= 200)
    .flatMap((v) => v.split(","))
    .map((v) => v.trim())
    .filter((v) => v !== "")
    .slice(0, 16);
}

/** The lower and upper power of each band, kW (`powerBandOf`'s edges; null: no bound). */
const BAND_KW: Readonly<Record<PowerBand, { readonly min: number | null; readonly max: number | null }>> = { ac: { min: null, max: 22.2 }, mid: { min: 22.3, max: 49.9 }, fast: { min: 50, max: 149.9 }, hpc: { min: 150, max: null } };

/** The charging-options query of a filter: what viafrei-api can keep for it (`min_kw`, `max_kw`, `connector`, `operator`, `only_available`). */
export type ChargingApiQuery = { readonly min_kw?: number; readonly max_kw?: number; readonly connector?: Connector; readonly operator?: string; readonly only_available?: boolean };

/**
 * A filter as viafrei-api's charging-options read keeps it (row #8's gap): the chosen bands' power range, when they are
 * one run of bands (`min_kw`, `max_kw`); the plug, when one is chosen (`connector`); the operator's brand key (an
 * operator not stated is no brand the API names, so it stays the page's); free now (`only_available`). What the API
 * cannot say (two bands apart, two plugs) the page still keeps from the rows (`chargingViewOf`), so the read only ever
 * narrows to sites the filter keeps.
 */
export function chargingApiQueryOf(f: ChargingFilter): ChargingApiQuery {
  const idx = f.bands.map((b) => POWER_BANDS.indexOf(b));
  const run = idx.length > 0 && idx.every((k, i) => i === 0 || k === idx[i - 1]! + 1);
  const lo = run ? BAND_KW[f.bands[0]!].min : null;
  const hi = run ? BAND_KW[f.bands[f.bands.length - 1]!].max : null;
  const op = f.operators[0];
  return {
    ...(lo === null ? {} : { min_kw: lo }),
    ...(hi === null ? {} : { max_kw: hi }),
    ...(f.plugs.length === 1 ? { connector: f.plugs[0]! } : {}),
    ...(op === undefined || op === NO_OPERATOR_KEY ? {} : { operator: op }),
    ...(f.freeNow ? { only_available: true } : {}),
  };
}

/** The filter an address names (today's `chargingFilterOf`): a value the filter does not know is dropped, never an error. */
export function chargingFilterOf(q: URLSearchParams): ChargingFilter {
  const kw = new Set(valuesOf(q, "ev_kw"));
  const plug = new Set(valuesOf(q, "ev_plug"));
  const op = valuesOf(q, "ev_op")
    .map((v) => v.toLowerCase())
    .find((v) => OP_VALUE.test(v));
  return {
    operators: op === undefined ? [] : [op],
    bands: POWER_BANDS.filter((b) => kw.has(b)),
    plugs: CONNECTORS.filter((c) => plug.has(c)),
    freeNow: valuesOf(q, "ev_free").includes("1"),
  };
}

type Point = { readonly band: PowerBand | null; readonly plugs: readonly Connector[]; readonly state: string | null; readonly observedAt: string | null };
/** A site's points as the bar reads them: the band of each one's power, its plugs, its last report. */
function pointsOf(site: Row): readonly Point[] {
  return arr(site["chargePoints"])
    .filter(isObj)
    .map((p) => {
      const a = isObj(p["availability"]) ? p["availability"] : null;
      const plugs = new Set(arr(p["connectors"]).filter(isObj).map((c) => connectorOf(c["type"])));
      return { band: powerBandOf(num(p["maxPowerKw"])), plugs: CONNECTORS.filter((c) => plugs.has(c)), state: str(a?.["state"]), observedAt: str(a?.["observedAt"]) };
    });
}

/** Whether one point meets the asked bands and plugs together (today: power and plug on the same point). */
const pointMatches = (p: Point, f: ChargingFilter): boolean => (f.bands.length === 0 || (p.band !== null && f.bands.includes(p.band))) && (f.plugs.length === 0 || p.plugs.some((c) => f.plugs.includes(c)));
const siteMatches = (site: Row, f: ChargingFilter): boolean => {
  if (f.operators.length > 0 && !f.operators.includes(operatorKeyOf(site["operator"]))) return false;
  if (f.bands.length === 0 && f.plugs.length === 0) return true;
  return pointsOf(site).some((p) => pointMatches(p, f));
};

type Live = "free" | "taken" | "stale" | "none";
/** A site's live status: a point reported available, else every live report taken, else only stale reports, else none. */
function liveOf(site: Row): Live {
  const states = pointsOf(site).flatMap((p) => (p.state === null ? [] : [p.state]));
  if (states.includes("available")) return "free";
  if (states.some((s) => s !== "stale")) return "taken";
  return states.length > 0 ? "stale" : "none";
}

export type ChargingView = {
  /** The circle's radius, in metres. */
  readonly radiusM: number;
  readonly filter: ChargingFilter;
  /** Every site of the circle, as read. */
  readonly sites: readonly Row[];
  /** Those the operator, power and plug choices keep. */
  readonly matching: readonly Row[];
  /** Those the whole filter keeps, "free now" included. */
  readonly shown: readonly Row[];
};

/** The view of a circle under a filter. */
export function chargingViewOf(sites: readonly Row[], filter: ChargingFilter, radiusM: number): ChargingView {
  const matching = sites.filter((x) => siteMatches(x, filter));
  const shown = filter.freeNow ? matching.filter((x) => liveOf(x) === "free") : matching;
  return { radiusM, filter, sites, matching, shown };
}

/** A band's label (today's `bandLabel`): its class's name, then its range in the page's words. */
export function bandLabel(lang: Lang, b: PowerBand): string {
  const w = BLOCKS_COPY[lang].place.chargingFilter;
  const ranges: Readonly<Record<PowerBand, string>> = {
    ac: fill(w.bandUpTo, { kw: 22 }),
    mid: fill(w.bandRange, { a: 22, b: 50 }),
    fast: fill(w.bandRange, { a: 50, b: 150 }),
    hpc: fill(w.bandFrom, { kw: 150 }),
  };
  return `${BAND_CLASS[b]} ${ranges[b]}`;
}

/** A plug's label as HTML: Type 2 in the page's spelling, every other by its own name. */
function plugHtml(lang: Lang, p: Connector): string {
  const name = CONNECTOR_NAME[p];
  return name === null ? esc(BLOCKS_COPY[lang].place.chargingFilter.type2) : `<span translate="no">${esc(name)}</span>`;
}

/** The circle's summary line (today's `chargingSummaryHtml`): its sites, and how many hold an HPC point. */
export function chargingSummaryHtml(lang: Lang, v: ChargingView): string {
  const hpc = v.sites.filter((x) => pointsOf(x).some((p) => p.band === "hpc")).length;
  const sites = esc(fill(BLOCKS_COPY[lang].place.chargingFilter.summary, { d: distanceText(lang, v.radiusM), n: v.sites.length }));
  const tail = hpc > 0 ? ` · ${String(hpc)} × <span translate="no">HPC</span>` : "";
  return `<p class="pcard__note evst__sum">${sites}${tail}</p>`;
}

const box = (name: string, value: string, on: boolean, label: string): string => {
  const checked = on ? " checked" : "";
  return `<label class="chip tpf__opt evf__opt"><input type="checkbox" name="${name}" value="${value}"${checked}> <span>${label}</span></label>`;
};
const fieldset = (legend: string, boxes: readonly string[]): string => (boxes.length === 0 ? "" : `<fieldset class="tpf__set evf__set"><legend class="tpf__legend">${esc(legend)}</legend><div class="tpf__opts">${boxes.join("")}</div></fieldset>`);

/** The spelling most sites publish, the first in alphabet on a tie (today's facet label). */
function labelOf(spellings: ReadonlyMap<string, number>): string | null {
  return [...spellings].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))[0]?.[0] ?? null;
}

/** The operators of the circle with their sites, by brand key, in their most published spelling; "operator not stated" last. */
function operatorsOf(sites: readonly Row[]): readonly { readonly key: string; readonly label: string | null; readonly n: number }[] {
  const by = new Map<string, { n: number; spellings: Map<string, number> }>();
  for (const x of sites) {
    const key = operatorKeyOf(x["operator"]);
    const o = by.get(key) ?? { n: 0, spellings: new Map<string, number>() };
    o.n += 1;
    const name = str(x["operator"]);
    if (name !== null) o.spellings.set(name, (o.spellings.get(name) ?? 0) + 1);
    by.set(key, o);
  }
  return [...by].map(([key, o]) => ({ key, label: labelOf(o.spellings), n: o.n })).sort((a, b) => Number(a.key === NO_OPERATOR_KEY) - Number(b.key === NO_OPERATOR_KEY) || b.n - a.n || (a.label ?? "").localeCompare(b.label ?? ""));
}

/** The operator `<select>` with counts; "" when the circle names fewer than two and none is asked. */
function operatorSelect(lang: Lang, v: ChargingView): string {
  const w = BLOCKS_COPY[lang].place.chargingFilter;
  const ops = operatorsOf(v.sites);
  if (ops.length < 2 && v.filter.operators.length === 0) return "";
  const option = (x: { readonly key: string; readonly label: string | null; readonly n: number }): string => {
    const none = x.key === NO_OPERATOR_KEY || x.label === null;
    const keep = none ? "" : ' translate="no"';
    const selected = v.filter.operators.includes(x.key) ? " selected" : "";
    return `<option value="${esc(x.key)}"${keep}${selected}>${esc(none ? w.operatorNone : (x.label ?? ""))} (${String(x.n)})</option>`;
  };
  return `<label class="evf__op"><span class="tpf__legend">${esc(w.operator)}</span> <select name="ev_op"><option value="">${esc(w.operatorAll)}</option>${ops.map(option).join("")}</select></label>`;
}

/**
 * The bar (today's `chargingFilterBarHtml`): the operator select, the band and plug boxes the circle holds, "free now"
 * where a status is held, and a submit for a page without script. "" when it offers nothing to choose.
 */
export function chargingFilterBarHtml(lang: Lang, v: ChargingView, anchor: string): string {
  const w = BLOCKS_COPY[lang].place.chargingFilter;
  const f = v.filter;
  const points = v.sites.flatMap(pointsOf);
  const bands = POWER_BANDS.filter((b) => points.some((p) => p.band === b)).map((b) => box("ev_kw", b, f.bands.includes(b), esc(bandLabel(lang, b))));
  const plugs = CONNECTORS.filter((c) => points.some((p) => p.plugs.includes(c))).map((c) => box("ev_plug", c, f.plugs.includes(c), plugHtml(lang, c)));
  const free = points.some((p) => p.state !== null) ? `<div class="tpf__opts evf__free">${box("ev_free", "1", f.freeNow, esc(w.freeNow))}</div>` : "";
  const parts = operatorSelect(lang, v) + fieldset(w.power, bands) + fieldset(w.plug, plugs) + free;
  if (parts === "") return "";
  const reset = isChargingFiltered(f) ? ` <a class="evf__reset" href="?#${esc(anchor)}" rel="nofollow">${esc(w.reset)}</a>` : "";
  return (
    `<form class="tpf evf" method="get" action="#${esc(anchor)}" aria-label="${esc(w.legend)}">` +
    `<p class="tpf__legend evf__legend">${esc(w.legend)}</p>${parts}` +
    `<p class="tpf__acts evf__acts"><noscript><button type="submit" class="evf__apply">${esc(w.apply)}</button></noscript>${reset}</p>` +
    `</form>`
  );
}

/** The hidden line of the operator, power and plug choices, with its reasons. */
function hiddenLine(lang: Lang, v: ChargingView): string | null {
  const w = BLOCKS_COPY[lang].place.chargingFilter;
  const hidden = v.sites.length - v.matching.length;
  if (hidden <= 0) return null;
  const noPower = v.sites.filter((x) => pointsOf(x).every((p) => p.band === null)).length;
  const noOperator = v.sites.filter((x) => operatorKeyOf(x["operator"]) === NO_OPERATOR_KEY).length;
  const reasons: string[] = [];
  if (v.filter.bands.length > 0 && noPower > 0) reasons.push(fill(w.noPower, { n: noPower }));
  if (v.filter.operators.length > 0 && !v.filter.operators.includes(NO_OPERATOR_KEY) && noOperator > 0) reasons.push(fill(w.noOperator, { n: noOperator }));
  const among = reasons.length === 0 ? "" : ", " + fill(w.among, { list: reasons.join(", ") });
  return fill(w.hidden, { n: hidden }) + among + ".";
}

/** The "free now" line: how many it examined and kept, and why it hid the others; or that no site here publishes a status. */
function freeLine(lang: Lang, v: ChargingView, now: Date): string {
  const w = BLOCKS_COPY[lang].place.chargingFilter;
  const lives = v.matching.map(liveOf);
  const count = (l: Live): number => lives.filter((x) => x === l).length;
  const free = count("free");
  if (free + count("taken") + count("stale") === 0) return w.noLive;
  const staleAt = v.matching
    .filter((x) => liveOf(x) === "stale")
    .flatMap(pointsOf)
    .flatMap((p) => (p.observedAt === null ? [] : [Date.parse(p.observedAt)]))
    .filter((t) => !Number.isNaN(t));
  const why: string[] = [];
  if (count("taken") > 0) why.push(fill(w.taken, { n: count("taken") }));
  if (count("stale") > 0) why.push(fill(w.stale, { n: count("stale"), t: staleAt.length === 0 ? "–" : berlinWhen(lang, new Date(Math.max(...staleAt)), now) }));
  if (count("none") > 0) why.push(fill(w.noStatus, { n: count("none") }));
  const hidden = lives.length - free;
  const head = pluralWith(lang, w.freeChecked, lives.length, { f: free, n: lives.length }) + ".";
  return hidden > 0 ? `${head} ${fill(w.hidden, { n: hidden })} (${why.join(", ")}).` : head;
}

/** What the filter did (today's `chargingFilterSummaryHtml`); "" without a filter. */
export function chargingFilterSummaryHtml(lang: Lang, v: ChargingView, now: Date): string {
  if (!isChargingFiltered(v.filter)) return "";
  const w = BLOCKS_COPY[lang].place.chargingFilter;
  const lines: string[] = [];
  if (v.filter.operators.length + v.filter.bands.length + v.filter.plugs.length > 0) {
    lines.push(pluralWith(lang, w.matching, v.matching.length, { n: v.matching.length, m: v.sites.length, d: distanceText(lang, v.radiusM) }));
    const hidden = hiddenLine(lang, v);
    if (hidden !== null) lines.push(hidden);
  }
  if (v.filter.freeNow) lines.push(freeLine(lang, v, now));
  return `<p class="pcard__note evf__count" role="status" aria-live="polite">${lines.map((l) => esc(l)).join("<br>")}</p>`;
}

/** The asked filters named (the no-match sentence), as HTML. */
function activeFiltersHtml(lang: Lang, v: ChargingView): string {
  const w = BLOCKS_COPY[lang].place.chargingFilter;
  const ops = operatorsOf(v.sites);
  const opHtml = (k: string): string => {
    const label = ops.find((x) => x.key === k)?.label ?? null;
    return k === NO_OPERATOR_KEY || label === null ? esc(w.operatorNone) : `<span translate="no">${esc(label)}</span>`;
  };
  return [...v.filter.operators.map(opHtml), ...v.filter.bands.map((b) => esc(bandLabel(lang, b))), ...v.filter.plugs.map((p) => plugHtml(lang, p)), ...(v.filter.freeNow ? [esc(w.freeNow)] : [])].join(", ");
}

/** No site of the circle matches (today's `chargingNoMatchHtml`): the sentence naming the filters, and the way back. */
export function chargingNoMatchHtml(lang: Lang, v: ChargingView, anchor: string): string {
  const w = BLOCKS_COPY[lang].place.chargingFilter;
  const sentence = esc(fill(w.noMatch, { d: distanceText(lang, v.radiusM), filters: "\u0000" })).replace("\u0000", () => activeFiltersHtml(lang, v));
  return `<p class="pcard__note evf__none">${sentence} <a class="evf__reset" href="?#${esc(anchor)}" rel="nofollow">${esc(w.reset)}</a></p>`;
}

/**
 * The public transport card's punctuality lead (web 0.11.7's place and station cards, the digest's
 * `punctualityPart`): the share of late trips in the place's city or Kreis, else its Land, from
 * `listTransitDisruptions` (`data.punctuality`). The API answers one area exactly (its official key), so the site
 * asks the place's Kreis and its Land side by side and applies 0.11.7's ladder:
 *
 *   - the city or Kreis row speaks for the place when it counts at least `PUNCTUALITY_MIN_TRIPS` trips (a Kreis row
 *     only when it is named), as the digest's `punctualityOf` and the MCP tool's floor;
 *   - else the Land's row, its share withheld under the same floor;
 *   - a share is withheld when fewer than half the reported trips were counted (`punctualityCoverageLow`) or the
 *     typical worst delay is implausible (over `PUNCTUALITY_IMPLAUSIBLE_TYPICAL_S`);
 *   - the card asks for attention from `DISRUPTION_ATTENTION_PCT` late, a withheld share never.
 *
 * Every value is the 0.11.7 rule's (`@viafrei/ingest` punctuality-sample.ts, the digest's digest.ts and place.ts at
 * viafrei 2.6.89): a rule of the figure, not a capacity of this site.
 */
import { esc, landNameOf } from "@viafrei/design";
import type { ApiCache } from "../api/cache.js";
import type { Lang } from "../site/pages.js";
import { contextOf, creditsOf, readBlock, type BlockRead } from "./common.js";
import { BLOCKS_COPY, fill } from "./copy.js";

/** The operation the lead reads (`listTransitDisruptions`). */
export const TRANSIT_DISRUPTIONS_PATH = "/v1/transit-disruptions";
/** The fewest observed trips an area's row needs to state its share (`PUNCTUALITY_MIN_TRIPS`, the tool's `MIN_TRIPS`). */
export const PUNCTUALITY_MIN_TRIPS = 30;
/** The counted share of the reported trips under which a figure is withheld (`PUNCTUALITY_MIN_COVERAGE`). */
export const PUNCTUALITY_MIN_COVERAGE = 0.5;
/** A typical worst delay above this (seconds) is no share to state (`PUNCTUALITY_IMPLAUSIBLE_TYPICAL_S`). */
export const PUNCTUALITY_IMPLAUSIBLE_TYPICAL_S = 600;
/** The share late, in percent, from which the card asks for attention (`DISRUPTION_ATTENTION_PCT`). */
export const DISRUPTION_ATTENTION_PCT = 25;
/** The VRN realtime family: its figure counts buses and trams only, and says so. */
const VRN_FAMILY = "vrn_rt";

/** A name as the cards write one: never translated (the place cards' `nameHtml`). */
const nameHtml = (n: string): string => `<span translate="no">${esc(n)}</span>`;
const isObj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const int = (v: unknown): number | null => (typeof v === "number" && Number.isInteger(v) && v >= 0 ? v : null);

/** A place's official key (eight digits) as `listTransitDisruptions` takes its Kreis and its Land; null for any other value. */
export function punctualityAreasOf(ags: string | null | undefined): { readonly kreis: string; readonly land: string } | null {
  return typeof ags === "string" && /^\d{8}$/u.test(ags) ? { kreis: ags.slice(0, 5), land: ags.slice(0, 2) } : null;
}

/** The two reads, side by side, with the caller's deadline and signal; undefined for a place without a key. */
export async function readPlacePunctuality(cache: ApiCache, lang: Lang, ags: string | null | undefined, o: { readonly timeoutMs?: number; readonly signal?: AbortSignal } = {}): Promise<{ readonly punctKreis: BlockRead | null; readonly punctLand: BlockRead | null } | undefined> {
  const a = punctualityAreasOf(ags);
  if (a === null) return undefined;
  // limit 1: the lead reads the area's punctuality, never its alerts (the smallest page the operation allows)
  const [punctKreis, punctLand] = await Promise.all([readBlock(cache, lang, TRANSIT_DISRUPTIONS_PATH, { area: a.kreis, limit: 1 }, o), readBlock(cache, lang, TRANSIT_DISRUPTIONS_PATH, { area: a.land, limit: 1 }, o)]);
  return { punctKreis, punctLand };
}

/** One area's figure as `DisruptionPunctuality` states it; null when the answer holds none or not of that shape. */
type AreaFigure = { readonly level: string; readonly code: string; readonly name: string | null; readonly observed: number; readonly late: number; readonly skipped: number; readonly untimed: number; readonly medianS: number | null; readonly family: string | null; readonly windowMin: number | null; readonly lateOverMin: number | null };
const positive = (v: unknown): number | null => (typeof v === "number" && Number.isInteger(v) && v > 0 ? v : null);
function figureOf(r: BlockRead | null | undefined): AreaFigure | null {
  const p = r !== null && r !== undefined && isObj(r.data) ? r.data["punctuality"] : null;
  if (!isObj(p)) return null;
  const observed = int(p["observed"]);
  const late = int(p["late"]);
  if (typeof p["level"] !== "string" || typeof p["code"] !== "string" || observed === null || late === null) return null;
  return {
    level: p["level"],
    code: p["code"],
    name: typeof p["name"] === "string" && p["name"].trim() !== "" ? p["name"] : null,
    observed,
    late,
    skipped: int(p["tripsSkippingStops"]) ?? 0,
    untimed: int(p["untimed"]) ?? 0,
    medianS: typeof p["medianWorstDelaySeconds"] === "number" ? p["medianWorstDelaySeconds"] : null,
    family: typeof p["sourceFamily"] === "string" ? p["sourceFamily"] : null,
    windowMin: positive(p["windowMin"]),
    lateOverMin: positive(p["lateOverMin"]),
  };
}

/** Why a figure is not the area's share (the digest's `withheldReason`, and the Land's few-trips floor), or null. */
function withheldOf(f: AreaFigure, floor: boolean): "untimed" | "implausible" | "few_trips" | null {
  const reported = f.observed + f.untimed;
  if (reported > 0 && f.observed / reported < PUNCTUALITY_MIN_COVERAGE) return "untimed";
  if (f.observed > 0 && f.medianS !== null && f.medianS > PUNCTUALITY_IMPLAUSIBLE_TYPICAL_S) return "implausible";
  return floor && f.observed < PUNCTUALITY_MIN_TRIPS ? "few_trips" : null;
}

/** The lead's verdict: nothing to say, the read failed, or the area's figure (withheld or stated). */
export type PlacePunctuality =
  | { readonly kind: "none" }
  | { readonly kind: "error" }
  | { readonly kind: "figure"; readonly scope: "city" | "kreis" | "land"; readonly figure: AreaFigure; readonly read: BlockRead; readonly sharePct: number; readonly withheld: string | null; readonly attention: boolean };

/**
 * 0.11.7's ladder over the two reads: the city or Kreis with enough trips, else the Land. Undefined reads (not asked: a
 * place without a key) say nothing; a failed Land read with no usable Kreis row is the card's "cannot say" note.
 */
export function placePunctualityOf(punctKreis: BlockRead | null | undefined, punctLand: BlockRead | null | undefined): PlacePunctuality {
  if (punctKreis === undefined && punctLand === undefined) return { kind: "none" };
  const k = figureOf(punctKreis);
  const usable = k !== null && (k.level === "city" || (k.level === "kreis" && k.name !== null)) && k.observed >= PUNCTUALITY_MIN_TRIPS;
  const pick = (f: AreaFigure, read: BlockRead, scope: "city" | "kreis" | "land"): PlacePunctuality => {
    const withheld = withheldOf(f, scope === "land");
    const sharePct = f.observed > 0 ? Math.round((100 * f.late) / f.observed) : 0;
    return { kind: "figure", scope, figure: f, read, sharePct, withheld, attention: withheld === null && sharePct >= DISRUPTION_ATTENTION_PCT };
  };
  if (usable && punctKreis !== null && punctKreis !== undefined) return pick(k, punctKreis, k.level === "kreis" ? "kreis" : "city");
  if (punctLand === null) return { kind: "error" };
  const l = figureOf(punctLand);
  if (l === null || l.observed === 0 || punctLand === undefined) return { kind: "none" };
  return pick(l, punctLand, "land");
}

/** A Kreis by its name, said as a Kreis unless the name already says what it is (the digest's `kreisName`). */
function areaHtml(lang: Lang, p: Extract<PlacePunctuality, { kind: "figure" }>): string {
  const f = p.figure;
  if (p.scope === "land") return esc(landNameOf(lang, f.code.slice(0, 2)) ?? f.name ?? f.code);
  const name = f.name ?? f.code;
  if (p.scope === "city" || /^(?:Region|Städteregion|Regionalverband|Landkreis|Kreis)\b/u.test(name)) return nameHtml(name);
  return esc(fill(BLOCKS_COPY[lang].place.stations.punct.kreis, { n: "\u0000" })).replace("\u0000", () => nameHtml(name));
}

/** The lead's lines, above the stops (0.11.7's order: the share, the window, the VRN sentence, the skipped stops). */
export function punctualityLeadHtml(lang: Lang, p: PlacePunctuality): string {
  const c = BLOCKS_COPY[lang].place.stations.punct;
  if (p.kind === "none") return "";
  if (p.kind === "error") return `<p class="pcard__note">${esc(c.error)}</p>`;
  const area = areaHtml(lang, p);
  const slot = (text: string): string => esc(text).replace("\u0000", () => area);
  const lead = p.withheld !== null ? slot(fill(c.withheld, { area: "\u0000" })) : slot(fill(c.share, { area: "\u0000", late: p.figure.late, observed: p.figure.observed, pct: p.sharePct }));
  // the window and the late threshold the source counted with; 0.11.7's own wording (30 and 5 minutes) when it names neither
  const counted = p.figure.windowMin !== null && p.figure.lateOverMin !== null ? fill(c.windowOf, { min: p.figure.windowMin, late: p.figure.lateOverMin }) : c.window;
  const notes = [counted, ...(p.figure.family === VRN_FAMILY ? [c.busTram] : []), ...(p.figure.skipped > 0 ? [fill(c.skipped, { n: p.figure.skipped })] : [])];
  return `<p class="pcard__lead">${lead}</p>${notes.map((n) => `<p class="pcard__note">${esc(n)}</p>`).join("")}`;
}

/** The lead's credit lines: every family the answer it stands on credits, except those the card already credits. */
export function punctualityCredits(lang: Lang, p: PlacePunctuality, credited: ReadonlySet<string>): string {
  if (p.kind !== "figure") return "";
  const list = p.read.meta.attribution.filter((a) => !credited.has(a.family));
  return list.length === 0 ? "" : creditsOf(contextOf(lang, p.read), list);
}

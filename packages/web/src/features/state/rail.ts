/** Rail and public transport in a Land: its punctuality and its most-late kreisfreie Städte, then the stations and the alerts. */
import { esc } from "@viafrei/design";
import type { BlockRead } from "../../blocks/common.js";
import { BLOCKS_COPY, fill } from "../../blocks/copy.js";
import { gapIn, saidOr } from "../../blocks/quiet.js";
import { nameHtml } from "../../shared/html.js";
import { isObj, num, objs, str } from "../../shared/json.js";
import type { Lang } from "../../site/pages.js";
import { isPlaceSlug, placePath } from "../../site/places.js";
import { alertsBlock } from "./alerts.js";
import { card, failedP, foot, link, noneP, subhead } from "./parts.js";
import type { StateReads } from "./read.js";
import { STATE_LIMITS } from "./rules.js";
import { stationsBlock } from "./stations.js";

/** How punctual an area's trips are, of `trips` how many were late. */
type AreaTrips = { readonly level: string; readonly code: string; readonly name: string | null; readonly trips: number; readonly late: number; readonly family: string; readonly slug: string | null };

function areasOf(r: BlockRead | null): readonly AreaTrips[] | null {
  if (r === null || !isObj(r.data) || !Array.isArray(r.data["punctuality"])) return null;
  return objs(r.data["punctuality"]).flatMap((p) => {
    const level = str(p["level"]);
    const code = str(p["code"]);
    const trips = num(p["trips"]);
    return level === null || code === null || trips === null ? [] : [{ level, code, name: str(p["name"]), trips, late: num(p["late"]) ?? 0, family: str(p["sourceFamily"]) ?? "", slug: str(p["slug"]) }];
  });
}

const lateShare = (a: AreaTrips): number => (a.trips > 0 ? a.late / a.trips : 0);

/**
 * The Land's own trips and its towns, the least punctual first, of the nation's answer; null for one that failed.
 * The ruling answers the nation and at most ten cities, the Länder withheld: `own` "unsaid" says nothing, never "no
 * trip". A trip-less answer, no row at all, is the one "none"; a Land row, if the API ever answers one, is said as itself.
 */
export function landTripsOf(r: BlockRead | null, code: string): { readonly own: AreaTrips | "none" | "unsaid"; readonly towns: readonly AreaTrips[]; readonly families: ReadonlySet<string> } | null {
  const areas = areasOf(r);
  if (areas === null) return null;
  const land = areas.find((a) => a.level === "land" && a.code === code) ?? null;
  const towns = areas
    .filter((a) => a.level === "city" && a.code.startsWith(code) && a.trips >= STATE_LIMITS.railMinTrips)
    .sort((a, b) => lateShare(b) - lateShare(a) || b.trips - a.trips || a.code.localeCompare(b.code))
    .slice(0, STATE_LIMITS.railCities);
  const families = new Set([...(land === null ? [] : [land]), ...towns].map((a) => a.family));
  if (land === null) return { own: areas.length === 0 ? "none" : "unsaid", towns, families };
  return { own: land.trips === 0 ? "none" : land, towns, families };
}

function townHtml(lang: Lang, a: AreaTrips): string {
  const name = a.name ?? a.code;
  const named = a.slug !== null && isPlaceSlug(a.slug) ? link(placePath(lang, a.slug), name) : nameHtml(name);
  return `<li>${named} · ${esc(fill(BLOCKS_COPY[lang].state.railCity, { late: a.late, trips: a.trips }))} (${String(Math.round(lateShare(a) * 100))} %)</li>`;
}

function punctualityHtml(lang: Lang, r: BlockRead | null, code: string): string {
  const t = BLOCKS_COPY[lang].state;
  const trips = landTripsOf(r, code);
  if (r === null || trips === null) return failedP(t.railFailed);
  const { own, towns, families } = trips;
  const line = own === "unsaid" ? "" : own === "none" ? noneP(esc(saidOr(lang, { gap: gapIn(r) }, t.railNone))) : `<p class="statepage__counts">${esc(fill(t.railLine, { late: own.late, trips: own.trips }))}</p>`;
  const list = towns.length === 0 ? "" : `${subhead(t.railCities)}<ol class="statepage__railcities">${towns.map((a) => townHtml(lang, a)).join("")}</ol>`;
  return line + list + foot(lang, r, families);
}

export const railCard = (lang: Lang, code: string, reads: StateReads, now: Date): string =>
  card("rail", BLOCKS_COPY[lang].state.rail, punctualityHtml(lang, reads.national, code) + stationsBlock(lang, code, reads.stations ?? null) + alertsBlock(lang, code, reads.alerts, now));

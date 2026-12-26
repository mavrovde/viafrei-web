/**
 * The road sites (prod 0.11.7's `foldRoadSites`, #711, #849): the Autobahn API and the Land feeds publish one item per
 * direction and per ramp, so the works, closures and restrictions of one road and one named stretch are one site, one
 * row. A jam or an accident is never folded (two queues are two rows), and a message whose words name no stretch is
 * never folded either (a generic word is no evidence). The site's row is its most severe member (a closure with works
 * is a closure), "in both directions" when its members' directions differ. Pure; the rows come nearest first.
 */
import { publishedHeadline } from "../features/situation/headline.js";
import type { Situation } from "../features/situation/situation.js";
import { codeUnitOrder } from "./text-scan.js";

/** How far apart two items of one site may lie on a road (a long works site's two directions, its ramps). */
export const ROAD_SITE_FOLD_M = 3_000;
/** A message on no numbered road is keyed by its street: two works sites of one long street fold only this close. */
const STREET_SITE_FOLD_M = 250;
/** The severity order inside one site: a closure outranks works outranks a restriction. */
const SITE_SEVERITY: Readonly<Record<string, number>> = { closure: 0, roadworks: 1, restriction: 2 };
const FOLDED_KINDS: ReadonlySet<Situation["kind"]> = new Set(["closure", "roadworks", "restriction"]);

/** The words of a text, folded and sorted, so "Büderich - Kaarst" and "Kaarst - Büderich" are one key. */
function siteWords(text: string | null): string {
  if (text === null) return "";
  return text
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[̀-ͯ]/gu, "")
    .replace(/\b(richtung|in|beiden|richtungen|aus|nach|von|zwischen|und|der|die|das|a\d+)\b/gu, " ")
    .split(/[^a-z0-9ß]+/u)
    .filter((w) => w.length > 1)
    // by code unit: the key only has to be the same for the same words, whatever a locale says
    .sort(codeUnitOrder)
    .join(" ");
}

/**
 * The key of the site a situation is part of; null when it is no works, closure or restriction, or its words name no
 * stretch: then it is never folded. On a road the words are the publisher's headline, or its description where the
 * publisher gave no headline (a word of ViaFrei's own names no stretch); on a street its description
 * (the place text); a street message with no description is never folded (its headline alone, "Bauarbeiten", is a
 * generic word, no evidence).
 */
export function roadSiteKey(s: Situation): string | null {
  if (!FOLDED_KINDS.has(s.kind)) return null;
  const road = (s.road ?? "").trim();
  const words = siteWords(road === "" || publishedHeadline(s) === "" ? s.description : s.headline);
  return words === "" ? null : `works|${road}|${words}`;
}

const R = 6_371_000;
function metresApart(a: { readonly lat: number; readonly lon: number }, b: { readonly lat: number; readonly lon: number }): number {
  const k = Math.PI / 180;
  const x = (b.lon - a.lon) * k * Math.cos(((a.lat + b.lat) / 2) * k);
  return Math.hypot(x, (b.lat - a.lat) * k) * R;
}
function near(a: Situation, b: Situation): boolean {
  if (a.location === null || b.location === null) return false;
  return metresApart(a.location, b.location) <= ((a.road ?? "").trim() === "" ? STREET_SITE_FOLD_M : ROAD_SITE_FOLD_M);
}

type RoadSite<T> = { readonly first: T; readonly members: readonly T[]; readonly bothDirections: boolean };

/** Fold `rows` (nearest first) into their sites, in the order of each site's nearest member. */
export function foldRoadSites<T>(rows: readonly T[], situationOf: (x: T) => Situation): readonly RoadSite<T>[] {
  const sites: { key: string | null; first: T; members: T[] }[] = [];
  for (const r of rows) {
    const key = roadSiteKey(situationOf(r));
    const site = key === null ? undefined : sites.find((x) => x.key === key && near(situationOf(x.first), situationOf(r)));
    if (site === undefined) sites.push({ key, first: r, members: [r] });
    else site.members.push(r);
  }
  return sites.map((x) => {
    const sev = (t: T): number => SITE_SEVERITY[situationOf(t).kind] ?? 9;
    const severest = x.members.reduce((a, b) => (sev(b) < sev(a) ? b : a), x.first);
    const dirs = new Set(x.members.map((m) => situationOf(m).direction).filter((d) => d !== "unknown"));
    return { first: severest, members: x.members, bothDirections: dirs.size > 1 || dirs.has("both") };
  });
}

/** The site's row as one situation: its most severe member, said in both directions when its members differ. */
export const siteSituation = <T>(site: RoadSite<T>, situationOf: (x: T) => Situation): Situation => {
  const s = situationOf(site.first);
  return site.bothDirections && s.direction !== "both" ? { ...s, direction: "both", directionText: null } : s;
};

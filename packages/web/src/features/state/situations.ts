/** The motorway reports of a Land's answer, and which of them a list shows: the longest jams, the closures that have lasted. */
import type { BlockRead } from "../../blocks/common.js";
import { stretchOf } from "../../blocks/motorway-first.js";
import { isObj, num, objs, str } from "../../shared/json.js";
import type { Lang } from "../../site/pages.js";
import { headlinedOf, ownHeadline, publishedHeadline } from "../situation/headline.js";
import { phaseOf, type RowNow, rowNow } from "../situation/phase.js";
import { townHtml } from "../situation/where.js";
import { STATE_LIMITS, SWEEP } from "./rules.js";

/** One report of the answer, read for the page. */
export type Report = {
  readonly id: string;
  readonly kind: string;
  readonly road: string;
  readonly family: string;
  /** The publisher's headline. */
  readonly headline: string | null;
  /** ViaFrei's own word where the publisher gave no headline, by the page's language. */
  readonly own: (lang: Lang) => string | null;
  readonly subtitle: string | null;
  /** The junctions it lies between, or the one it is at. */
  readonly stretch: string | null;
  /** The municipality of one that lies on no stretch, "in" or "near" it, as HTML; "" where the answer names none. */
  readonly town: (lang: Lang) => string;
  readonly lengthM: number | null;
  readonly delayMin: number | null;
  readonly since: Date | null;
  /** Whether it is in force (`rowNow`). */
  readonly stands: (now: Date) => RowNow;
  readonly lat: number | null;
  readonly lon: number | null;
};

/** When a report began. The words of a phase are true from its own start: a closure of a phase that has not begun, or is over, is none in force. */
function sinceOf(x: Readonly<Record<string, unknown>>): Date | null {
  const phase = phaseOf(x);
  if (phase !== null) return phase.from;
  const from = Date.parse(str(isObj(x["validity"]) ? x["validity"]["from"] : null) ?? "");
  return Number.isNaN(from) ? null : new Date(from);
}

/** The reports of an answer that name their road and their kind; none of a read that failed. */
export function reportsOf(r: BlockRead | null): readonly Report[] {
  if (r === null || !isObj(r.data)) return [];
  return objs(r.data["situations"]).flatMap((x) => {
    const road = str(x["road"]);
    const kind = str(x["kind"]);
    if (road === null || kind === null) return [];
    const said = headlinedOf(x, kind);
    const at = isObj(x["location"]) ? x["location"] : {};
    const m = isObj(x["nearMunicipality"]) ? x["nearMunicipality"] : {};
    const name = str(m["name"]);
    const nearMunicipality = name === null ? null : { name, slug: str(m["slug"]), inside: m["inside"] === true };
    return [
      {
        id: str(x["id"]) ?? "",
        kind,
        road,
        family: str(x["sourceFamily"]) ?? "",
        headline: str(publishedHeadline(said)),
        own: (lang) => ownHeadline(lang, said),
        subtitle: str(x["subtitle"]),
        stretch: stretchOf(x["position"]),
        town: (lang) => townHtml(lang, { nearMunicipality }),
        lengthM: num(x["lengthM"]),
        delayMin: num(x["delayMin"]),
        since: sinceOf(x),
        stands: (now) => rowNow(x, now),
        lat: num(at["lat"]),
        lon: num(at["lon"]),
      },
    ];
  });
}

/** The A2 before the A10. */
export const byRoad = (a: string, b: string): number => a.localeCompare(b, "de", { numeric: true });

/** The Autobahn GmbH's jams of the jams read, longest first. */
export function longestJams(r: BlockRead | null): readonly Report[] {
  return reportsOf(r)
    .filter((s) => s.kind === "jam" && s.family === SWEEP)
    .sort((a, b) => (b.lengthM ?? -1) - (a.lengthM ?? -1) || (b.delayMin ?? -1) - (a.delayMin ?? -1) || byRoad(a.road, b.road))
    .slice(0, STATE_LIMITS.jams);
}

/**
 * The Land's full closures in force for more than a day, the oldest first, then by road and id. The API keeps the
 * closures in force for at least a day (`min_age_h`); the site judges the start again with its own clock, so a kept
 * answer never shows a closure younger than a day.
 */
export function longClosures(r: BlockRead | null, now: Date): readonly (Report & { readonly since: Date })[] {
  const before = now.getTime() - STATE_LIMITS.longAgeH * 3_600_000;
  return reportsOf(r)
    .flatMap((s) => (s.kind === "closure" && s.since !== null && s.since.getTime() <= before && s.stands(now) === "in_force" ? [{ ...s, since: s.since }] : []))
    .sort((a, b) => a.since.getTime() - b.since.getTime() || byRoad(a.road, b.road) || a.id.localeCompare(b.id))
    .slice(0, STATE_LIMITS.long);
}

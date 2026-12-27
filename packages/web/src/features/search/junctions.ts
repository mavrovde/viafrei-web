/**
 * The exits and interchanges a query finds, matched in the held list of every motorway's junctions. An interchange
 * links the page of its point on the motorway first in natural order, the motorways it joins beside it; "a96 karbach"
 * lists the A96's junctions named so, else those nearest the place.
 */
import type { BlockRead } from "../../blocks/common.js";
import { metresBetween, type Point } from "../../shared/geo.js";
import { isObj, num, objs, str } from "../../shared/json.js";
import { compareMotorways, motorwayExitPath } from "../../site/motorways.js";
import type { Lang } from "../../site/pages.js";
import { junctionSlug } from "../motorway/route.js";
import { byScore, distinct, type SourcedHit } from "./hit.js";
import { junctionWordAsks, type MatchScore, matchScoreOfKey, type SearchQuery, searchKey } from "./query.js";
import { need, readHeldMotorways, readTyped, type SearchApi } from "./store.js";

/** The LCL's interchanges: an Autobahnkreuz or an Autobahndreieck; two of one name this close are one. */
const INTERCHANGE_KINDS: ReadonlySet<string> = new Set(["interchange", "triangle"]);
const SAME_INTERCHANGE_M = 3_000;

type JunctionPoint = { readonly road: string; readonly number: string | null; readonly name: string };
/** One junction: the LCL's name without its type word, its road, and for an interchange the roads it joins and the point whose page it has. */
export type Junction = JunctionPoint & Point & { readonly key: string; readonly interchange: boolean; readonly family: string | null; readonly meets: readonly string[]; readonly canonical: JunctionPoint };

/** A junction's name as the LCL writes it, without the type word the register may put before it ("AS Passau-Nord"). */
const bareName = (n: string): string => n.replace(/^(?:AS|AK|AD|AD\.|AK\.)\s+/u, "");

function junctionRows(data: unknown): readonly Omit<Junction, "meets" | "canonical">[] {
  return objs(data).flatMap((m) => {
    const road = str(m["road"]);
    if (road === null) return [];
    return objs(m["exits"]).flatMap((j) => {
      const name = str(j["name"]);
      const lat = num(j["lat"]);
      const lon = num(j["lon"]);
      if (name === null || lat === null || lon === null) return [];
      const bare = bareName(name);
      return [{ road, number: str(j["number"]), name: bare, key: searchKey(bare), interchange: INTERCHANGE_KINDS.has(String(j["kind"])), lat, lon, family: str(m["sourceFamily"]) }];
    });
  });
}

/** Every junction of a `with_exits` answer, each interchange knowing its canonical point and the motorways it joins. */
export function junctionIndex(data: unknown): readonly Junction[] {
  const rows = junctionRows(data);
  const interchanges = rows.filter((r) => r.interchange);
  return rows.map((r) => {
    const same = r.interchange ? interchanges.filter((o) => o.name === r.name && metresBetween(o, r) <= SAME_INTERCHANGE_M).sort((a, b) => compareMotorways(a.road, b.road)) : [r];
    const { road, number, name } = same[0] ?? r;
    return { ...r, meets: [...new Set(same.map((o) => o.road))], canonical: { road, number, name } };
  });
}

function junctionHit(lang: Lang, j: Junction, score: MatchScore, r: BlockRead): SourcedHit {
  const href = motorwayExitPath(lang, j.canonical.road, junctionSlug({ number: j.canonical.number, name: j.canonical.name }));
  const where = j.interchange ? j.meets.join(" · ") : j.number === null ? j.road : `${j.road} (${j.number})`;
  return { kind: "exit", name: j.name, where: [where], href, score, family: j.family, read: r };
}

/** The junctions named by one of the keys, best first. */
const namedBy = (lang: Lang, pool: readonly Junction[], keys: readonly string[], r: BlockRead): readonly SourcedHit[] =>
  distinct(
    pool
      .map((j) => ({ j, score: matchScoreOfKey(j.key, keys) }))
      .filter((x) => x.score > 0)
      .map((x) => junctionHit(lang, x.j, x.score, r))
      .sort(byScore),
  );

export function junctionHits(lang: Lang, index: readonly Junction[], r: BlockRead, q: SearchQuery, near: Point | null): readonly SourcedHit[] {
  if (q.road !== null) return [];
  if (q.roadThen === null) {
    const asks = q.junction === null ? null : junctionWordAsks(q.junction);
    return namedBy(lang, asks === null ? index : index.filter((j) => j.interchange === (asks === "interchange")), q.junction === null ? q.keys : q.junctionKeys, r);
  }
  const { road, rest } = q.roadThen;
  const own = index.filter((j) => j.road === road);
  const named = namedBy(lang, own, rest, r);
  if (named.length > 0 || near === null) return named;
  return distinct([...own].sort((a, b) => metresBetween(a, near) - metresBetween(b, near)).map((j) => junctionHit(lang, j, 2, r)));
}

/** The point of the first place of an answer ("A9 Allershausen"); null without one. */
export function firstPointOf(places: BlockRead | null): Point | null {
  const loc = objs(places?.data)[0]?.["location"];
  const lat = isObj(loc) ? num(loc["lat"]) : null;
  const lon = isObj(loc) ? num(loc["lon"]) : null;
  return lat !== null && lon !== null ? { lat, lon } : null;
}

export async function findJunctions(lang: Lang, q: SearchQuery, o: SearchApi, ms: number): Promise<readonly SourcedHit[]> {
  const [r, near] = await Promise.all([
    readHeldMotorways(o.cache, true),
    q.roadThen === null ? null : readTyped(o.cache, lang, "/v1/places", { q: q.roadThen.rest[0] ?? "", kind: "municipality", limit: 1 }, ms),
  ]);
  const held = need(r);
  return junctionHits(lang, junctionIndex(held.data), held, q, firstPointOf(near));
}

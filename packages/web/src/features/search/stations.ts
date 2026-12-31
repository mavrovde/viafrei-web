/** The stations a query finds, matched in the held catalogue: by name, then by town. */
import { readWithin } from "../../lib/failed-reads.js";
import type { BlockRead } from "../../blocks/common.js";
import { isObj, num, objs, str } from "../../shared/json.js";
import type { Lang } from "../../site/pages.js";
import { isStationSlug, stationPath } from "../../site/stations.js";
import type { SourcedHit } from "./hit.js";
import { type MatchScore, matchScoreOfKey, type SearchQuery, searchKey } from "./query.js";
import { need, readHeldCatalogue, readTyped, type SearchApi } from "./store.js";

type StationEntry = { readonly slug: string; readonly name: string; readonly town: string | null; readonly category: number | null; readonly family: string | null; readonly key: string; readonly townKey: string | null };

const entriesOf = (data: unknown): readonly Readonly<Record<string, unknown>>[] => objs(isObj(data) ? data["items"] : null);

/** The catalogue's stations that have a name and a page. */
export function stationIndex(data: unknown): readonly StationEntry[] {
  return entriesOf(data).flatMap((x) => {
    const slug = str(x["slug"]);
    const name = str(x["name"]);
    if (slug === null || name === null || !isStationSlug(slug)) return [];
    const town = str(x["town"]);
    return [{ slug, name, town, category: num(x["category"]), family: str(x["sourceFamily"]), key: searchKey(name), townKey: town === null ? null : searchKey(town) }];
  });
}

/** Whether the catalogue's entries can be searched: none listed, or at least one carrying its name. */
export function namesStations(data: unknown): boolean {
  const listed = isObj(data) && Array.isArray(data["items"]) ? data["items"].length : 0;
  return listed === 0 || entriesOf(data).some((x) => str(x["name"]) !== null);
}

/** A name's match, or its town's (at most a 1). */
const scoreOf = (e: StationEntry, q: SearchQuery): MatchScore => {
  const byName = matchScoreOfKey(e.key, q.stationKeys);
  return byName > 0 || e.townKey === null || matchScoreOfKey(e.townKey, q.stationKeys) === 0 ? byName : 1;
};

/** The best match first, the larger station first on a tie. */
export function stationHits(lang: Lang, index: readonly StationEntry[], r: BlockRead, q: SearchQuery): readonly SourcedHit[] {
  return index
    .map((e) => ({ e, score: scoreOf(e, q) }))
    .filter((x) => x.score > 0)
    .sort((a, b) => b.score - a.score || (a.e.category ?? 9) - (b.e.category ?? 9) || a.e.name.localeCompare(b.e.name, "de"))
    .map(({ e, score }) => ({ kind: "station", name: e.name, where: e.town === null || e.town === e.name ? [] : [e.town], href: stationPath(lang, e.slug), score, family: e.family, read: r }));
}

/** The location island's ~500 m cell grid (degrees): a picked point is keyed off it. */
const PICK_CELL_DEG = { lat: 0.005, lon: 0.0075 } as const;
const snapTo = (v: number, step: number): number => Number((Math.round(v / step) * step).toFixed(4));

/**
 * A picked point as the location island keys it: `pt:<lat>,<lon>` at five decimals, nudged off the cell grid by
 * 0.00001° of latitude when it falls on a cell's centre, so the pick names itself and not "near" it; null for no
 * position in range.
 */
export function pointKey(lat: number | null, lon: number | null): string | null {
  if (lat === null || lon === null || Math.abs(lat) >= 100 || Math.abs(lon) >= 1000) return null;
  const [la, lo] = [Number(lat.toFixed(5)), Number(lon.toFixed(5))];
  const centre = snapTo(la, PICK_CELL_DEG.lat) === la && snapTo(lo, PICK_CELL_DEG.lon) === lo;
  return `pt:${String(centre ? Number((la + 0.00001).toFixed(5)) : la)},${String(lo)}`;
}

/** The points of the railway stations of a `listStations` answer, by their page's path; the first of a path kept. */
export function stationPoints(lang: Lang, data: unknown): ReadonlyMap<string, string> {
  const out = new Map<string, string>();
  for (const x of objs(data)) {
    const slug = str(x["slug"]);
    const loc = isObj(x["location"]) ? x["location"] : {};
    const at = pointKey(num(loc["lat"]), num(loc["lon"]));
    if (slug === null || !isStationSlug(slug) || at === null) continue;
    const path = stationPath(lang, slug);
    if (!out.has(path)) out.set(path, at);
  }
  return out;
}

/** The hits with their points; one whose point is not known stays an ordinary link. */
const withPoints = (hits: readonly SourcedHit[], points: ReadonlyMap<string, string>): readonly SourcedHit[] =>
  hits.map((h) => {
    const at = points.get(h.href);
    return at === undefined ? h : { ...h, at };
  });

/** #1158: the points of the stations a query names, for the header's list only; null when it asks none or the read did not come. */
export async function readStationPoints(lang: Lang, q: SearchQuery, o: SearchApi, ms: number): Promise<ReadonlyMap<string, string> | null> {
  if (o.stationPoints !== true) return null;
  const r = await readWithin("/v1/stations", readTyped(o.cache, lang, "/v1/stations", { q: q.text, railway: true }, ms), ms);
  return r === null ? null : stationPoints(lang, r.data);
}

/** A catalogue whose entries carry no name finds nothing: missing, never guessed. */
export async function findStations(lang: Lang, q: SearchQuery, o: SearchApi, points: Promise<ReadonlyMap<string, string> | null>): Promise<readonly SourcedHit[]> {
  const r = need(await readHeldCatalogue(o.cache, "stations"));
  if (!namesStations(r.data)) throw new Error("the stations' catalogue names no station");
  const hits = stationHits(lang, stationIndex(r.data), r, q);
  const known = hits.length > 0 ? await points : null;
  return known === null ? hits : withPoints(hits, known);
}

/** The Bundes- and Landesstraßen a typed road number names, from the road pages' ids. */
import { landNameOf } from "@viafrei/design";
import { isObj, nonEmpty, objs } from "../../shared/json.js";
import type { Lang } from "../../site/pages.js";
import { isRoadId, ROAD_LAND_SLUGS, roadLabelOfId, roadPath } from "../../site/roads.js";
import type { SourcedHit } from "./hit.js";
import { ROAD_PAGE_KEY, roadRefKey } from "./query.js";
import { need, readHeldCatalogue, type SearchApi } from "./store.js";

/** The Land of a road id's slug (`nw/l249`), by name; null for a road of the whole country. */
function landOfRoad(lang: Lang, id: string): string | null {
  const parts = id.split("/");
  const i = parts.length === 2 ? (ROAD_LAND_SLUGS as readonly string[]).indexOf(parts[0] ?? "") : -1;
  return i < 0 ? null : landNameOf(lang, String(i + 1).padStart(2, "0"));
}

export function roadHits(lang: Lang, ids: readonly string[], text: string): readonly SourcedHit[] {
  const key = roadRefKey(text);
  if (key === null || !ROAD_PAGE_KEY.test(key)) return [];
  const asked = key.toLowerCase();
  const hits = ids.filter(isRoadId).flatMap((id): readonly { readonly hit: SourcedHit; readonly sort: string }[] => {
    const road = id.split("/").at(-1) ?? "";
    if (!road.startsWith(asked)) return [];
    const land = landOfRoad(lang, id);
    const name = roadLabelOfId(id);
    return [{ hit: { kind: "road", name, where: land === null ? [] : [land], href: roadPath(lang, id), score: road === asked ? 3 : 2, family: null, read: null }, sort: `${name} ${land ?? ""}` }];
  });
  return hits.sort((a, b) => b.hit.score - a.hit.score || a.sort.localeCompare(b.sort, "de", { numeric: true })).map((x) => x.hit);
}

export async function findRoads(lang: Lang, text: string, o: SearchApi): Promise<readonly SourcedHit[]> {
  const { data } = need(await readHeldCatalogue(o.cache, "roads"));
  return roadHits(lang, objs(isObj(data) ? data["items"] : null).flatMap((x) => nonEmpty(x["slug"]) ?? []), text);
}

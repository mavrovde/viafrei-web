/** The motorways a query names, matched in the held list. */
import type { BlockRead } from "../../blocks/common.js";
import { objs, str } from "../../shared/json.js";
import { compareMotorways, motorwayPath } from "../../site/motorways.js";
import type { Lang } from "../../site/pages.js";
import type { SourcedHit } from "./hit.js";
import type { MatchScore, SearchQuery } from "./query.js";

/** How well a motorway matches a query: named whole 3; its number begun so, or the road a junction query starts with, 2; else 0. */
function motorwayScore(road: string, q: SearchQuery): MatchScore {
  if (road === q.road) return 3;
  if (q.roadPrefix !== null && road.slice(1).startsWith(q.roadPrefix)) return 2;
  return road === q.roadThen?.road ? 2 : 0;
}

/** The one named whole first, then those whose number begins so. */
export function motorwayHits(lang: Lang, r: BlockRead, q: SearchQuery): readonly SourcedHit[] {
  return objs(r.data)
    .flatMap((row): readonly SourcedHit[] => {
      const road = str(row["road"]);
      const score = road === null ? 0 : motorwayScore(road, q);
      return road === null || score === 0 ? [] : [{ kind: "motorway", name: road, where: [], href: motorwayPath(lang, road), score, family: str(row["sourceFamily"]), read: r }];
    })
    .sort((a, b) => b.score - a.score || compareMotorways(a.name, b.name));
}

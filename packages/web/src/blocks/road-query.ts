/** A road page's id as the API asks for the road. */
import { LAND_KEYS } from "@viafrei/design";
import { ROAD_LAND_SLUGS } from "../site/roads.js";

/** The API's road and Land of a page id: `b51` → B51, `nw/l249` → L249 in Land 05. */
export function roadQueryOf(id: string): { readonly road: string; readonly state: string | null } | null {
  const [first = "", second] = id.split("/");
  const up = (r: string): string => `${r.slice(0, 1).toUpperCase()}${r.slice(1)}`;
  if (second === undefined) return { road: up(first), state: null };
  const state = LAND_KEYS[(ROAD_LAND_SLUGS as readonly string[]).indexOf(first)];
  return state === undefined ? null : { road: up(second), state };
}

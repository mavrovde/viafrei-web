/** Where a page's point lies, as `describeLocation` names it: the town with its page, the Land, the nearest junction. A page's own answer may carry it, so its point is asked once. */
import { num, objOf, str } from "../shared/json.js";
import { MOTORWAY_NUMBER } from "../site/motorways.js";
import { isPlaceSlug } from "../site/places.js";
import type { BlockRead } from "./common.js";

export const LOCATION_PATH = "/v1/location" as const;

/** Where the site lies, as `describeLocation` names it: the town with its page, the Land, the nearest junction. */
export type Whereabouts = { readonly town: { readonly name: string; readonly slug: string | null; readonly family: string | null; /** Whether the point lies in it; else it is the nearest. */ readonly inside: boolean } | null; readonly land: { readonly code: string; readonly family: string | null } | null; readonly exit: { readonly road: string; readonly number: string | null; readonly name: string; readonly metres: number; readonly family: string | null } | null };

type Obj = Readonly<Record<string, unknown>>;
function townOf(g: Obj | null): Whereabouts["town"] {
  const name = str(g?.["name"]);
  if (name === null) return null;
  const slug = str(g?.["slug"]);
  return { name, slug: slug !== null && isPlaceSlug(slug) ? slug : null, family: str(g?.["sourceFamily"]), inside: g?.["inside"] === true };
}
function landOf(st: Obj | null): Whereabouts["land"] {
  const code = str(st?.["code"]);
  return code !== null && /^(0[1-9]|1[0-6])$/u.test(code) ? { code, family: str(st?.["sourceFamily"]) } : null;
}
function exitOf(j: Obj | null): Whereabouts["exit"] {
  const road = str(j?.["road"]);
  const name = str(j?.["name"]);
  const metres = num(j?.["distanceM"]);
  return road !== null && MOTORWAY_NUMBER.test(road) && name !== null && metres !== null ? { road, number: str(j?.["number"]), name, metres, family: str(j?.["sourceFamily"]) } : null;
}
/**
 * The description of a page's point as the page's own answer carries it (`whereabouts` of `getChargingSite` and
 * `getStationPage`, viafrei-api 2.12.0: `describeLocation`'s data for the same key and point, its sources credited in
 * the page's own meta), as the read `describeLocation` would be: a page that has it asks its point once, not twice, and
 * its card reads wait for one answer less. Null when the answer carries none (a key without the scope, or
 * the API's own read of it failed), or licence notes it does not split by family: which of them the description's
 * sources owe is then unknown, and a card crediting them would print every note of the page (`looseNotes`). Null too
 * when a source the description names has no credit in the page's meta: a card takes its credit there by family, so it
 * would show the fact and drop the credit. The page then asks `describeLocation` itself, as before, and its line counts
 * it (`noteLocationAsked`).
 */
export function whereaboutsReadOf(page: BlockRead): BlockRead | null {
  const w = objOf(objOf(page.data)?.["whereabouts"]);
  const { notes, notesByFamily } = page.meta;
  const unsplit = notes.condition.length + notes.purpose.length > 0 && Object.keys(notesByFamily).length === 0;
  if (w === null || unsplit) return null;
  const credited = new Set(page.meta.attribution.map((a) => a.family));
  const named = Object.values(w).flatMap((x) => str(objOf(x)?.["sourceFamily"]) ?? []);
  return named.every((f) => credited.has(f)) ? { ...page, data: w } : null;
}
export function whereaboutsOf(data: unknown): Whereabouts {
  const d = objOf(data);
  return { town: townOf(objOf(d?.["gemeinde"])), land: landOf(objOf(d?.["state"])), exit: exitOf(objOf(d?.["junction"])) };
}

/** The towns of a road page: read from an answer, linked to their pages, and listed. */
import { esc } from "@viafrei/design";
import { pagedRows } from "../lib/card-rows.js";
import { fillHtml, nameHtml } from "../shared/html.js";
import { isObj, str } from "../shared/json.js";
import type { Lang } from "../site/pages.js";
import { isPlaceSlug, placePath } from "../site/places.js";
import { BLOCKS_COPY } from "./copy.js";

export type RoadPlace = { readonly ags: string; readonly name: string; readonly slug: string | null };

/** A Gemeinde of an answer; null for one without its key or its name. */
export function roadPlaceOf(v: unknown): RoadPlace | null {
  if (!isObj(v)) return null;
  const ags = str(v["ags"]);
  const name = str(v["name"]);
  const slug = str(v["slug"]);
  return ags === null || name === null ? null : { ags, name, slug: slug !== null && isPlaceSlug(slug) ? slug : null };
}

/** The town's name, linked to its page where it has one. */
export const roadPlaceLink = (lang: Lang, p: RoadPlace): string => (p.slug === null ? nameHtml(p.name) : `<a href="${esc(placePath(lang, p.slug))}" translate="no">${esc(p.name)}</a>`);

/** The towns along the road in road order (`course`), then those only its reports lie in, each once. */
export function roadTowns(course: readonly RoadPlace[], reported: readonly RoadPlace[]): readonly RoadPlace[] {
  const seen = new Set<string>();
  return [...course, ...reported].filter(({ ags }) => !seen.has(ags) && seen.add(ags));
}

export function roadTownsHtml(lang: Lang, road: string, towns: readonly RoadPlace[]): string {
  if (towns.length === 0) return "";
  return `<h2 class="roadpage__group" id="road-places">${fillHtml(BLOCKS_COPY[lang].road.places, { road: nameHtml(road) })}</h2>${pagedRows(lang, towns.map((p) => `<li>${roadPlaceLink(lang, p)}</li>`), '<ul class="roadpage__places">')}`;
}

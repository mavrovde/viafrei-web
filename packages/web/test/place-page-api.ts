/**
 * A place page's answer from the API's reads alone, for the tests of the cards (`lib/place-api.ts` `slugCardsFromApi`,
 * as `resolvePlacePage` reads it without its budget, its placeholder and its name lookup).
 */
import { slugCardsFromApi, type PlaceApiOptions } from "../src/lib/place-api.js";
import type { PlacePageAnswer } from "../src/lib/place-page.js";
import type { Lang } from "../src/site/pages.js";
import { isPlaceSlug, placePath } from "../src/site/places.js";

export async function resolvePlacePageFromApi(lang: Lang, slug: string, o: PlaceApiOptions): Promise<PlacePageAnswer | null> {
  if (!isPlaceSlug(slug)) return null;
  const r = await slugCardsFromApi(lang, slug, o);
  if (r.kind === "missing") return { state: "unknown" };
  if (r.kind !== "place") return { state: "untold" };
  return { state: "current", path: placePath(lang, slug), place: r.place, slug };
}

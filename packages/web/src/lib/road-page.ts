/**
 * The road pages (#1027), written from viafrei-api (`blocks/road-page.ts`). The page's head — title, description,
 * robots, the day it last changed and its main place — is carried on the rendered page's root and read and STRIPPED
 * here (`roadHeadOf`), as a motorway page's is (`lib/motorway-head.ts`). A value that is not plausibly ours — empty,
 * over its bound, not naming the road, markup or a slot left in it — is ignored, and the layout falls back to its own
 * words.
 */
import type { Lang } from "../site/pages.js";
import { attributeOf, shownValue } from "../shared/attributes.js";

/** The digest's bounds on a road page's head (`ROAD_TITLE_MAX`, `ROAD_DESCRIPTION_MAX`); anything longer is not the digest's. */
export const ROAD_HEAD_TITLE_LIMIT = 100;
export const ROAD_HEAD_DESCRIPTION_LIMIT = 200;

const ROAD_PAGE_SHAPE = /^<section class="roadpage" id="roadpage"([^>]*)>/;

export type RoadHead = {
  /** The fragment without the head attributes. */
  readonly html: string;
  readonly title: string | null;
  readonly description: string | null;
  readonly robots: "index, follow" | "noindex, follow" | null;
  /** The road's label as the fragment wrote it (`B 51`). */
  readonly road: string | null;
  readonly lastmod: string | null;
  /** The Gemeinde most of the road's items are at, with its place page in this language. */
  readonly place: { readonly name: string; readonly path: `/${string}` } | null;
};



const ROAD_LABEL = /^[BLS] [1-9][0-9]{0,3}[a-z]?$/;
const PLACE_PATH = /^\/([a-z]{2})\/place\/[a-z0-9]+(?:-[a-z0-9]+)*$/;

/** The head off a road page's fragment, and the fragment without it. `lang`: a place path in another language is not this page's. */
export function roadHeadOf(fragment: string, lang: Lang): RoadHead {
  const root = ROAD_PAGE_SHAPE.exec(fragment);
  if (root === null) return { html: fragment, title: null, description: null, robots: null, road: null, lastmod: null, place: null };
  const attrs = root[1] ?? "";
  const r = attributeOf(attrs, "data-road");
  const road = r !== null && ROAD_LABEL.test(r) ? r : null;
  const title = road === null ? null : shownValue(attributeOf(attrs, "data-title"), ROAD_HEAD_TITLE_LIMIT, road);
  const description = road === null ? null : shownValue(attributeOf(attrs, "data-description"), ROAD_HEAD_DESCRIPTION_LIMIT, road);
  const rb = attributeOf(attrs, "data-robots");
  const robots = rb === "index, follow" || rb === "noindex, follow" ? rb : null;
  const lm = attributeOf(attrs, "data-lastmod");
  const lastmod = lm !== null && /^\d{4}-\d{2}-\d{2}$/.test(lm) ? lm : null;
  const pn = shownValue(attributeOf(attrs, "data-place"), 80, null);
  const pp = attributeOf(attrs, "data-place-path");
  const pm = pp === null ? null : PLACE_PATH.exec(pp);
  const place = pn !== null && pp !== null && pm !== null && pm[1] === lang ? { name: pn, path: pp as `/${string}` } : null;
  const kept = attrs.replace(/ data-(?:title|description|robots|road|lastmod|place|place-path)="[^"]*"/g, "");
  return { html: `<section class="roadpage" id="roadpage"${kept}>${fragment.slice(root[0].length)}`, title, description, robots, road, lastmod, place };
}

export type RoadPageAnswer =
  | { readonly kind: "unavailable" }
  /** `gonePath`: this page's address, when the API itself said its road is none (`locals.gonePath`). */
  | { readonly kind: "missing"; readonly gonePath?: `/${string}` }
  | { readonly kind: "redirect"; readonly to: `/${string}` }
  | { readonly kind: "page"; readonly id: string; readonly path: `/${string}`; readonly head: RoadHead; /** How long a copy of the page may be shown (`locals.copyMaxAgeMs`); absent without an end. */ readonly copyMaxAgeMs?: number };


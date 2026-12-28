/**
 * #1076: the head of a fuel station's and of a charging site's page — title, description, robots, the name, the day it last
 * changed and the address facts the JSON-LD is built from — is carried on the rendered page's root and read and STRIPPED
 * here (`energyHeadOf`); a value that is not plausibly ours is ignored, and the layout falls back to its own words.
 *
 * No fuel figure travels this way (data-steward #1065 PF1, applied to one station): the page's prices are a slot the
 * person-gated `/fragment/fuel-station` fills (`lib/fuel-station.ts`).
 */
import { attributeOf, shownValue } from "../shared/attributes.js";
import type { EnergyKind } from "../site/energy.js";
import type { ObjectArea } from "./object-area.js";

const ENERGY_HEAD_TITLE_LIMIT = 140;
const ENERGY_HEAD_DESCRIPTION_LIMIT = 300;

const ENERGY_PAGE_SHAPE = /^<section class="energypage energypage--(fuel|charging)" id="energypage"([^>]*)>/;

export type EnergyHead = {
  /** The fragment without the head attributes. */
  readonly html: string;
  /** #1178: the short heading the fragment names; else the title's. */
  readonly h1: string | null;
  readonly title: string | null;
  readonly description: string | null;
  readonly name: string | null;
  readonly lastmod: string | null;
  readonly street: string | null;
  readonly postcode: string | null;
  readonly city: string | null;
  /** The object's point (WGS84, from `data-lat`/`data-lon`), for its graph's `geo`; null when the fragment states none. */
  readonly lat: number | null;
  readonly lon: number | null;
};

/** A coordinate attribute: a decimal number within `limit` (90 for a latitude, 180 for a longitude), else null. */
const coord = (v: string | null, limit: number): number | null => {
  if (v === null || !/^-?\d{1,3}(?:\.\d{1,7})?$/u.test(v)) return null;
  const n = Number(v);
  return Math.abs(n) <= limit ? n : null;
};

/** The head off a page's fragment, and the fragment without it. A fragment about another page (kind or slug) yields no head. */
export function energyHeadOf(fragment: string, kind: EnergyKind, slug: string): EnergyHead {
  const root = ENERGY_PAGE_SHAPE.exec(fragment);
  const none = { html: fragment, h1: null, title: null, description: null, name: null, lastmod: null, street: null, postcode: null, city: null, lat: null, lon: null };
  if (root === null) return none;
  const attrs = root[2] ?? "";
  const kept = attrs.replace(/ data-(?:kind|slug|h1|title|description|name|robots|lastmod|street|postcode|city|lat|lon)="[^"]*"/g, "");
  const html = `<section class="energypage energypage--${root[1] ?? kind}" id="energypage"${kept}>${fragment.slice(root[0].length)}`;
  if (root[1] !== kind || attributeOf(attrs, "data-kind") !== kind || attributeOf(attrs, "data-slug") !== slug) return { ...none, html };
  const name = shownValue(attributeOf(attrs, "data-name"), 100);
  const lm = attributeOf(attrs, "data-lastmod");
  return {
    html,
    h1: shownValue(attributeOf(attrs, "data-h1"), 120),
    name,
    title: shownValue(attributeOf(attrs, "data-title"), ENERGY_HEAD_TITLE_LIMIT),
    description: shownValue(attributeOf(attrs, "data-description"), ENERGY_HEAD_DESCRIPTION_LIMIT),
    lastmod: lm !== null && /^\d{4}-\d{2}-\d{2}$/.test(lm) ? lm : null,
    street: shownValue(attributeOf(attrs, "data-street"), 120),
    postcode: ((p) => (p !== null && /^\d{5}$/.test(p) ? p : null))(attributeOf(attrs, "data-postcode")),
    city: shownValue(attributeOf(attrs, "data-city"), 80),
    lat: coord(attributeOf(attrs, "data-lat"), 90),
    lon: coord(attributeOf(attrs, "data-lon"), 180),
  };
}

export type EnergyPageAnswer =
  | { readonly kind: "unavailable" }
  /** `gonePath`, here and below: this page's address, when the API itself said its slug names nothing (`locals.gonePath`). */
  | { readonly kind: "missing"; readonly gonePath?: `/${string}` }
  /** An older address of a site that is still there (owner 2026-12-28): 301 to the page the API answers it under; a copy held of the old address goes. */
  | { readonly kind: "redirect"; readonly to: `/${string}`; readonly gonePath?: `/${string}` }
  /** A site the API says is closed for good: 410, no redirect, no link. */
  | { readonly kind: "gone"; readonly gonePath?: `/${string}` }
  | { readonly kind: "page"; readonly slug: string; readonly path: `/${string}`; readonly head: EnergyHead; readonly area: ObjectArea };

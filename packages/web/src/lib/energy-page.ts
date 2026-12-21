/**
 * #1076: one fuel station's and one charging site's page. The page's head — title, description, robots, the name, the
 * day it last changed and the address facts the JSON-LD is built from — is carried on the rendered page's root and read
 * and STRIPPED here (`energyHeadOf`); a value that is not plausibly ours is ignored, and the layout falls back to its
 * own words. The charging page is read from viafrei-api (`resolveChargingPageFromApi`):
 *   - a slug that cannot be one (no ten-letter key) → the 404 page, nothing asked;
 *   - the API's site under the slug asked → the page; an answer under another slug (an older address: the ten-letter
 *     key published before the slugs were stored, or another record of the site's place) → the gone page (410), never
 *     a 301 and never a link (owner: a page answers only at its current slug), so a crawler drops it sooner;
 *   - none → the 404 page; the API not answering → 503, never a redirect.
 *
 * No fuel figure travels this way (data-steward #1065 PF1, applied to one station): the page's prices are a slot the
 * person-gated `/fragment/fuel-station` fills (`lib/fuel-station.ts`).
 */
import type { Lang } from "../site/pages.js";
import { energyPath, isEnergySlug, type EnergyKind } from "../site/energy.js";
import { unescapeAttr } from "./motorway-head.js";
import { type ObjectArea } from "./object-area.js";
import type { ApiCache } from "../api/cache.js";
import { API_MAX_TIMEOUT_MS } from "../api/client.js";
import { readChargingPage } from "../blocks/charging-page.js";
import { PLACE_CARDS_BUNDLE, placeCardsArea, readObjectCardsBundle } from "../blocks/place-cards.js";
import { cardsLater, cardsLaterArea } from "./place-cards-later.js";

export const ENERGY_HEAD_TITLE_LIMIT = 140;
export const ENERGY_HEAD_DESCRIPTION_LIMIT = 300;

export const ENERGY_PAGE_SHAPE = /^<section class="energypage energypage--(fuel|charging)" id="energypage"([^>]*)>/;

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

function attr(attrs: string, name: string): string | null {
  const m = new RegExp(` ${name}="([^"]*)"`).exec(attrs);
  return m === null ? null : unescapeAttr(m[1] ?? "");
}

const clean = (v: string | null, limit: number): string | null => {
  if (v === null) return null;
  const t = v.trim();
  if (t === "" || t.length > limit || /[<>{}]|\bundefined\b|\bnull\b/.test(t)) return null;
  return t;
};

/** The head off a page's fragment, and the fragment without it. A fragment about another page (kind or slug) yields no head. */
export function energyHeadOf(fragment: string, kind: EnergyKind, slug: string): EnergyHead {
  const root = ENERGY_PAGE_SHAPE.exec(fragment);
  const none = { html: fragment, h1: null, title: null, description: null, name: null, lastmod: null, street: null, postcode: null, city: null, lat: null, lon: null };
  if (root === null) return none;
  const attrs = root[2] ?? "";
  const kept = attrs.replace(/ data-(?:kind|slug|h1|title|description|name|robots|lastmod|street|postcode|city|lat|lon)="[^"]*"/g, "");
  const html = `<section class="energypage energypage--${root[1] ?? kind}" id="energypage"${kept}>${fragment.slice(root[0].length)}`;
  if (root[1] !== kind || attr(attrs, "data-kind") !== kind || attr(attrs, "data-slug") !== slug) return { ...none, html };
  const name = clean(attr(attrs, "data-name"), 100);
  const lm = attr(attrs, "data-lastmod");
  return {
    html,
    h1: clean(attr(attrs, "data-h1"), 120),
    name,
    title: clean(attr(attrs, "data-title"), ENERGY_HEAD_TITLE_LIMIT),
    description: clean(attr(attrs, "data-description"), ENERGY_HEAD_DESCRIPTION_LIMIT),
    lastmod: lm !== null && /^\d{4}-\d{2}-\d{2}$/.test(lm) ? lm : null,
    street: clean(attr(attrs, "data-street"), 120),
    postcode: ((p) => (p !== null && /^\d{5}$/.test(p) ? p : null))(attr(attrs, "data-postcode")),
    city: clean(attr(attrs, "data-city"), 80),
    lat: coord(attr(attrs, "data-lat"), 90),
    lon: coord(attr(attrs, "data-lon"), 180),
  };
}

export type EnergyPageAnswer =
  | { readonly kind: "unavailable" }
  | { readonly kind: "missing" }
  /** An older address the API knows under another slug: 410, no redirect, no link. */
  | { readonly kind: "gone" }
  | { readonly kind: "page"; readonly slug: string; readonly path: `/${string}`; readonly head: EnergyHead; readonly area: ObjectArea };

export type ChargingApiPath = {
  readonly cache: ApiCache;
  readonly timeoutMs?: number;
  readonly now?: () => Date;
  /** The around block's cards in one bundled read, or one read each (default `PLACE_CARDS_BUNDLE`, `WEB_PLACE_CARDS_BUNDLE`). */
  readonly cardsBundle?: boolean;
};

/**
 * viafrei-web#13: a charging site's page from the API, the same answers as the
 * digest's: a slug that cannot be a page → the 404 page, nothing asked; the API's 404 → the 404 page; another slug in
 * the answer → the gone page (410), never a 301 (owner: only the current slug is a page); any other failure → 503. The page's around block is the place
 * cards of the site's point (`placeCardsArea`), asked once the site's point is known, headed as today's page heads
 * it (`areaLabelOf`: "In der Nähe von <operator>, <street>, <town>") and with the site itself left out of its
 * charging card, as today's page leaves it out.
 */
export async function resolveChargingPageFromApi(lang: Lang, raw: string, api: ChargingApiPath): Promise<EnergyPageAnswer> {
  if (!isEnergySlug(raw)) return { kind: "missing" };
  // one deadline for the page: the cards are given what is left of it after the site's reads
  const endsAt = Date.now() + (api.timeoutMs ?? API_MAX_TIMEOUT_MS);
  // bundled: the cards are read with the site's whereabouts, and the sites nearby are their charging card (one read)
  // owner 2026-12-21: anyone but a verified crawler gets the cards in the browser (`lib/place-cards-later.ts`): no bundle here
  const later = cardsLater();
  const cardsOf = !later && (api.cardsBundle ?? PLACE_CARDS_BUNDLE)
    ? (at: string, p: { readonly label: string; readonly slug: string } | null, timeoutMs: number) => readObjectCardsBundle(api.cache, lang, at, { timeoutMs, ...(p === null ? {} : { placeId: p.slug, town: p.label }) })
    : undefined;
  const r = await readChargingPage(api.cache, lang, raw, { ...(api.timeoutMs === undefined ? {} : { timeoutMs: api.timeoutMs }), ...(api.now === undefined ? {} : { now: api.now }), ...(cardsOf === undefined ? {} : { cardsOf }) });
  if (r.kind === "missing") return { kind: "missing" };
  if (r.kind === "failed") return { kind: "unavailable" };
  if (r.kind === "gone") return { kind: "gone" };
  const area: ObjectArea = r.at === null ? { kind: "none" } : later ? await cardsLaterArea({ lang, kind: "charging", at: r.at, label: r.label, ...(r.own === undefined || r.own === null ? {} : { own: r.own.slug }) }, r.place ?? null) : await placeCardsArea(api.cache, lang, r.at, r.label, { place: r.place, ownCharging: r.own, ...(r.cards === undefined ? {} : { reads: r.cards }), timeoutMs: Math.max(1, endsAt - Date.now()), ...(api.now === undefined ? {} : { now: api.now() }) });
  return { kind: "page", slug: raw, path: energyPath("charging", lang, raw), head: energyHeadOf(r.html, "charging", raw), area };
}

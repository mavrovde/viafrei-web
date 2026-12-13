/**
 * The place block's shared shapes (#564): the cards a place answers (`PlaceFragment`, read from viafrei-api by
 * `lib/place-api.ts`), the place index's entries, and the "all of Germany" stand-in for a position far from Germany.
 */
import type { Lang } from "../site/pages.js";
import { t } from "../i18n/index.js";

export type PlaceFragment = {
  readonly html: string;
  /** The canonical key the cards are for (`ags:…` or `pt:…`). */
  readonly at: string;
  /** The Gemeinde the cards are for (or near, for a point). */
  readonly label: string;
  readonly point: boolean;
  /** The place page's slug (#892), for a Gemeinde key; absent for a point. */
  readonly slug?: string;
  /** #1070: the position was outside Germany near its border; these are its nearest German place's cards. */
  readonly outside?: "border";
};

export type PlaceIndexEntry = { readonly slug: string; readonly name: string };

/**
 * #1070: what stands in the cards' place for a position far from Germany (owner 2026-10-25: "show the 'all Germany'
 * mode") — the heading "Ganz Deutschland" and one sentence why, in the cards' own frame so the island swaps it like any
 * cards; the national blocks below are the page. Nothing in it names or locates the position.
 */
export function farPlaceHtml(lang: Lang): string {
  return `<section class="place" id="place-cards" aria-labelledby="place-title"><h2 class="place__title" id="place-title">${unsafeText(t(lang, "place.germany"))}</h2><p class="place__far">${unsafeText(t(lang, "place.outsideFar"))}</p></section>`;
}

/** Text into HTML: the five characters escaped, nothing else. */
function unsafeText(s: string): string {
  return s.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;").replaceAll("'", "&#39;");
}

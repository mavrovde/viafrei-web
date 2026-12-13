/**
 * #1087 parts 2 and 3: the home's and the catalogue's station block (#1199: "Bahnhöfe jetzt: Ausfälle, Verspätungen,
 * …"), read from viafrei-api (`blocks/station-top.ts`). Its parts here: the station search, the block's error state —
 * its heading, the error note, the station search and the link to every station — and the catalogue's splice
 * (`withStationTop`): never a missing block and never a broken page.
 */
import { esc } from "@viafrei/design";
import { t } from "../i18n/index.js";
import { pathFor, type Lang } from "../site/pages.js";
import { declareHomeSlots } from "./home-kept.js";

declareHomeSlots(["station-top"]);

export type StationTopFetched = { readonly kind: "ok" | "kept"; readonly html: string } | { readonly kind: "error"; readonly html: string };

/**
 * The search form, the digest's own shape (`stationSearchForm`, held equal by `test/station-suggest-246.test.ts`): GET
 * `q` to the station catalogue, no button (2.4.6) — it suggests stations as you type (`lib/suggest.ts`).
 */
export function searchForm(lang: Lang): string {
  return (
    `<form class="station-top__search" method="get" action="${esc(pathFor("stations", lang))}" role="search">` +
    `<label for="station-top-q">${esc(t(lang, "now.stationTop.search"))}</label> ` +
    `<input class="sheet__input" id="station-top-q" name="q" type="search" maxlength="60" value="" autocomplete="off" role="combobox" aria-expanded="false" aria-autocomplete="list" aria-controls="station-top-q-results">` +
    `<div class="sheet__results" id="station-top-q-results" aria-live="polite"></div></form>`
  );
}

/** The block's error state: no figure and no credit (nothing was read), the search and the catalogue link still there. */
export function stationTopError(lang: Lang): string {
  return (
    `<section class="station-top is-error" id="station-top" aria-labelledby="station-top-t">` +
    `<h2 class="station-top__h" id="station-top-t">${esc(t(lang, "now.stationTop.head"))}</h2>` +
    `<p class="station-top__none">${esc(t(lang, "tile.errorNote"))}</p>` +
    searchForm(lang) +
    `<p class="station-top__cta"><a class="btn btn--primary" href="${esc(pathFor("stations", lang))}">${esc(t(lang, "now.stationTop.all"))} →</a></p></section>`
  );
}

/**
 * #1182: the station catalogue in the owner's order — the search first, then the stations most delayed now (this
 * block), then the catalogue by Land. The block's own search and its link to the catalogue are dropped there: the page
 * IS the catalogue and already opens with its search. A block in its error state is left out (the catalogue still
 * works without it); a fragment with no search form is returned unchanged.
 */
export function withStationTop(indexHtml: string, top: StationTopFetched): string {
  if (top.kind === "error") return indexHtml;
  const block = top.html.replace(/<form class="station-top__search"[\s\S]*?<\/form>/u, "").replace(/<p class="station-top__cta">[\s\S]*?<\/p>/u, "");
  const at = /<form class="stpage-search"[\s\S]*?<\/form>/u.exec(indexHtml);
  if (at === null) return indexHtml;
  const end = at.index + at[0].length;
  return `${indexHtml.slice(0, end)}${block}${indexHtml.slice(end)}`;
}

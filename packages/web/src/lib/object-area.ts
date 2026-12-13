/**
 * #1084, #1188: the place cards of an OBJECT's position, under the object's own section — a station's, a fuel
 * station's, a charging site's, an exit's — framed by the place pages' own topic bar (`components/AroundBlock.astro`,
 * the ONE around block of every object page). The cards are read from viafrei-api (`blocks/place-cards.ts`); cards
 * that did not answer are the block's loading state (asked again by the page's script), its error sentence without
 * script — one sentence in the page's language — never a slow page.
 */
import { t } from "../i18n/index.js";
import type { Lang } from "../site/pages.js";

export type ObjectArea = { readonly kind: "ok"; readonly html: string } | { readonly kind: "none" } | { readonly kind: "error"; readonly html: string } | { readonly kind: "loading"; readonly html: string };

/** The block's error state: the frame the cards would have stood in, and the one sentence. Nothing was read, so no figure. */
export function areaError(lang: Lang): string {
  return `<section class="place is-error" id="place-cards"><p class="place__none">${esc(t(lang, "tile.errorNote"))}</p></section>`;
}

/**
 * 2.4.6: the block's loading state — the cards did not answer inside the page's deadline. Without script it says the
 * error sentence (nothing more will come); the page's script shows the loading sentence and asks the page again
 * (`lib/card-refresh.ts`, the part `place-cards`), putting the cards in place once the API's answer is held.
 */
export function areaLoading(lang: Lang): string {
  return `<section class="place stpart--loading" id="place-cards"><p class="place__none" role="status">${esc(t(lang, "tile.errorNote"))}</p><p class="place__none" hidden>${esc(t(lang, "tile.loading"))}</p></section>`;
}

const esc = (s: string): string => s.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;");


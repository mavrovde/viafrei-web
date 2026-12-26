/** The fuel card's frame, which the layout's script fills from the person-gated fragment; no fuel datum is read here. */
import { esc } from "@viafrei/design";
import { BLOCKS_COPY } from "../../blocks/copy.js";
import { cardHtml, freshIcon } from "../../blocks/motorway-card.js";
import type { Lang } from "../../site/pages.js";

/**
 * The fuel card as today's page writes it: the no-script sentence and the slots the layout's one script fills from the
 * person-gated fragment when the card comes into a person's view. No price, no station and no fuel source in this HTML.
 */
export function fuelCard(lang: Lang): string {
  const c = BLOCKS_COPY[lang].mw;
  const fresh = `<span class="fresh fresh--reference">${freshIcon("reference")}<span class="fresh__w">${esc(c.panels.onAsk)}</span></span>`;
  const body =
    `<p class="motorway__note motorway__nojs">${esc(c.fuel.noScript)}</p>` +
    `<p class="motorway__fuelloading" hidden>${esc(c.fuel.loading)}</p><p class="motorway__fuelfailed" hidden>${esc(c.fuel.failed)}</p>` +
    `<div class="motorway__fuelout" aria-live="polite"></div>`;
  return cardHtml(lang, "fuel", c.cards.kind.fuel, null, fresh, body, { cls: "motorway__fuel vf-noclarity", nosnippet: true });
}

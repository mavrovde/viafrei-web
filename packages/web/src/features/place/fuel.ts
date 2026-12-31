/** The fuel card. */
import { BLOCKS_COPY } from "../../blocks/copy.js";
import type { Lang } from "../../site/pages.js";
import { type CardView, cardWords, placeCard } from "./card.js";
import { energyPageLink } from "./parts.js";
import { esc } from "@viafrei/design";

/**
 * The fuel card's frame, as the main app writes it: the slot the page's one script fills from the person-gated
 * fragment (`/fragment/place-fuel`) — its no-script, loading and failed sentences, and its output. No price is here.
 */
function fuelFrame(lang: Lang, more: string): CardView {
  const c = BLOCKS_COPY[lang].place;
  const f = c.fuelSlot;
  return { state: "rows", body: `<div class="pcard__fuelslot"><p class="pcard__note pcard__fueljs">${esc(f.noScript)}</p><p class="pcard__note pcard__fuelloading" hidden>${esc(f.loading)}</p><p class="pcard__note pcard__fuelfailed" hidden>${esc(f.failed)}</p><div class="pcard__fuelout" aria-live="polite"></div></div>${more}`, credits: "" };
}

/** Its prices are a person's to ask: the card is their slot, or the body read for this answer (`fuel`), and rests on no read. */
export const FUEL = placeCard({
  ...cardWords("fuel"),
  icon: "⛽",
  asks: [],
  view: (_, c) => {
    if (c.fuel === undefined) return fuelFrame(c.lang, energyPageLink("fuel", c));
    return c.fuel === "" ? null : { state: "rows", body: c.fuel, credits: "" };
  },
  fresh: (_, c) => `<span class="fresh fresh--live"><span class="fresh__w">${esc(BLOCKS_COPY[c.lang].mw.panels.onAsk)}</span></span>`,
  neverFolded: true,
  refresh: "never",
  unpaged: true,
});

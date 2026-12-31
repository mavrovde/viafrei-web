/** The frame of a card on a page of a town's fuel or charging: the one of every card (`features/place/card.ts`), without a place's own head. */
import { esc } from "@viafrei/design";

/** `id`: its anchor; `body`: markup; `credits`: those of what it shows, which its one line of sources takes in ("" for none). */
export const energyCard = (id: string, title: string, body: string, credits = ""): string =>
  `<article class="pcard" id="${esc(id)}" aria-labelledby="${esc(id)}-t"><header class="pcard__head"><h2 class="pcard__title" id="${esc(id)}-t">${esc(title)}</h2></header>` +
  `${body}${credits === "" ? "" : `<footer class="pcard__foot">${credits}</footer>`}</article>`;

/** A plain list of figures or links. */
export const plainList = (items: readonly string[]): string => `<ul class="pcard__list">${items.map((x) => `<li>${x}</li>`).join("")}</ul>`;

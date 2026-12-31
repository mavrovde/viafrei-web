/** The frame of a card on a page of a town's fuel or charging: the one of every card (`features/place/card.ts`), without a place's own head. */
import { esc } from "@viafrei/design";
import { registerCreditHtml } from "../../shared/credit-lines.js";
import type { Lang } from "../../site/pages.js";
import { sourceCredit } from "../../site/source-list.js";
import { TOWN_REGISTER } from "../state/rules.js";

/** The register's line of a source the page rests on beside any answer; "" for one it may not show. */
export function registerLine(lang: Lang, family: string): string {
  const credit = sourceCredit(family);
  return credit === undefined ? "" : registerCreditHtml(credit, lang);
}
/** The credit of the towns' names and centres. */
export const townsCredit = (lang: Lang): string => registerLine(lang, TOWN_REGISTER);

/** `id`: its anchor; `body`: markup; `credits`: those of what it shows, which its one line of sources takes in ("" for none). */
export function energyCard(id: string, title: string, body: string, credits = ""): string {
  const foot = credits === "" ? "" : `<footer class="pcard__foot">${credits}</footer>`;
  return (
    `<article class="pcard" id="${esc(id)}" aria-labelledby="${esc(id)}-t"><header class="pcard__head"><h2 class="pcard__title" id="${esc(id)}-t">${esc(title)}</h2></header>` +
    `${body}${foot}</article>`
  );
}

/** A plain list of figures or links. */
export function plainList(items: readonly string[]): string {
  const rows = items.map((x) => `<li>${x}</li>`).join("");
  return `<ul class="pcard__list">${rows}</ul>`;
}

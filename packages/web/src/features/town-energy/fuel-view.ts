/**
 * What the page on fuel in a town says to everybody (data steward, 2026-12-30): how many stations we know there, how a
 * person's list is sorted, how old a price in it may be and where prices come from. No price, name, brand, address or
 * link of a station stands in it, nor in its title or graph: a person's view asks for the list by the same door as the
 * fuel card of the town's page (`lib/place-fuel.ts`, here with `data-town`: the whole town in place of a circle).
 */
import { esc } from "@viafrei/design";
import { BLOCKS_COPY, fill } from "../../blocks/copy.js";
import { registerCreditHtml } from "../../shared/credit-lines.js";
import { intl } from "../../shared/moments.js";
import type { Lang } from "../../site/pages.js";
import { sourceCredit } from "../../site/source-list.js";
import { energyCard, plainList } from "./card.js";
import { TOWN_ENERGY_WORDS } from "./words.js";

/** The register's source of the stations and their prices. */
const FUEL_FAMILY = "tankerkoenig";

/** The place a person's prices are put in: the fuel card's slot, for the whole town. */
function slotHtml(lang: Lang): string {
  const f = BLOCKS_COPY[lang].place.fuelSlot;
  return (
    `<div class="pcard__fuelslot" data-town="1"><p class="pcard__note pcard__fueljs">${esc(f.noScript)}</p>` +
    `<p class="pcard__note pcard__fuelloading" hidden>${esc(f.loading)}</p><p class="pcard__note pcard__fuelfailed" hidden>${esc(f.failed)}</p>` +
    `<div class="pcard__fuelout" aria-live="polite"></div></div>`
  );
}

/** The page's cards; `stations`: how many we know in the town. */
export function townFuelHtml(lang: Lang, town: string, stations: number): string {
  const c = TOWN_ENERGY_WORDS[lang].fuel;
  const credit = sourceCredit(FUEL_FAMILY);
  const how = energyCard("known", fill(c.known, { town, n: intl(lang, stations) }), plainList([c.order, c.age, c.from].map((x) => esc(x))), credit === undefined ? "" : registerCreditHtml(credit, lang));
  return energyCard("prices", c.head, slotHtml(lang)) + how;
}
